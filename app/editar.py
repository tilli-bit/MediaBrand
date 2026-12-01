# Pestaña "Editar": recibe el video bruto, videos de referencia (archivos o links de Instagram) e indicaciones,
# y lanza la edición con Claude Code en modo no interactivo (claude -p) dentro de datos/ediciones/<id>/.
import datetime, json, os, re, secrets, shutil, signal, subprocess, threading, time

APP = os.path.dirname(os.path.abspath(__file__))
EDIC = os.path.join(os.path.dirname(APP), "datos", "ediciones")
ENTRADA = os.path.join(EDIC, "_entrada")
FORMATOS = {"vertical": "vertical 1080x1920 (9:16)", "horizontal": "horizontal 1920x1080 (16:9)", "original": "el mismo formato que el original"}
procs = {}

def _claude():
    return shutil.which("claude") or next((p for p in (os.path.expanduser("~/.claude/local/claude"), "/opt/homebrew/bin/claude", "/usr/local/bin/claude") if os.path.exists(p)), None)
def hay_claude(): return bool(_claude())
def _ytdlp():
    if shutil.which("yt-dlp"): return ["yt-dlp"]
    try:
        import yt_dlp  # noqa: F401
        return [__import__('sys').executable, "-m", "yt_dlp"]
    except Exception: return None
def hay_ytdlp(): return bool(_ytdlp())

def _jp(i): return os.path.join(EDIC, i, "job.json")
def leer(i):
    try: return json.load(open(_jp(i)))
    except Exception: return None
def guardar(j):
    os.makedirs(os.path.join(EDIC, j["id"]), exist_ok=True)
    tmp = _jp(j["id"]) + ".tmp"; json.dump(j, open(tmp, "w"), ensure_ascii=False, indent=1); os.replace(tmp, _jp(j["id"]))

def listar():
    out = []
    if os.path.isdir(EDIC):
        for i in os.listdir(EDIC):
            j = leer(i)
            if not j: continue
            if j["estado"] in ("editando", "preparando") and i not in procs: j["estado"] = "cortada"; j["detalle"] = "La app se cerró mientras editaba."; guardar(j)
            out.append({k: j.get(k) for k in ("id", "estado", "nombre", "formato", "inicio", "fin", "resultado", "detalle", "nrefs")})
    return sorted(out, key=lambda x: x["inicio"] or "", reverse=True)

def nombre_seguro(n):
    base, ext = os.path.splitext(os.path.basename(n))
    base = re.sub(r"[^\w .\-()áéíóúñÁÉÍÓÚÑ]", "_", base).strip() or "video"
    return base[:80] + (ext.lower() if ext.lower() in (".mp4", ".mov", ".m4v") else ".mp4")

def recibir(rfile, n, nombre, es_ref=False):
    """guarda el bruto (o una referencia) en datos/ediciones/_entrada/ (sin límite de tamaño: puede ser un .MOV de iPhone)"""
    os.makedirs(ENTRADA, exist_ok=True)
    nom = secrets.token_hex(3) + "-" + nombre_seguro(nombre); path = os.path.join(ENTRADA, nom); falta = n
    with open(path + ".parcial", "wb") as f:
        while falta > 0:
            b = rfile.read(min(1 << 20, falta))
            if not b: break
            f.write(b); falta -= len(b)
    if falta: os.remove(path + ".parcial"); raise ValueError("la subida se cortó")
    os.replace(path + ".parcial", path)
    info = {"archivo": nom, "nombre": nombre_seguro(nombre), "mb": round(n / 1e6, 1)}
    try:
        o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "json", path], capture_output=True, text=True, timeout=30)
        d = json.loads(o.stdout); s = (d.get("streams") or [{}])[0]
        info.update(w=s.get("width"), h=s.get("height"), dur=round(float(d.get("format", {}).get("duration", 0)), 1))
    except Exception: pass
    return info

LINK = re.compile(r"^https://(www\.)?(instagram\.com|instagr\.am|tiktok\.com|vm\.tiktok\.com|youtube\.com|youtu\.be)/\S+$")

def armar_prompt(j):
    refs = "\n".join(f"- `{r}`" for r in j["refs_locales"]) or "- (ninguna descargada)"
    fallidos = "\n".join(f"- {u}" for u in j.get("links_fallidos", []))
    return f"""Sos un editor de video profesional de reels. Esta edición se pidió desde la app "Programar reels", así que trabajá solo, sin hacer preguntas: si algo es dudoso, decidí con criterio y anotalo al final.

Carpeta de trabajo (trabajá SOLO acá adentro): la carpeta actual.
Video bruto: `{j['bruto']}`
Videos de referencia (el estilo a imitar):
{refs}
{('Links que no se pudieron bajar (intentá con yt-dlp; si no se puede, ignoralos):' + chr(10) + fallidos) if fallidos else ''}
Formato de salida: {FORMATOS[j['formato']]}.
Duración objetivo: {j.get('duracion') or 'la que mejor funcione para el contenido'}.
Cuenta: @{j.get('username') or '(sin conectar)'}.
Indicaciones: {j.get('notas') or '(ninguna en particular)'}

Cómo trabajar:
1. Mirá las referencias antes de editar: extraé cuadros (ffmpeg) y describí su estilo (subtítulos: fuente, tamaño, posición, color, animación; zooms; cortes; gráficos; música; color). Escribilo en `ESTILO.md` y copiá ese estilo. Si no hay referencias, usá un estilo limpio: subtítulos grandes y legibles a la altura de la pera, algunas palabras clave más grandes debajo, zooms suaves.
2. Transcribí el bruto con tiempos por palabra (whisper / faster-whisper; instalalo con pip si falta) y armá el corte.
3. Herramientas: ffmpeg + Python (Pillow, numpy, opencv si hacen falta). Instalá con pip lo que falte dentro de un venv en esta carpeta.

Reglas de edición:
- Cortá silencios, muletillas, tomas repetidas (quedate con la última buena) y los momentos sin voz donde mira para un costado. No cortes contexto que haga falta para entender.
- Hook en el primer segundo: la primera palabra entra enseguida.
- Subtítulos sincronizados con la palabra dicha (verificá los cortes midiendo silencios con silencedetect, no a ojo). Cuando hay 2 renglones, van casi pegados.
- Zooms suaves que aceleran y se asientan despacio; nada de golpes secos salvo para salir.
- Nunca pongas b-roll de otra orientación que la del video.
- Música de fondo baja (que la voz se entienda siempre) y avisá si tiene riesgo de copyright. Voz a −14 LUFS sin saturar.
- No subas nada a internet ni publiques en Instagram.
- Exportá MP4 H.264 High, 30 fps, 10–15 Mbps, AAC 48 kHz, en esta carpeta con el nombre `final.mp4`.
- Antes de terminar, revisá el resultado: cuadros clave, que no haya negros ni saltos dobles, sonido.
- Como ÚLTIMA línea de tu respuesta escribí exactamente: RESULTADO: final.mp4
"""

def iniciar(b, cfg):
    if b.get("formato") not in FORMATOS: raise ValueError("elegí el formato")
    bruto = os.path.basename(b.get("archivo") or "")
    if not bruto or not os.path.isfile(os.path.join(ENTRADA, bruto)): raise ValueError("primero subí el video bruto")
    if not hay_claude(): raise ValueError("para editar hace falta Claude Code instalado en esta compu (ver README)")
    refs = [os.path.basename(r) for r in (b.get("refs") or []) if os.path.isfile(os.path.join(ENTRADA, os.path.basename(r)))]
    links = [u.strip() for u in re.split(r"[\s,]+", b.get("links") or "") if u.strip()]
    malos = [u for u in links if not LINK.match(u)]
    if malos: raise ValueError(f"este link no es de Instagram, TikTok o YouTube: {malos[0][:80]}")
    i = datetime.datetime.now().strftime("%m%d-%H%M") + "-" + secrets.token_hex(2)
    d = os.path.join(EDIC, i); os.makedirs(os.path.join(d, "referencias"))
    shutil.move(os.path.join(ENTRADA, bruto), os.path.join(d, "bruto" + os.path.splitext(bruto)[1]))
    for r in refs: shutil.move(os.path.join(ENTRADA, r), os.path.join(d, "referencias", r))
    j = dict(id=i, estado="preparando", nombre=bruto.split("-", 1)[-1], bruto="bruto" + os.path.splitext(bruto)[1], formato=b["formato"],
             duracion=(b.get("duracion") or "").strip()[:60], notas=(b.get("notas") or "").strip()[:3000], links=links, username=(cfg or {}).get("username"),
             refs_locales=[f"referencias/{r}" for r in refs], nrefs=len(refs) + len(links),
             inicio=datetime.datetime.now().isoformat(timespec="seconds"), fin=None, resultado=None, detalle="Preparando…", pasos=[])
    guardar(j)
    threading.Thread(target=_correr, args=(i,), daemon=True).start()
    return {"id": i}

def _paso(j, txt):
    txt = re.sub(r"\s+", " ", txt).strip()
    if txt: j["pasos"] = (j["pasos"] + [txt[:220]])[-40:]; j["detalle"] = txt[:220]

def _correr(i):
    j = leer(i); d = os.path.join(EDIC, i); procs[i] = None
    yt = _ytdlp(); j["links_fallidos"] = []
    for n, u in enumerate(j["links"], 1):   # bajar las referencias pegadas como link
        if leer(i).get("estado") == "cancelada": procs.pop(i, None); return
        _paso(j, f"▸ Bajando referencia {n} de {len(j['links'])}"); guardar(j)
        ok = False
        if yt:
            r = subprocess.run(yt + ["-q", "--no-warnings", "--no-playlist", "-f", "mp4/best", "-o", f"referencias/link{n}.%(ext)s", u], cwd=d, capture_output=True, text=True, timeout=300)
            hechos = [f for f in os.listdir(os.path.join(d, "referencias")) if f.startswith(f"link{n}.")]
            if r.returncode == 0 and hechos: j["refs_locales"].append(f"referencias/{hechos[0]}"); ok = True
        if not ok: j["links_fallidos"].append(u)
    prompt = armar_prompt(j); open(os.path.join(d, "prompt.txt"), "w").write(prompt)
    j["estado"] = "editando"; _paso(j, "Arrancando la edición…"); guardar(j)
    log = open(os.path.join(d, "log.jsonl"), "w")
    p = subprocess.Popen([_claude(), "-p", prompt, "--output-format", "stream-json", "--verbose", "--permission-mode", "acceptEdits",
                          "--allowedTools", "Bash Read Write Edit Glob Grep"], cwd=d, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
    procs[i] = p; final = ""; ultimo = 0
    for line in p.stdout:
        log.write(line); log.flush()
        try: ev = json.loads(line)
        except Exception: continue
        if ev.get("type") == "assistant":
            for c in ev.get("message", {}).get("content", []):
                if c.get("type") == "text": _paso(j, c["text"])
                elif c.get("type") == "tool_use":
                    inp = c.get("input", {}); _paso(j, "▸ " + (inp.get("description") or os.path.basename(inp.get("file_path") or "") or c.get("name", "")))
        elif ev.get("type") == "result":
            final = ev.get("result") or ""
            if ev.get("is_error"): j["estado"] = "error"
        if time.time() - ultimo > 1: guardar(j); ultimo = time.time()
    p.wait(); log.close(); procs.pop(i, None)
    j["fin"] = datetime.datetime.now().isoformat(timespec="seconds")
    if (leer(i) or {}).get("estado") == "cancelada": j["estado"] = "cancelada"; j["detalle"] = "Cancelada."
    elif os.path.isfile(os.path.join(d, "final.mp4")):
        j["estado"] = "lista"; j["resultado"] = "final.mp4"; j["detalle"] = "Lista."
    else:
        j["estado"] = "error"; j["detalle"] = final.strip()[-400:] or f"Claude terminó sin dejar el video (código {p.returncode})."
    j["resumen"] = final[-4000:]
    guardar(j)

def cancelar(i):
    p = procs.get(i); j = leer(i)
    if not j: raise ValueError("no existe esa edición")
    if p and p.poll() is None:
        try: os.killpg(p.pid, signal.SIGTERM)
        except Exception: p.terminate()
    j["estado"] = "cancelada"; j["detalle"] = "Cancelada."; guardar(j)
    return {"ok": True}

def detalle(i):
    if not re.fullmatch(r"[\w-]+", i or ""): raise ValueError("edición inválida")
    j = leer(i)
    if not j: raise ValueError("no existe esa edición")
    est = os.path.join(EDIC, i, "ESTILO.md")
    j["estilo"] = open(est).read()[:20000] if os.path.exists(est) else None
    return j

def ruta_resultado(i):
    if not re.fullmatch(r"[\w-]+", i or ""): return None
    f = os.path.join(EDIC, i, "final.mp4")
    return f if os.path.isfile(f) else None
