#!/usr/bin/env python3
# Programar reels: app local para programar reels en Instagram, ver estadísticas y editar videos con Claude Code.
# Corre sólo en http://127.0.0.1:8765 (nunca en la red). Sin dependencias: biblioteca estándar de Python (+ ffmpeg opcional).
# Uso:  python3 app/server.py            (abre el navegador)
#       python3 app/server.py --no-abrir
import datetime, json, os, re, secrets, shutil, socket, subprocess, sys, threading, time, traceback, urllib.parse, urllib.request, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(APP)
DATOS = os.path.join(ROOT, "datos")                  # todo lo del usuario (token, calendario, videos): está en .gitignore
sys.path.insert(0, APP)
import ig, editar  # noqa: E402

HOST, PORT = "127.0.0.1", int(os.environ.get("PUERTO", 8765))
CFG_F = os.path.join(DATOS, "config.json")
CAL_F = os.path.join(DATOS, "programados.json")
VIDEOS = os.path.join(DATOS, "videos")
SUBIDAS = os.path.join(DATOS, "subidas")
IMG_DIR = os.path.join(DATOS, "cache_img")
DUR_F = os.path.join(DATOS, "duraciones.json")
SESION = secrets.token_urlsafe(24)                    # cada POST lo tiene que traer: otra página del navegador no puede usar la app
MAX_MB = 300
lock = threading.RLock()
subidas, revisiones = {}, {}
cache_stats = {}
for d in (DATOS, VIDEOS, SUBIDAS): os.makedirs(d, exist_ok=True)

def ahora(): return datetime.datetime.now().astimezone()

# ---------- config (token) ----------
def leer_cfg():
    try: return json.load(open(CFG_F))
    except Exception: return None
def guardar_cfg(c):
    tmp = CFG_F + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f: json.dump(c, f)
    os.replace(tmp, CFG_F); os.chmod(CFG_F, 0o600)
def cfg():
    c = leer_cfg()
    if not c: raise ValueError("primero conectá tu cuenta de Instagram")
    return c
def tapar(s):
    c = leer_cfg(); return ig.tapar(s, c["token"]) if c else str(s)

# ---------- calendario local ----------
def leer_cal():
    try: return json.load(open(CAL_F))
    except Exception: return []
def guardar_cal(cal):
    tmp = CAL_F + ".tmp"; json.dump(cal, open(tmp, "w"), ensure_ascii=False, indent=1); os.replace(tmp, CAL_F)
def cambiar(eid, **k):
    with lock:
        cal = leer_cal()
        for e in cal:
            if e["id"] == eid: e.update(k)
        guardar_cal(cal)

# ---------- video ----------
def probar_video(path):
    if not shutil.which("ffprobe"): return {"dur": None, "w": None, "h": None}
    o = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height", "-of", "json", path], capture_output=True, text=True)
    try: info = json.loads(o.stdout); dur = float(info["format"]["duration"])
    except Exception: raise ValueError("no parece un video válido")
    if not 3 <= dur <= 900: raise ValueError(f"dura {dur:.1f} s: Instagram acepta reels de 3 s a 15 min")
    v = next((x for x in info.get("streams", []) if x.get("codec_type") == "video"), {})
    return {"dur": round(dur, 1), "w": v.get("width"), "h": v.get("height")}

def recibir(rfile, n, carpeta, ext=".mp4"):
    uid = secrets.token_hex(8); path = os.path.join(carpeta, uid + ext); falta = n
    with open(path, "wb") as f:
        while falta > 0:
            b = rfile.read(min(1 << 20, falta))
            if not b: break
            f.write(b); falta -= len(b)
    if falta: os.remove(path); raise ValueError("la subida se cortó")
    return uid, path

# ---------- plan: revisar → confirmar ----------
def armar_plan(d):
    tipo = d.get("tipo")
    if tipo not in ("trial", "normal"): raise ValueError("elegí trial o normal")
    vids = d.get("videos") or []
    if not vids: raise ValueError("arrastrá al menos un video")
    t0 = ahora(); items, avisos = [], []
    for n, v in enumerate(vids, 1):
        up = subidas.get(v.get("subida") or "")
        if not up or not os.path.exists(up["path"]): raise ValueError(f"el video {n} todavía no terminó de cargar")
        try: t = datetime.datetime.strptime(v.get("fecha_hora", ""), "%Y-%m-%dT%H:%M").astimezone()
        except ValueError: raise ValueError(f"elegí fecha y hora para el video {n}")
        if t < t0 - datetime.timedelta(minutes=1): raise ValueError(f"la fecha del video {n} ya pasó")
        cap = str(v.get("caption", "")).strip()
        if len(cap) > 2200: raise ValueError(f"el caption del video {n} pasa los 2200 caracteres")
        if not cap: avisos.append(f"el video {n} no tiene caption")
        items.append({"n": n, "subida": v["subida"], "video": up["nombre"], "mb": up["mb"], "dur": up["dur"], "caption": cap,
                      "fecha_hora": t.isoformat(timespec="minutes"), "fecha_txt": t.strftime("%d/%m/%Y %H:%M")})
    if len({i["fecha_hora"] for i in items}) < len(items): avisos.append("hay videos con la misma fecha y hora: salen juntos")
    caps = [i["caption"] for i in items if i["caption"]]
    if len(set(caps)) < len(caps): avisos.append("hay captions repetidos")
    c = cfg()
    return {"username": c["username"], "tipo": tipo, "items": items, "avisos": avisos}

def confirmar(plan):
    out = []
    with lock:
        cal = leer_cal()
        for it in plan["items"]:
            up = subidas.pop(it["subida"], None)
            if not up: out.append({"n": it["n"], "ok": False, "detalle": "el video ya no está"}); continue
            eid = datetime.datetime.fromisoformat(it["fecha_hora"]).strftime("%Y%m%d-%H%M") + "-" + secrets.token_hex(3)
            dest = os.path.join(VIDEOS, eid + ".mp4"); shutil.move(up["path"], dest)
            cal.append(dict(id=eid, fecha_hora=it["fecha_hora"], video=os.path.basename(dest), nombre=up["nombre"], caption=it["caption"],
                            tipo=plan["tipo"], estado="pendiente", intentos=0, creado_en=ahora().isoformat(timespec="seconds")))
            out.append({"n": it["n"], "ok": True, "detalle": f"programado para el {it['fecha_txt']}"})
        guardar_cal(cal)
    return out

# ---------- programador: publica lo vencido mientras la app está abierta ----------
estado_pub = {}   # id → {pct, paso}
def publicar_entrada(e):
    eid = e["id"]; estado_pub[eid] = {"pct": 0, "paso": "creando el contenedor"}
    try:
        r = ig.publicar(cfg(), os.path.join(VIDEOS, e["video"]), e.get("caption", ""), e.get("tipo") == "trial",
                        avance=lambda f: estado_pub[eid].__setitem__("pct", round(f * 100)), log=lambda s: estado_pub[eid].__setitem__("paso", s))
        tarde = (ahora() - datetime.datetime.fromisoformat(e["fecha_hora"])).total_seconds() > 1800
        cambiar(eid, estado="publicado", publicado_en=ahora().isoformat(timespec="seconds"), motivo="salió tarde porque la app estaba cerrada a esa hora" if tarde else None, **r)
        try: os.remove(os.path.join(VIDEOS, e["video"]))
        except OSError: pass
    except Exception as ex:
        n = e.get("intentos", 0) + 1
        if n >= 3: cambiar(eid, estado="error", intentos=n, motivo=tapar(ex))
        else: cambiar(eid, estado="pendiente", intentos=n, motivo=f"intento {n} falló: {tapar(ex)} · reintenta en 5 min", reintentar=time.time() + 300)
    finally: estado_pub.pop(eid, None)

def programador():
    with lock:   # si la app se cerró en medio de una publicación, vuelve a pendiente
        cal = leer_cal()
        for e in cal:
            if e.get("estado") == "publicando": e["estado"] = "pendiente"
        guardar_cal(cal)
    while True:
        try:
            c = leer_cfg()
            if c:
                if ig.renovar(c): guardar_cfg(c)
                t = ahora()
                with lock:
                    cal = leer_cal()
                    vencidas = [e for e in cal if e.get("estado") == "pendiente" and datetime.datetime.fromisoformat(e["fecha_hora"]) <= t and time.time() >= e.get("reintentar", 0)]
                    for e in vencidas: e["estado"] = "publicando"
                    if vencidas: guardar_cal(cal)
                for e in sorted(vencidas, key=lambda x: x["fecha_hora"]): publicar_entrada(e)
        except Exception: traceback.print_exc()
        time.sleep(30)

def cancelar(eid):
    with lock:
        cal = leer_cal(); e = next((x for x in cal if x["id"] == eid), None)
        if not e: raise ValueError("esa publicación ya no está")
        if e["estado"] not in ("pendiente", "error"): raise ValueError(f"no se puede cancelar: está {e['estado']}")
        guardar_cal([x for x in cal if x["id"] != eid])
    try: os.remove(os.path.join(VIDEOS, e["video"]))
    except OSError: pass
    return {"ok": True, "detalle": "cancelada"}

def lista():
    out = []
    for e in sorted(leer_cal(), key=lambda x: x.get("fecha_hora", "")):
        x = {k: e.get(k) for k in ("id", "fecha_hora", "tipo", "caption", "estado", "motivo", "permalink", "intentos", "nombre")}
        if e["id"] in estado_pub: x["progreso"] = estado_pub[e["id"]]
        out.append(x)
    return out

# ---------- estadísticas ----------
IMG_HOSTS = (".cdninstagram.com", ".fbcdn.net")
def img_proxy(url):
    if not url: return None
    h = urllib.parse.urlsplit(url).hostname or ""
    return "/img?u=" + urllib.parse.quote(url, safe="") if h.endswith(IMG_HOSTS) else None
def img_bajar(url):
    import hashlib
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" or not (u.hostname or "").endswith(IMG_HOSTS): raise ValueError("imagen no permitida")
    os.makedirs(IMG_DIR, exist_ok=True)
    f = os.path.join(IMG_DIR, hashlib.sha256(u.path.encode()).hexdigest()[:32] + ".jpg")
    if not os.path.exists(f):
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20, context=ig.CTX) as r: data = r.read(5_000_000)
        open(f, "wb").write(data)
    return open(f, "rb").read()
_dur = json.load(open(DUR_F)) if os.path.exists(DUR_F) else {}
def duracion(mid, url):   # la API no da la duración: se mide una vez con ffprobe
    if mid in _dur: return _dur[mid]
    if not url or not shutil.which("ffprobe"): return None
    try: d = round(float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", url], capture_output=True, text=True, timeout=20).stdout.strip()), 1)
    except Exception: return None
    with lock: _dur[mid] = d; json.dump(_dur, open(DUR_F, "w"))
    return d
def estadisticas(forzar=False):
    hit = cache_stats.get("s")
    if hit and not forzar and time.time() - hit[0] < 300: return hit[1]
    tipos = {e.get("media_id"): e.get("tipo") for e in leer_cal() if e.get("media_id")}
    out = ig.estadisticas(cfg(), img_proxy, duracion, tipos)
    out["actualizado"] = ahora().strftime("%H:%M"); cache_stats["s"] = (time.time(), out)
    return out

# ---------- HTTP ----------
WEB_TIPOS = {"css": "text/css; charset=utf-8", "svg": "image/svg+xml", "json": "application/manifest+json", "js": "text/javascript; charset=utf-8"}
class H(BaseHTTPRequestHandler):
    server_version = "programar-reels"
    def log_message(self, fmt, *a): pass   # nunca se loguean rutas con datos
    def _host_ok(self): return (self.headers.get("Host") or "").split(":")[0] in ("127.0.0.1", "localhost")
    def _json(self, obj, code=200):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(b)
    def _cuerpo(self):
        n = int(self.headers.get("Content-Length") or 0)
        return json.loads(self.rfile.read(n) or b"{}") if n < 1_000_000 else {}
    def _q(self, k): return urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query).get(k, [""])[0]
    def _archivo(self, f, tipo="video/mp4"):
        size = os.path.getsize(f); rng = self.headers.get("Range"); a, b = 0, size - 1
        m = rng and re.match(r"bytes=(\d*)-(\d*)", rng)
        if m:
            if m.group(1): a = int(m.group(1))
            if m.group(2): b = min(int(m.group(2)), size - 1)
            elif not m.group(1): a = max(0, size - int(m.group(2) or 0))
            self.send_response(206); self.send_header("Content-Range", f"bytes {a}-{b}/{size}")
        else: self.send_response(200)
        self.send_header("Content-Type", tipo); self.send_header("Accept-Ranges", "bytes"); self.send_header("Content-Length", str(b - a + 1)); self.end_headers()
        with open(f, "rb") as fh:
            fh.seek(a); falta = b - a + 1
            while falta > 0:
                d = fh.read(min(1 << 20, falta))
                if not d: break
                try: self.wfile.write(d)
                except (BrokenPipeError, ConnectionResetError): return
                falta -= len(d)

    def do_GET(self):
        if not self._host_ok(): return self._json({"error": "host no permitido"}, 403)
        p = urllib.parse.urlsplit(self.path).path
        try:
            if p == "/":
                b = open(os.path.join(APP, "index.html"), encoding="utf-8").read().replace("__SESION__", SESION).encode()
                self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(b)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data:; manifest-src 'self'; connect-src 'self'")
                self.end_headers(); self.wfile.write(b); return
            if p.startswith("/web/"):
                nombre = os.path.basename(p); f = os.path.join(APP, "web", nombre); ext = nombre.rsplit(".", 1)[-1]
                if not os.path.isfile(f) or ext not in WEB_TIPOS: return self._json({"error": "no encontrado"}, 404)
                data = open(f, "rb").read()
                self.send_response(200); self.send_header("Content-Type", WEB_TIPOS[ext]); self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(data); return
            if p == "/img":
                try: data = img_bajar(self._q("u"))
                except Exception: self.send_response(404); self.end_headers(); return
                self.send_response(200); self.send_header("Content-Type", "image/jpeg"); self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400"); self.end_headers(); self.wfile.write(data); return
            if p == "/api/estado":
                c = leer_cfg()
                return self._json({"conectada": bool(c), "username": c and c.get("username"), "foto": c and (c.get("foto") if str(c.get("foto") or "").startswith("data:") else img_proxy(c.get("foto"))),
                                   "faltan": [x for x in ("ffprobe", "ffmpeg") if not shutil.which(x)], "claude": editar.hay_claude(), "ytdlp": editar.hay_ytdlp()})
            if p == "/api/programados": return self._json({"entradas": lista()})
            if p == "/api/estadisticas": return self._json(estadisticas(self._q("forzar") == "1"))
            if p == "/api/editar/lista": return self._json({"ediciones": editar.listar()})
            if p.startswith("/api/editar/video/"):
                f = editar.ruta_resultado(p.rsplit("/", 1)[1])
                return self._archivo(f) if f else self._json({"error": "todavía no hay video"}, 404)
            if p.startswith("/api/editar/"): return self._json(editar.detalle(p.rsplit("/", 1)[1]))
            self._json({"error": "no encontrado"}, 404)
        except ValueError as e: self._json({"error": str(e)}, 400)
        except Exception as e: self._json({"error": tapar(e)}, 500)

    def do_POST(self):
        if not self._host_ok(): return self._json({"error": "host no permitido"}, 403)
        if self.headers.get("X-Sesion") != SESION: return self._json({"error": "sesión vencida: recargá la página"}, 403)
        p = urllib.parse.urlsplit(self.path).path
        try:
            if p == "/api/conectar":   # pegar el token: se valida y se guarda sólo en datos/config.json
                b = self._cuerpo(); tok = (b.get("token") or "").strip()
                try: cuentas = ig.detectar(tok, b.get("cuenta_id"))
                except ig.FaltaID as e: return self._json({"falta_id": True, "detalle": str(e)})
                elegida = next((c for c in cuentas if c["uid"] == b.get("uid")), None) if b.get("uid") else (cuentas[0] if len(cuentas) == 1 else None)
                if not elegida: return self._json({"elegir": [{k: c[k] for k in ("uid", "username", "nombre")} for c in cuentas]})
                guardar_cfg({"token": tok, "uid": elegida["uid"], "username": elegida["username"], "foto": elegida.get("foto"), "renovado": time.time()})
                cache_stats.clear()
                return self._json({"ok": True, "username": elegida["username"]})
            if p == "/api/desconectar":
                try: os.remove(CFG_F)
                except OSError: pass
                cache_stats.clear(); return self._json({"ok": True})
            if p == "/api/probar":
                c = cfg(); r = ig.Cuenta(c).get(c["uid"], fields="username")
                return self._json({"ok": True, "detalle": f"Conectado a @{r.get('username')}. El token funciona."})
            if p == "/api/subida":
                n = int(self.headers.get("Content-Length") or 0)
                if n > MAX_MB * 1e6: return self._json({"error": f"pesa {n / 1e6:.0f} MB: el máximo de Instagram es {MAX_MB} MB"}, 400)
                uid, path = recibir(self.rfile, n, SUBIDAS)
                try: info = probar_video(path)
                except ValueError as e: os.remove(path); return self._json({"error": str(e)}, 400)
                subidas[uid] = {"path": path, "nombre": os.path.basename(urllib.parse.unquote(self.headers.get("X-Nombre") or "video.mp4")), "mb": round(n / 1e6, 1), **info}
                return self._json({"subida": uid, **{k: v for k, v in subidas[uid].items() if k != "path"}})
            if p == "/api/revisar":
                plan = armar_plan(self._cuerpo()); rid = secrets.token_hex(8); revisiones[rid] = plan
                return self._json({"revision": rid, **plan})
            if p == "/api/confirmar":
                plan = revisiones.pop(self._cuerpo().get("revision"), None)
                if not plan: return self._json({"error": "primero revisá el resumen"}, 400)
                return self._json({"pasos": confirmar(plan)})
            if p == "/api/cancelar": return self._json(cancelar(self._cuerpo().get("id")))
            if p == "/api/publicar-ya":   # publica ahora una entrada pendiente (o reintenta una con error)
                eid = self._cuerpo().get("id")
                with lock:
                    cal = leer_cal(); e = next((x for x in cal if x["id"] == eid), None)
                    if not e or e["estado"] not in ("pendiente", "error"): raise ValueError("no se puede publicar esa entrada ahora")
                    e.update(estado="publicando", intentos=0, motivo=None); guardar_cal(cal)
                threading.Thread(target=publicar_entrada, args=(e,), daemon=True).start()
                return self._json({"ok": True})
            if p == "/api/editar/subida":
                n = int(self.headers.get("Content-Length") or 0)
                return self._json(editar.recibir(self.rfile, n, urllib.parse.unquote(self.headers.get("X-Nombre") or "video.mp4"), self.headers.get("X-Tipo") == "ref"))
            if p == "/api/editar/iniciar": return self._json(editar.iniciar(self._cuerpo(), leer_cfg()))
            if p == "/api/editar/cancelar": return self._json(editar.cancelar(self._cuerpo().get("id")))
            self._json({"error": "no encontrado"}, 404)
        except ValueError as e: self._json({"error": str(e)}, 400)
        except Exception as e: self._json({"error": tapar(e)}, 500)

def ya_corre():
    try:
        with socket.create_connection((HOST, PORT), timeout=0.5): return True
    except OSError: return False

if __name__ == "__main__":
    url = f"http://{HOST}:{PORT}/"
    if ya_corre(): print(f"La app ya está abierta en {url}"); webbrowser.open(url); sys.exit(0)
    srv = ThreadingHTTPServer((HOST, PORT), H)
    threading.Thread(target=programador, daemon=True).start()
    print(f"Programar reels en {url}  ·  dejá esta ventana abierta: si la cerrás, no se publica nada")
    if "--no-abrir" not in sys.argv: threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try: srv.serve_forever()
    except KeyboardInterrupt: pass
