# Todo lo que habla con Instagram: validar el token, publicar un reel (subida directa, sin servidor intermedio),
# leer estadísticas y renovar el token. Sólo biblioteca estándar de Python.
import http.client, json, os, re, ssl, time, urllib.error, urllib.parse, urllib.request

VER = "v23.0"
CTX = ssl.create_default_context()
try:
    import certifi  # opcional: algunos Python de macOS no traen certificados
    CTX = ssl.create_default_context(cafile=certifi.where())
except Exception:
    pass

def host_de(token):
    """Los tokens de "Instagram Login" empiezan con IG; los de Facebook / Business Manager con EAA."""
    return f"https://graph.instagram.com/{VER}" if token.startswith("IG") else f"https://graph.facebook.com/{VER}"

def tapar(texto, token):
    s = str(texto)
    return s.replace(token, "•••") if token else s

def _req(method, url, token, params=None, timeout=60):
    params = dict(params or {}); params["access_token"] = token
    data = None
    if method == "GET": url += "?" + urllib.parse.urlencode(params)
    else: data = urllib.parse.urlencode(params).encode()
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=data, method=method), timeout=timeout, context=CTX) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        try: err = json.loads(e.read()).get("error", {})
        except Exception: err = {}
        msg = err.get("message", "")
        if err.get("code") == 190 or "decrypt" in msg.lower() or "access token" in msg.lower():
            raise RuntimeError("el token no es válido o venció: generá uno nuevo y pegalo con «Cambiar token»")
        raise RuntimeError(tapar(f"Instagram: {msg or e.code}", token))
    except urllib.error.URLError as e:
        raise RuntimeError(f"sin conexión con Instagram ({e.reason})")

class Cuenta:
    def __init__(self, cfg):
        self.token, self.uid, self.username = cfg["token"], cfg["uid"], cfg.get("username", "")
        self.host = host_de(self.token)
    def get(self, path, **p): return _req("GET", f"{self.host}/{path}", self.token, p)
    def post(self, path, **p): return _req("POST", f"{self.host}/{path}", self.token, p)

# ---------- conectar ----------
class FaltaID(ValueError):
    """El token funciona pero no deja ver qué cuenta de Instagram maneja (usuario del sistema con permisos sólo de Instagram)."""

def _ig(token, uid):
    r = _req("GET", f"{host_de(token)}/{uid}", token, {"fields": "id,username,name,profile_picture_url"})
    return {"uid": str(r["id"]), "username": r.get("username"), "nombre": r.get("name") or r.get("username"), "foto": r.get("profile_picture_url")}

def detectar(token, cuenta_id=None):
    """Con el token pegado devuelve las cuentas de Instagram que maneja: [{uid, username, nombre, foto}].
    Prueba, en orden: token de Instagram Login (IG…), páginas de Facebook, los permisos del token, el Business Manager.
    Si con nada de eso aparece la cuenta (token de usuario del sistema con permisos sólo de Instagram), pide el ID de la cuenta."""
    token = token.strip()
    if len(token) < 40 or " " in token: raise ValueError("eso no parece un token de Instagram (es una cadena larga sin espacios)")
    if token.startswith("IG"):
        me = _req("GET", f"{host_de(token)}/me", token, {"fields": "user_id,username,name,profile_picture_url"})
        return [{"uid": str(me.get("user_id") or me.get("id")), "username": me.get("username"), "nombre": me.get("name") or me.get("username"), "foto": me.get("profile_picture_url")}]
    cid = re.sub(r"\s", "", str(cuenta_id or ""))
    if cid:   # el usuario escribió el ID: se valida con el mismo token
        if not cid.isdigit(): raise FaltaID("hace falta el número de ID de la cuenta (sólo números, suele empezar con 1784), no el @usuario")
        try: return [_ig(token, cid)]
        except RuntimeError as e:
            if "válido" in str(e): raise
            raise FaltaID("ese ID no corresponde a una cuenta que este token pueda manejar. Revisá el número y que la cuenta esté asignada al usuario del sistema")
    me = _req("GET", f"{host_de(token)}/me", token, {"fields": "id"})   # si el token no sirve, falla acá con un mensaje claro
    out, vistos = [], set()
    def sumar(c):
        if c and c["uid"] not in vistos: vistos.add(c["uid"]); out.append(c)
    try:   # 1) páginas de Facebook con Instagram conectado
        r = _req("GET", f"{host_de(token)}/me/accounts", token, {"fields": "name,instagram_business_account{id,username,profile_picture_url}", "limit": 100})
        for p in r.get("data", []):
            a = p.get("instagram_business_account")
            if a: sumar({"uid": a["id"], "username": a.get("username"), "nombre": p.get("name"), "foto": a.get("profile_picture_url")})
    except RuntimeError: pass
    if not out:   # 2) las cuentas a las que el token tiene permiso (debug_token → granular_scopes.target_ids)
        try:
            d = _req("GET", f"{host_de(token)}/debug_token", token, {"input_token": token}).get("data", {})
            for g in d.get("granular_scopes", []):
                if g.get("scope", "").startswith("instagram"):
                    for t in g.get("target_ids", []):
                        try: sumar(_ig(token, t))
                        except RuntimeError: pass
        except RuntimeError: pass
    if not out:   # 3) cuentas de Instagram del Business Manager (si el token tiene business_management)
        try:
            r = _req("GET", f"{host_de(token)}/me/businesses", token, {"fields": "owned_instagram_accounts{id,username,profile_picture_url},instagram_business_accounts{id,username,profile_picture_url}"})
            for b in r.get("data", []):
                for k in ("owned_instagram_accounts", "instagram_business_accounts"):
                    for a in (b.get(k) or {}).get("data", []): sumar({"uid": a["id"], "username": a.get("username"), "nombre": a.get("username"), "foto": a.get("profile_picture_url")})
        except RuntimeError: pass
    if not out: raise FaltaID("el token funciona, pero no deja ver qué cuenta de Instagram maneja: escribí el ID de la cuenta")
    return out

def renovar(cfg):
    """Los tokens de Instagram Login duran 60 días; se renuevan solos si pasaron 7 días desde la última vez."""
    if not cfg["token"].startswith("IG") or time.time() - cfg.get("renovado", 0) < 7 * 86400: return False
    r = _req("GET", "https://graph.instagram.com/refresh_access_token", cfg["token"], {"grant_type": "ig_refresh_token"})
    if r.get("access_token"): cfg["token"] = r["access_token"]; cfg["renovado"] = time.time(); return True
    return False

# ---------- publicar ----------
def publicar(cfg, path, caption, trial, avance=lambda f: None, log=lambda s: None):
    """Crea el contenedor con subida directa (upload_type=resumable), sube el archivo, espera a que Instagram lo procese y lo publica."""
    c = Cuenta(cfg)
    p = {"media_type": "REELS", "upload_type": "resumable", "caption": caption or "", "share_to_feed": "false" if trial else "true"}
    if trial: p["trial_params"] = json.dumps({"graduation_strategy": "MANUAL"})
    cont = c.post(f"{c.uid}/media", **p)
    cid = cont["id"]; uri = cont.get("uri") or f"https://rupload.facebook.com/ig-api-upload/{VER}/{cid}"
    log("subiendo el video a Instagram")
    size = os.path.getsize(path); u = urllib.parse.urlsplit(uri)
    con = http.client.HTTPSConnection(u.hostname, context=CTX, timeout=900)
    try:
        con.putrequest("POST", u.path + (("?" + u.query) if u.query else ""))
        for k, v in {"Authorization": f"OAuth {c.token}", "offset": "0", "file_size": str(size), "Content-Type": "application/octet-stream", "Content-Length": str(size)}.items():
            con.putheader(k, v)
        con.endheaders(); sent = 0
        with open(path, "rb") as f:
            while (b := f.read(1 << 20)):
                con.send(b); sent += len(b); avance(sent / size)
        r = con.getresponse(); body = r.read().decode(errors="replace")
        if r.status != 200: raise RuntimeError(tapar(f"falló la subida a Instagram ({r.status}): {body[:200]}", c.token))
    finally: con.close()
    log("Instagram está procesando el video")
    for _ in range(90):   # hasta 15 min
        st = c.get(cid, fields="status_code,status")
        if st.get("status_code") == "FINISHED": break
        if st.get("status_code") in ("ERROR", "EXPIRED"): raise RuntimeError(f"Instagram rechazó el video: {st.get('status') or st.get('status_code')}")
        time.sleep(10)
    else: raise RuntimeError("Instagram tardó demasiado en procesar el video")
    m = c.post(f"{c.uid}/media_publish", creation_id=cid)
    try: link = c.get(m["id"], fields="permalink").get("permalink")
    except Exception: link = None
    return {"media_id": m["id"], "permalink": link}

# ---------- estadísticas ----------
def estadisticas(cfg, img_proxy, duracion, tipos):
    c = Cuenta(cfg)
    perfil = c.get(c.uid, fields="username,name,followers_count,follows_count,media_count,profile_picture_url")
    now = int(time.time()); M = "reach,views,accounts_engaged,total_interactions,likes,comments,shares,saves"
    periodos = {}
    for dias in (7, 28):
        try:
            r = c.get(f"{c.uid}/insights", metric=M, period="day", metric_type="total_value", since=now - dias * 86400, until=now)
            periodos[dias] = {m["name"]: m.get("total_value", {}).get("value") for m in r.get("data", [])}
        except RuntimeError: periodos[dias] = {}
    try:
        seg = c.get(f"{c.uid}/insights", metric="follower_count", period="day", since=now - 29 * 86400, until=now)
        seguidores = [{"dia": v["end_time"][:10], "n": v["value"]} for v in (seg.get("data") or [{}])[0].get("values", [])]
    except RuntimeError: seguidores = []   # Instagram no lo da a cuentas de menos de 100 seguidores
    F = "id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count,is_shared_to_feed"
    media, pag = [], c.get(f"{c.uid}/media", fields=F, limit=50)
    while pag and len(media) < 60:
        media += [m for m in pag.get("data", []) if m.get("media_product_type") == "REELS"]
        nxt = (pag.get("paging") or {}).get("cursors", {}).get("after")
        if not nxt or not (pag.get("paging") or {}).get("next"): break
        pag = c.get(f"{c.uid}/media", fields=F, limit=50, after=nxt)
    media = media[:60]
    MI = "views,reach,likes,comments,shares,saved,total_interactions,ig_reels_avg_watch_time"
    def ins(m):
        try: m["ins"] = {k["name"]: k["values"][0]["value"] for k in c.get(f"{m['id']}/insights", metric=MI).get("data", [])}
        except Exception as e: m["ins"] = {"error": str(e)[:120]}
        m["thumb"] = img_proxy(m.pop("thumbnail_url", None))
        m["trial"] = tipos.get(m["id"]) == "trial" or m.get("is_shared_to_feed") is False
        mu = m.pop("media_url", None)
        if m.get("media_type") == "VIDEO": m["dur"] = duracion(m["id"], mu)
        return m
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(8) as ex: media = list(ex.map(ins, media))
    perfil["profile_picture_url"] = img_proxy(perfil.get("profile_picture_url"))
    return {"perfil": perfil | {"id": None}, "periodos": periodos, "seguidores": seguidores, "media": media}
