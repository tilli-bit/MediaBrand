// Pantalla de estadísticas. Usa comun.js y analisis.js. La página define api(path) y USERNAME.
// ---------- estadísticas ----------
let sCuenta = null, SD = null;
const fil = { orden: "recientes", tipo: "todos", nivel: "todos", vista: "reels" };
async function stats(forzar = false) {
  $("s-body").innerHTML = `<div class="glass prof"><span class="ph"></span><div><div class="u">@${esc(USERNAME)}</div><div class="m">Cargando…</div></div></div>
    <div class="loading"><span class="spin"></span>Leyendo tus reels y sus métricas… la primera vez puede tardar hasta un minuto.</div>`;
  try {
    const r = await api(`/api/estadisticas${forzar ? "?forzar=1" : ""}`);
    r.analisis = analizar(r);   // web/analisis.js: misma rúbrica en la app y en el panel
    SD = r; pintarStats();
  } catch (e) { $("s-body").innerHTML = `<div class="card vacío error">${esc(e.message)}</div>`; }
}

const ORD = { recientes: "Recientes", views: "Vistas", likes: "Likes", saved: "Guardados", shares: "Compartidos", comments: "Comentarios", engagement: "Engagement", retencion: "Retención", xmed: "× mediana" };
function valor(m, a, k) {
  if (k === "recientes") return Date.parse(m.timestamp);
  if (k === "engagement") return a.engagement ?? -1;
  if (k === "retencion") return (a.metricas || {}).retencion ?? -1;
  if (k === "xmed") return a.xmed ?? -1;
  return (m.ins || {})[k] ?? -1;
}
function setFil(k, v) { fil[k] = v; pintarStats(); }

function pintarStats() {
  const r = SD, P = r.perfil, A = r.analisis || {}, p28 = r.periodos[28] || {}, p7 = r.periodos[7] || {};
  const RA = Object.fromEntries((A.reels || []).map(x => [x.id, x]));
  const medN = (A.medianas || {}).normal || {}, nTrial = r.media.filter(m => m.trial).length;
  const outs = (A.reels || []).filter(x => x.nivel === "outlier").length;
  const seg28 = r.seguidores.reduce((a, b) => a + (b.n || 0), 0), maxS = Math.max(1, ...r.seguidores.map(x => x.n || 0));
  const mc = Object.fromEntries((A.metricas_cuenta || []).map(x => [x.nombre, x]));
  $("top-extra").textContent = `datos de las ${r.actualizado}`;

  let lista = r.media.map(m => ({ m, a: RA[m.id] || {} }));
  if (fil.tipo === "normal") lista = lista.filter(x => !x.m.trial); else if (fil.tipo === "trial") lista = lista.filter(x => x.m.trial);
  if (fil.nivel === "outlier") lista = lista.filter(x => x.a.nivel === "outlier"); else if (fil.nivel === "flop") lista = lista.filter(x => x.a.nivel === "flop");
  lista.sort((x, y) => valor(y.m, y.a, fil.orden) - valor(x.m, x.a, fil.orden));

  const fs = mc["Seguidores por 1.000 de alcance (28 d)"] || {}, gc = mc["Guardados + compartidos / alcance (28 d)"] || {}, rs = mc["Reels por semana (últimos 28 d)"] || {};
  let h = `<div class="glass prof">${P.profile_picture_url ? `<img src="${esc(P.profile_picture_url)}" alt="">` : `<span class="ph"></span>`}
      <div><div class="u">@${esc(P.username)}</div><div class="m"><b>${kfmt(P.followers_count)}</b> seguidores · <b>${r.media.length}</b> reels leídos (${nTrial} trial) · actualizado ${esc(r.actualizado)}</div></div>
      <span class="sp"></span>
      <a class="btn" href="https://www.instagram.com/${esc(P.username)}/" target="_blank">Ver perfil ↗</a>
      <button class="btn" onclick="stats(true)"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>Actualizar</button></div>
    <div class="kpis">
      <div class="glass kpi"><div class="v">${r.media.length}</div><div class="l">Reels analizados</div></div>
      <div class="glass kpi"><div class="v">${kfmt(Math.trunc(medN.views || 0))}</div><div class="l">Tu mediana de vistas por reel normal</div></div>
      <div class="glass kpi"><div class="v">${outs} <small>de ${r.media.length}</small></div><div class="l">Outliers · rindieron ×1,5 o más</div></div>
      <div class="glass kpi"><div class="v ${fs.nivel ? "lvl-" + fs.nivel : ""}">${esc(fs.valor || "–")}</div><div class="l">Seguidores por 1.000 de alcance (28 d)</div></div>
      <div class="glass kpi"><div class="v">${esc(gc.valor || "–")}</div><div class="l">Guardados + compartidos / alcance (28 d)</div></div>
      <div class="glass kpi"><div class="v ${rs.nivel ? "lvl-" + rs.nivel : ""}">${esc(rs.valor || "–")}</div><div class="l">Reels por semana · ${esc(rs.detalle || "")}</div></div>
    </div>
    <div class="vtabs"><button class="pill ${fil.vista !== "plan" ? "on" : ""}" onclick="setFil('vista','reels')">Reels y métricas</button>
      <button class="pill ${fil.vista === "plan" ? "on" : ""}" onclick="setFil('vista','plan')">Qué seguir haciendo${(A.plan || []).length ? ` <span class="cnt">${A.plan.length}</span>` : ""}</button></div>
    ${fil.vista === "plan" ? ((A.plan || []).length || (A.evitar || []).length ? `<div class="glass plan"><div class="plan-h"><h3>Qué seguir haciendo</h3><span class="small">Sacado de lo que mejor te funcionó</span></div>
      <div class="plan-g">${A.plan.map((x, i) => `<div class="pi"><span class="pn">${String(i + 1).padStart(2, "0")}</span><div><b>${esc(x.titulo)}</b><p>${esc(x.texto)}</p>
        ${(x.ids || []).length ? `<div class="pthumbs">${x.ids.map(id => { const mm = r.media.find(z => z.id === id); return mm && mm.thumb ? `<img src="${esc(mm.thumb)}" alt="" onclick="ficha('${id}')">` : ""; }).join("")}</div>` : ""}</div></div>`).join("")}
      ${(A.evitar || []).map(x => `<div class="pi ev"><span class="pn">✕</span><div><b>${esc(x.titulo)}</b><p>${esc(x.texto)}</p></div></div>`).join("")}</div></div>` : `<div class="card vacío">Todavía no hay suficientes reels para sacar recomendaciones.</div>`) : `
    <div class="cols"><div>
      <div class="filters">
        <div class="pills"><span class="lab">Ordenar</span>${Object.entries(ORD).map(([k, l]) => `<button class="pill ${fil.orden === k ? "on" : ""}" onclick="setFil('orden','${k}')">${l}</button>`).join("")}</div>
        <div class="pills"><span class="lab">Mostrar</span>
          ${[["todos", "Todos"], ["normal", "Normales"], ["trial", "Trial"]].map(([k, l]) => `<button class="pill ${fil.tipo === k ? "on" : ""}" onclick="setFil('tipo','${k}')">${l}</button>`).join("")}
          <span style="width:10px"></span>
          ${[["todos", "Todos"], ["outlier", "Outliers ×1,5+"], ["flop", "Flops"]].map(([k, l]) => `<button class="pill ${fil.nivel === k ? "on" : ""}" onclick="setFil('nivel','${k}')">${l}</button>`).join("")}</div>
      </div>
      <div class="grid">${lista.length ? lista.map(({ m, a }) => tarjeta(m, a)).join("") : `<div class="small">No hay reels con ese filtro.</div>`}</div>
    </div>
    <div class="side-stack">
      ${(A.lectura || []).length ? `<div class="glass lect"><h3>Tu lectura</h3><div class="sub">Sacada de tus números, no de una teoría. Sólo cuenta Instagram (no lo compartido a Facebook).</div><ul>${A.lectura.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
      ${A.objetivo ? `<div class="glass lect"><h3>Qué tiene que lograr</h3><div class="sub">${esc(A.objetivo.titulo)}</div><ul><li>${esc(A.objetivo.texto)}</li>${(A.resumen || []).map(x => `<li><b style="color:var(--ink)">${esc(x.titulo)}.</b> ${esc(x.texto)}</li>`).join("")}</ul></div>` : ""}
      <div class="glass lect"><h3>Cuenta</h3><div class="sub">Últimos 7 días (28 días abajo)</div>
        <div class="mini-kpis">
          <div><b>${kfmt(p7.views)}</b><span>vistas · ${kfmt(p28.views)}</span></div><div><b>${kfmt(p7.reach)}</b><span>alcance · ${kfmt(p28.reach)}</span></div>
          <div><b>${kfmt(p7.saves)}</b><span>guardados · ${kfmt(p28.saves)}</span></div><div><b>${kfmt(p7.shares)}</b><span>compartidos · ${kfmt(p28.shares)}</span></div>
          <div><b>${kfmt(p7.accounts_engaged)}</b><span>interactuaron · ${kfmt(p28.accounts_engaged)}</span></div><div><b>+${num(seg28)}</b><span>seguidores en 28 d</span></div>
        </div>
        <div class="bars">${r.seguidores.map(x => `<i title="${esc(x.dia)}: +${x.n}" style="height:${(x.n || 0) / maxS * 100}%"></i>`).join("")}</div>
        <div class="small" style="margin-top:4px">Seguidores nuevos por día</div></div>
    </div></div>`}`;
  $("s-body").innerHTML = h;
  if (location.hash.endsWith("-ficha") && !pintarStats.vista) { pintarStats.vista = true; ficha(lista[0].m.id); }
}

function tarjeta(m, a) {
  const I = m.ins || {}, x = a.xmed;
  return `<div class="glass rc" onclick="ficha('${m.id}')">
    <div class="th">${m.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'noimg',textContent:'sin portada'}))">` : `<div class="noimg">sin portada</div>`}
      ${a.nivel === "nuevo" ? `<span class="badge l">nuevo</span>` : x != null ? `<span class="badge l ${a.nivel === "outlier" ? "out" : a.nivel === "flop" ? "flop" : ""}">×${fx(x)}</span>` : ""}
      ${m.dur ? `<span class="badge r">◷ ${Math.round(m.dur)}s</span>` : ""}
      ${m.trial ? `<span class="badge tr">TRIAL</span>` : ""}</div>
    <div class="bd"><div class="cp">${esc(m.caption || "(sin caption)")}</div>
      <div class="vw">${kfmt(I.views)} <small>vistas en IG</small></div>
      <div class="ms"><span>♥ <b>${kfmt(I.likes)}</b></span><span>⤴ <b>${kfmt(I.shares)}</b></span><span>⌑ <b>${kfmt(I.saved)}</b></span><span>💬 <b>${kfmt(I.comments)}</b></span>${I.ig_reels_avg_watch_time != null ? `<span>▶ <b>${fx(I.ig_reels_avg_watch_time / 1000)}s</b></span>` : ""}</div>
      <div class="fd">${fmtFecha(m.timestamp, true)}</div></div></div>`;
}

function ficha(id) {
  const m = SD.media.find(x => x.id === id), a = ((SD.analisis || {}).reels || []).find(x => x.id === id) || {}, I = m.ins || {}, V = a.vs_mediana || {};
  const med = ((SD.analisis || {}).medianas || {})[m.trial ? "trial" : "normal"] || {};
  const filas = [["Vistas", "views"], ["Alcance", "reach"], ["Likes", "likes"], ["Guardados", "saved"], ["Compartidos", "shares"], ["Comentarios", "comments"], ["Retención", "retencion"], ["Seg. vistos", "awt"]];
  const ESC = 3;   // la barra llega hasta ×3; la marca es tu mediana (×1)
  const eng = a.engagement, engMed = med.reach ? ((med.likes || 0) + (med.comments || 0) + (med.shares || 0) + (med.saved || 0)) / med.reach : null;
  const titulo = (m.caption || "(sin caption)").split("\n")[0];
  abrir(`<div class="ficha"><div class="izq">${m.thumb ? `<img src="${esc(m.thumb)}" alt="">` : ""}
      ${a.xmed != null ? `<span class="badge l ${a.nivel === "outlier" ? "out" : ""}">×${fx(a.xmed)}</span>` : ""}${m.trial ? `<span class="badge tr">TRIAL</span>` : ""}</div>
    <div class="der"><button class="xclose" onclick="$('dlg').close()">×</button>
      <p class="eyebrow">${a.nivel === "nuevo" ? "Nuevo · juntando datos" : (a.nivel === "outlier" ? "Outlier" : a.nivel === "flop" ? "Flop" : "En tu norma") + ` · ×${fx(a.xmed)} tu mediana${m.trial ? " de trial" : ""}`}</p>
      <h2>${esc(titulo)}</h2>
      <div class="small">${fmtFecha(m.timestamp)} · engagement ${pct(eng, 2)} (tu mediana ${pct(engMed, 2)})${m.dur ? ` · ${Math.round(m.dur)} s` : ""}${I.ig_reels_avg_watch_time != null ? ` · se vio ${fx(I.ig_reels_avg_watch_time / 1000)} s en promedio` : ""}</div>
      <div class="barras">${filas.map(([l, k]) => { const r = V[k]; const w = r == null ? 0 : Math.min(r, ESC) / ESC * 100;
        const raw = k === "retencion" ? pct((a.metricas || {}).retencion, 0) : k === "awt" ? (I.ig_reels_avg_watch_time != null ? fx(I.ig_reels_avg_watch_time / 1000) + " s" : "–") : num(I[k]);
        return `<span class="n">${l}</span><span class="t"><i class="${r != null && r < 1 ? "down" : ""}" style="width:${w}%"></i><u style="left:${100 / ESC}%"></u></span><span class="x">${r == null ? "–" : "×" + fx(r)}<br><span class="small" style="font-weight:500">${raw}</span></span>`; }).join("")}</div>
      <div class="small">La barra compara con tu mediana (la marca). ×1,0 = igual que tu norma · ×3 o más llena la barra.<br>Son números de Instagram solamente: si el reel se compartió a Facebook, la app del celular suma las vistas y likes de allá y por eso ahí ves más.</div>
      <div class="porq"><p class="eyebrow">Por qué</p>${(a.porque || []).map(x => `<p>${esc(x)}</p>`).join("") || "<p>Todavía no hay suficientes datos para este reel.</p>"}
        ${a.recomendacion ? `<p class="rec">→ ${esc(a.recomendacion)}</p>` : ""}</div>
      ${(a.etiquetas || []).length ? `<div class="tags">${a.etiquetas.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      <p style="margin-top:16px"><a class="btn mini" href="${esc(m.permalink)}" target="_blank">Abrir en Instagram ↗</a></p>
      ${m.caption && m.caption.length > titulo.length ? `<p class="small" style="white-space:pre-wrap">${esc(m.caption)}</p>` : ""}
    </div></div>`, true);
}

