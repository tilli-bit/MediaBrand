// Análisis de estadísticas: por qué funciona (o no) cada reel, cruzando métricas del video con las de la cuenta.
// Todo se compara contra la mediana propia de la cuenta; los umbrales son orientativos.
(function (global) {
  const GATE = /[Cc]oment[aá]\s*["“'«]?[A-ZÁÉÍÓÚÑ]{3,}/;
  const H = 3600e3, TZ = new Date().getTimezoneOffset() * 60e3;   // hora local de esta compu

  const div = (a, b) => (a != null && b ? a / b : null);
  const med = xs => {
    const v = xs.filter(x => x != null && isFinite(x)).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  };
  const f = (x, d = 1) => x.toFixed(d).replace(".", ",");
  const p = (x, d = 1) => f(x * 100, d) + "%";
  const hay = (txt, ps) => ps.some(s => txt.includes(s));
  const ts = m => Date.parse(String(m.timestamp || "").replace(/\+0000$/, "+00:00"));
  const diaAR = m => { const t = ts(m); if (isNaN(t)) return null; return new Date(t - TZ).toISOString().slice(0, 10); };   // "YYYY-MM-DD" hora local
  const sumaDia = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 24 * H).toISOString().slice(0, 10);

  // ---------- métricas por reel ----------
  function metricas(m, followers, segPorDia, diasConPost) {
    const I = m.ins || {}, reach = I.reach, views = I.views, dur = m.dur, awt = I.ig_reels_avg_watch_time;
    const M = {
      views, awt,
      retencion: div(awt != null ? awt / 1000 : null, dur),
      revista: div(views, reach),
      share_rate: div(I.shares, reach),
      save_rate: div(I.saved, reach),
      guarda_comparte: reach ? ((I.shares || 0) + (I.saved || 0)) / reach : null,
      cpl: div(I.comments, I.likes),
      like_rate: div(I.likes, reach),
      alcance_vs_seg: div(reach, followers),
    };
    // seguidores ganados el día de publicación y el siguiente (hora AR); si ese día salió más de un reel no se atribuye
    const d = diaAR(m);
    if (d && (diasConPost[d] || 0) === 1 && d in segPorDia && (reach || 0) >= 500) {   // con poco alcance los seguidores del día no son de ese reel
      const g = (segPorDia[d] || 0) + (segPorDia[sumaDia(d, 1)] || 0);
      M.seguidores = g; M.follow_rate = div(g * 1000, reach);
    }
    return M;
  }

  // ---------- por qué funcionó (o no) ----------
  function reglas(m, M, md, gate) {
    const pq = []; let rec = null;
    const x = k => M[k] != null && md[k];
    const ret = M.retencion, xm = M.xmed, dur = m.dur || 0;
    if (x("retencion") && xm != null && ret < 0.6 * md.retencion && xm < 0.7) {
      pq.push("Se cayó en el arranque: retención muy por debajo de tu mediana y pocas vistas.");
      rec = "La primera palabra tiene que entrar enseguida y el hook ser una idea fuerte de 4 a 8 palabras o una escena que llame la atención.";
    }
    if (x("retencion") && ret >= md.retencion && x("share_rate") && M.share_rate >= md.share_rate) {
      pq.push("El hook y la idea se sostienen: retención y envíos arriba de tu mediana.");
      rec = rec || "Es un formato para repetir: hacé otro con el mismo molde esta semana.";
    }
    if (x("retencion") && ret >= md.retencion && x("guarda_comparte") && M.guarda_comparte < md.guarda_comparte) {
      pq.push("Lo miraron hasta el final pero no se lo llevaron: buena retención, pocos guardados y compartidos.");
      rec = rec || "Cerralo con una frase que se pueda repetir o algo que valga la pena guardar (pasos, un número, una lista).";
    }
    if (dur > 30 && ret != null && ret < 0.30) {
      pq.push(`En ${Math.floor(dur)} s la gente ve menos del 30%: se cae en el medio.`);
      rec = rec || "Recortalo o metele un giro tipo \"y acá viene lo importante\" antes del segundo 8.";
    }
    if (x("retencion") && ret < md.retencion && M.alcance_vs_seg && M.alcance_vs_seg > 1) {
      pq.push("Instagram lo empujó (llegó a más gente que tus seguidores) pero el arranque no retuvo.");
      rec = rec || "Lo más llamativo tiene que estar en el primer cuadro.";
    }
    if (x("share_rate") && x("save_rate")) {
      if (M.share_rate >= md.share_rate && M.save_rate < md.save_rate) pq.push("Se manda pero no se guarda: es identificación o humor. Suma alcance.");
      else if (M.save_rate >= md.save_rate && M.share_rate < md.share_rate) {
        pq.push("Es útil pero nadie lo comparte.");
        rec = rec || "Nombrá a quién se lo tendrían que mandar (\"mandáselo a…\").";
      }
    }
    if (xm != null && xm > 2 && x("follow_rate") && M.follow_rate < md.follow_rate) {
      pq.push("Tuvo alcance pero no trajo seguidores: gustó el video, no la cuenta.");
      rec = rec || "Hacé la parte 2 o convertilo en serie para que haya un motivo para seguirte.";
    }
    if (gate && M.cpl != null) {
      if (M.cpl < 0.03) { pq.push("Casi nadie comentó la palabra que pediste."); rec = rec || "Prometé algo más concreto y ligado al tema del video."; }
      else if (M.cpl > 0.06) pq.push(`El pedido de comentario funcionó: ${f(M.cpl, 2)} comentarios por like.`);
    } else if (M.cpl != null && M.cpl > 0.023) pq.push(`Generó conversación (${f(M.cpl, 3)} comentarios por like): tocaste algo que la gente quiere contar.`);
    if (dur > 0 && dur < 20 && ret != null && ret < 0.7) {
      pq.push("Es corto y no se ve dos veces: la idea no se entendió rápido.");
      rec = rec || "Una sola idea y menos texto en pantalla.";
    }
    if (x("guarda_comparte") && M.guarda_comparte > 1.5 * md.guarda_comparte && (xm || 0) >= 1) {
      pq.push(`Guardados más compartidos: ${p(M.guarda_comparte)} del alcance, más de 1,5× tu mediana. Funcionó.`);
      rec = "No busques tema nuevo: mismo tema, otro ángulo.";
    }
    if (M.revista && M.revista > 1.3) pq.push(`Se volvió a ver (${f(M.revista, 2)} vistas por persona alcanzada).`);
    return [pq, rec];
  }

  // ---------- análisis completo ----------
  function analizar(r) {
    const P = r.perfil, media = r.media.filter(m => !(m.ins || {}).error), followers = P.followers_count;
    const segPorDia = {};
    for (const s of r.seguidores || []) {   // end_time es el cierre del día: corresponde al día anterior
      if (s.dia) segPorDia[sumaDia(s.dia, -1)] = s.n || 0;
    }
    const diasConPost = {};
    for (const m of r.media) { const d = diaAR(m); if (d) diasConPost[d] = (diasConPost[d] || 0) + 1; }
    const reels = media.map(m => {
      const txt = " " + (m.caption || "").toLowerCase() + " ";
      const gate = GATE.test(m.caption || "");
      const tags = {};
      return { m, M: metricas(m, followers, segPorDia, diasConPost), tags, gate };
    });
    const claves = ["views", "awt", "reach", "likes", "comments", "shares", "saved", "retencion", "revista", "share_rate", "save_rate", "guarda_comparte", "cpl", "like_rate", "follow_rate"];
    for (const x of reels) { const I = x.m.ins || {}; for (const k of ["reach", "likes", "comments", "shares", "saved"]) x.M[k] = I[k]; }
    // trial y normales se comparan cada uno contra su propio grupo: los trial sólo los ven no seguidores
    const ahora = Date.now();
    for (const x of reels) { const t = ts(x.m); x.nuevo = !isNaN(t) && ahora - t < 48 * H; }   // con menos de 48 h todavía junta datos
    const grupos = { true: reels.filter(x => !!x.m.trial && !x.nuevo), false: reels.filter(x => !x.m.trial && !x.nuevo) };
    const meds = {};
    for (const g of ["true", "false"]) { meds[g] = {}; for (const k of claves) meds[g][k] = med(grupos[g].map(x => x.M[k])); }
    const VS = ["views", "reach", "likes", "saved", "shares", "comments", "retencion", "awt", "share_rate", "save_rate"];
    const MET = ["retencion", "share_rate", "save_rate", "alcance_vs_seg", "follow_rate", "cpl"];
    const etqs = x => Object.values(x.tags).filter(Boolean).concat(x.gate ? ["gate"] : []);
    const eng = M => div(["likes", "comments", "shares", "saved"].reduce((a, k) => a + (M[k] || 0), 0), M.reach);
    const outReels = reels.map(x => {
      const { M, m } = x, md = meds[String(!!m.trial)];
      M.xmed = div(M.views, md.views);
      const base = { id: m.id, etiquetas: etqs(x), metricas: Object.fromEntries(MET.map(k => [k, M[k] ?? null])),
                     vs_mediana: Object.fromEntries(VS.map(k => [k, div(M[k], md[k])])), engagement: eng(M), xmed: M.xmed };
      if (x.nuevo) return { ...base, nivel: "nuevo", porque: ["Publicado hace menos de 48 horas: todavía está juntando datos. Volvé a mirarlo pasado mañana."], recomendacion: null };
      const [pq, rec] = reglas(m, M, md, x.gate);
      const xm = M.xmed;
      const nivel = xm != null && xm >= 1.5 ? "outlier" : xm != null && xm <= 0.7 ? "flop" : "medio";
      if (xm != null) pq.unshift(`${f(xm)}× tus vistas medianas${m.trial ? " de trial" : ""}` + (xm > 2 ? " (pegó)" : "") + ".");
      if (M.seguidores != null) pq.push(`Ese día y el siguiente ganaste ${M.seguidores} seguidores (${f(M.follow_rate || 0)} por cada 1.000 de alcance).`);
      return { ...base, nivel, porque: pq, recomendacion: rec };
    });

    // ---------- cuenta ----------
    const p28 = (r.periodos || {})[28] || {}, seg28 = (r.seguidores || []).reduce((a, s) => a + (s.n || 0), 0);
    const hace28 = new Date(ahora - TZ - 28 * 24 * H).toISOString().slice(0, 10);
    const recientes = reels.filter(x => (diaAR(x.m) || hace28) > hace28);
    const porSemana = recientes.length / 4;
    const mc = [];
    const fr28 = div(seg28 * 1000, p28.reach);
    mc.push({ nombre: "Seguidores por 1.000 de alcance (28 d)", valor: fr28 != null ? f(fr28) : "–",
              detalle: "cuánto convierte tu alcance en seguidores",
              nivel: fr28 == null ? null : fr28 < 1 ? "bajo" : fr28 < 4 ? "bueno" : "excelente" });
    const gc = div((p28.saves || 0) + (p28.shares || 0), p28.reach);
    mc.push({ nombre: "Guardados + compartidos / alcance (28 d)", valor: gc != null ? p(gc) : "–", detalle: "pesa más que los likes", nivel: null });
    const en = div(p28.accounts_engaged, p28.reach);
    mc.push({ nombre: "Cuentas que interactuaron / alcance (28 d)", valor: en != null ? p(en) : "–", detalle: "mirá la tendencia, no el valor", nivel: null });
    mc.push({ nombre: "Reels por semana (últimos 28 d)", valor: f(porSemana), detalle: "lo ideal: 3 o más", nivel: porSemana < 2.5 ? "bajo" : "bueno" });

    const resumen = [];
    const con = outReels.filter(o => o.vs_mediana.views != null && o.nivel !== "nuevo");
    const cap = m => ((m.caption || "sin caption").split("\n")[0]).slice(0, 60);
    const mOf = id => reels.find(x => x.m.id === id).m;
    if (con.length) {
      const best = con.reduce((a, b) => (b.vs_mediana.views > a.vs_mediana.views ? b : a));
      const worst = con.reduce((a, b) => (b.vs_mediana.views < a.vs_mediana.views ? b : a));
      resumen.push({ titulo: `El que mejor anduvo: "${cap(mOf(best.id))}"`, texto: `${f(best.vs_mediana.views)}× tus vistas medianas. ` + (best.recomendacion || "") });
      resumen.push({ titulo: `El que menos anduvo: "${cap(mOf(worst.id))}"`, texto: `${f(worst.vs_mediana.views)}× tus vistas medianas. ` + (worst.recomendacion || "") });
    }
    if (p28.reach && recientes.length) {   // dependencia de un hit
      const top = recientes.reduce((a, b) => (((b.m.ins || {}).reach || 0) > ((a.m.ins || {}).reach || 0) ? b : a));
      const share = div((top.m.ins || {}).reach, p28.reach);
      if (share && share > 0.4) resumen.push({ titulo: "La cuenta depende de un solo reel", texto: `Un reel explica cerca del ${p(share, 0)} del alcance de 28 días. Hacé serie de ese tema.` });
    }
    const g = reels.filter(x => x.gate).length;
    if (reels.length) resumen.push({ titulo: "Pedidos de comentario", texto: `${g} de los últimos ${reels.length} reels piden comentar una palabra.` + (g ? "" : " Probalo en un reel que haya funcionado: suele multiplicar los comentarios.") });
    const objetivo = { titulo: "Contenido que se guarda y se comparte", texto: "Los likes dicen poco. Lo que hace crecer la cuenta es que miren el video entero, lo guarden, lo manden y te sigan." };

    // ---------- tu lectura: patrones sacados de los datos ----------
    const lectura = [];
    const conX = reels.map((x, i) => [x, outReels[i]]).filter(([, o]) => o.xmed != null && o.nivel !== "nuevo");
    const miles = n => Math.trunc(n || 0).toLocaleString("es-AR");
    if (conX.length) {
      const outs = conX.filter(([, o]) => o.nivel === "outlier"), flops = conX.filter(([, o]) => o.nivel === "flop");
      lectura.push(`Tu mediana es de ${miles(meds.false.views)} vistas por reel normal` + (meds.true.views ? ` y ${miles(meds.true.views)} por trial` : "") +
                   `. ${outs.length} de ${conX.length} reels la superan ×1,5 y ${flops.length} quedan por debajo de ×0,7.`);
      const dias = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"], porDia = {};
      for (const [x, o] of conX) { const t = ts(x.m); if (!isNaN(t)) (porDia[new Date(t - TZ).getUTCDay()] ||= []).push(o.xmed); }
      const validos = Object.entries(porDia).filter(([, v]) => v.length >= 2);
      if (validos.length >= 2) {
        const [bd, bv] = validos.reduce((a, b) => (med(b[1]) > med(a[1]) ? b : a));
        const resto = validos.filter(([k]) => k !== bd).flatMap(([, v]) => v);
        lectura.push(`Tus reels rinden mejor los ${dias[bd]}: ${f(med(bv))}× de mediana, contra ${f(med(resto))}× el resto de los días.`);
      }
      const horas = {};
      for (const [x, o] of conX) {
        const t = ts(x.m); if (isNaN(t)) continue; const hh = new Date(t - TZ).getUTCHours();
        (horas[hh >= 6 && hh < 12 ? "mañana (6 a 12)" : hh >= 12 && hh < 18 ? "tarde (12 a 18)" : hh >= 18 ? "noche (18 a 24)" : "madrugada"] ||= []).push(o.xmed);
      }
      const hv = Object.entries(horas).filter(([, v]) => v.length >= 2);
      if (hv.length >= 2) { const [bh, bv] = hv.reduce((a, b) => (med(b[1]) > med(a[1]) ? b : a)); lectura.push(`El horario que mejor te funciona es la ${bh}: ${f(med(bv))}× de mediana.`); }
      if (outs.length >= 2) {
        const ox = outs.map(([x]) => x), rx = conX.filter(([, o]) => o.nivel !== "outlier").map(([x]) => x);
        const nombres = { share_rate: "los compartidos", save_rate: "los guardados", cpl: "los comentarios", retencion: "la retención", revista: "las re-vistas" };
        const dif = [];
        for (const [k, nom] of Object.entries(nombres)) { const a = med(ox.map(x => x.M[k])), b = med(rx.map(x => x.M[k])); if (a && b) dif.push([a / b, nom]); }
        if (dif.length) { const [r_, nom] = dif.reduce((a, b) => (b[0] > a[0] ? b : a)); if (r_ > 1.2) lectura.push(`Lo que tienen en común tus outliers: ${nom} (×${f(r_)} frente al resto). Ahí está el patrón a repetir.`); }
        const dO = med(ox.map(x => x.m.dur)), dR = med(rx.map(x => x.m.dur));
        if (dO && dR && Math.abs(dO - dR) > 8) lectura.push(`Tus outliers duran ${Math.trunc(dO)} s de mediana y el resto ${Math.trunc(dR)} s.`);
      }
      if (grupos.true.length && grupos.false.length) {
        const a = med(grupos.true.map(x => x.M.alcance_vs_seg)), b = med(grupos.false.map(x => x.M.alcance_vs_seg));
        if (a && b) lectura.push(`Los trial llegan a ${p(a, 0)} de tu cantidad de seguidores y los normales a ${p(b, 0)}: es lo que te dice cómo responde gente que no te sigue.`);
      }
      const gan = conX.filter(([x, o]) => x.m.trial && o.nivel === "outlier");
      if (gan.length) lectura.push(`${gan.length} trial ${gan.length === 1 ? "superó" : "superaron"} ×1,5 su grupo: conviene pasarlos a la grilla como normales.`);
    }
    // ---------- qué seguir haciendo: recomendaciones sacadas de lo que mejor funcionó ----------
    const plan = [], evitar = [];
    if (conX.length >= 6) {
      const medTodo = med(conX.map(([, o]) => o.xmed));
      // duración que mejor anda
      const franjas = [["menos de 20 s", 0, 20], ["20 a 40 s", 20, 40], ["40 a 70 s", 40, 70], ["más de 70 s", 70, 1e9]], porF = {};
      for (const [x, o] of conX) { const d = x.m.dur; if (!d) continue; const fr = franjas.find(([, a, b]) => d >= a && d < b); (porF[fr[0]] ||= []).push(o.xmed); }
      const fv = Object.entries(porF).filter(([, v]) => v.length >= 3).map(([k, v]) => [k, med(v), v.length]);
      if (fv.length >= 2) {
        const b = fv.reduce((a, c) => (c[1] > a[1] ? c : a)), w = fv.reduce((a, c) => (c[1] < a[1] ? c : a));
        plan.push({ titulo: `Duración: ${b[0]}`, texto: `En esa franja rendís ×${f(b[1])} de mediana (${b[2]} reels); la peor es ${w[0]} con ×${f(w[1])}. Editá apuntando a esa duración.` });
      }
      // cuándo publicar
      const dias = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"], porDia = {}, porHora = {};
      for (const [x, o] of conX) {
        const t = ts(x.m); if (isNaN(t)) continue; const d = new Date(t - TZ), hh = d.getUTCHours();
        (porDia[d.getUTCDay()] ||= []).push(o.xmed);
        (porHora[hh >= 6 && hh < 12 ? "a la mañana" : hh >= 12 && hh < 18 ? "a la tarde" : hh >= 18 ? "a la noche" : "de madrugada"] ||= []).push(o.xmed);
      }
      const bd = Object.entries(porDia).filter(([, v]) => v.length >= 2).reduce((a, b) => (!a || med(b[1]) > med(a[1]) ? b : a), null);
      const bh = Object.entries(porHora).filter(([, v]) => v.length >= 2).reduce((a, b) => (!a || med(b[1]) > med(a[1]) ? b : a), null);
      if (bd && bh) plan.push({ titulo: `Publicá los ${dias[bd[0]]} ${bh[0]}`, texto: `Es tu mejor día (×${f(med(bd[1]))}) y tu mejor franja horaria (×${f(med(bh[1]))}). Dejá ahí el reel más fuerte de la semana.` });
      // el molde de los outliers
      const outsX = conX.filter(([, o]) => o.nivel === "outlier").map(([x]) => x), restoX = conX.filter(([, o]) => o.nivel !== "outlier").map(([x]) => x);
      if (outsX.length >= 2) {
        const señales = [["retencion", "que se vea entero: hook en el primer segundo y nada de relleno"], ["share_rate", "que se pueda mandar: una frase o situación que la gente quiera reenviar"],
                         ["save_rate", "que se pueda guardar: pasos, una lista, un dato copiable"], ["cpl", "que invite a comentar: una opinión que la gente quiera discutir"], ["revista", "que se vuelva a ver: corto, con loop"]];
        const r = señales.map(([k, t]) => [med(outsX.map(x => x.M[k])), med(restoX.map(x => x.M[k])), t, k]).filter(([a, b]) => a && b).map(([a, b, t]) => [a / b, t]).sort((a, b) => b[0] - a[0]);
        if (r.length && r[0][0] > 1.2) plan.push({ titulo: "El molde de tus outliers", texto: `Lo que más los separa del resto (×${f(r[0][0])}): ${r[0][1]}.` + (r[1] && r[1][0] > 1.2 ? ` Después: ${r[1][1]} (×${f(r[1][0])}).` : "") });
      }
      // repetir los que mejor anduvieron
      const top = conX.filter(([x, o]) => o.nivel === "outlier" && !x.m.trial).sort((a, b) => b[1].xmed - a[1].xmed).slice(0, 3);
      if (top.length) plan.push({ titulo: "Hacé la parte 2 de estos", texto: "No busques tema nuevo: mismo tema, otro ángulo. " + top.map(([x, o]) => `"${cap(x.m)}" (×${f(o.xmed)})`).join(" · "), ids: top.map(([x]) => x.m.id) });
      const trialWin = conX.filter(([x, o]) => x.m.trial && o.nivel === "outlier").sort((a, b) => b[1].xmed - a[1].xmed).slice(0, 4);
      if (trialWin.length) plan.push({ titulo: "Pasá estos trial a la grilla", texto: "Le ganaron a tus otros trial ×1,5 o más: la gente que no te sigue respondió. " + trialWin.map(([x, o]) => `"${cap(x.m)}" (×${f(o.xmed)})`).join(" · "), ids: trialWin.map(([x]) => x.m.id) });
    }
    const nG = reels.filter(x => x.gate).length;
    if (nG === 0 && reels.length >= 10) plan.push({ titulo: "Pedí un comentario", texto: "Ninguno de tus últimos reels pide comentar una palabra. En el próximo que tenga buena retención cerrá con \"Comentá PALABRA\" y prometé algo concreto." });
    // ---------- diagnóstico (17/11): tendencia, volumen, pruebas repetidas o trabadas, captions de pregunta ----------
    const vistas = x => (x.m.ins || {}).views || 0;
    const maduros = reels.filter(x => !x.nuevo);
    // 1) tendencia de la mediana de los normales, en bloques de 2 semanas hacia atrás (con 60 reels no alcanzan los meses)
    const bloques = [];
    for (let k = 0; k < 6; k++) {
      const hasta = ahora - k * 14 * 24 * H, desde = hasta - 14 * 24 * H;
      const v = maduros.filter(x => !x.m.trial && ts(x.m) > desde && ts(x.m) <= hasta).map(vistas);
      if (v.length < 3) break;
      bloques.unshift([new Date(desde - TZ + 24 * H).toISOString().slice(5, 10).split("-").reverse().join("/"), med(v)]);
    }
    if (bloques.length >= 3) {
      const baja = bloques.every((s, i) => !i || s[1] <= bloques[i - 1][1] * 1.05);
      const ini = bloques[0][1], fin = bloques[bloques.length - 1][1];
      lectura.push(`Mediana de vistas de tus reels normales cada 2 semanas: ${bloques.map(([d, v]) => `desde ${d}: ${miles(v)}`).join(" → ")}.` +
                   (fin < 0.75 * ini ? " Viene bajando." : fin > 1.25 * ini ? " Viene subiendo." : ""));
      if (baja && fin < 0.7 * ini)
        evitar.push({ titulo: "Las vistas vienen cayendo", texto: `Pasaste de ${miles(ini)} a ${miles(fin)} de mediana en los reels normales. Lo que estás subiendo ahora se parece menos a tus outliers: volvé a su molde.` });
    }
    // 2) volumen de los últimos 14 días contra resultado
    const hace14 = new Date(ahora - TZ - 14 * 24 * H).toISOString().slice(0, 10);
    const ult = reels.filter(x => (diaAR(x.m) || "") > hace14), ultT = ult.filter(x => x.m.trial), ultN = ult.filter(x => !x.m.trial);
    if (ult.length >= 8) {
      const mt = med(ultT.filter(x => !x.nuevo).map(vistas)), mejorT = Math.max(0, ...ultT.map(vistas));
      lectura.push(`Últimos 14 días: ${ult.length} reels (${ultN.length} normales y ${ultT.length} de prueba).` + (mt != null ? ` Las pruebas tienen ${miles(mt)} vistas de mediana y la mejor llegó a ${miles(mejorT)}.` : ""));
      if (ultT.length >= 15 && meds.true.views && mejorT < 3 * meds.true.views)
        evitar.push({ titulo: "Muchas pruebas y ninguna se despega", texto: `${ultT.length} pruebas en 14 días y ninguna pasó ×3 tu mediana de prueba. Más volumen no está trayendo más alcance: bajá a 1 o 2 por día y usalas para ideas nuevas.` });
    }
    // 3) el mismo video probado varias veces
    const norm = c => (c || "").split("\n")[0].toLowerCase().replace(/[^\wáéíóúñ ]/g, "").trim().slice(0, 40);
    const rep = {};
    for (const x of maduros) if (x.m.trial && norm(x.m.caption)) (rep[norm(x.m.caption)] ||= []).push(x);
    const repes = Object.values(rep).filter(v => v.length >= 3);
    if (repes.length) {
      const flojos = repes.filter(v => meds.true.views && Math.max(...v.map(vistas)) < 1.5 * meds.true.views);
      const ej = repes.slice(0, 3).map(v => `"${cap(v[0].m)}" ${v.length} veces (${v.map(vistas).map(miles).join(", ")})`).join(" · ");
      evitar.push({ titulo: "No resubas la misma prueba", texto: `${repes.length} ${repes.length === 1 ? "video se probó" : "videos se probaron"} 3 veces o más: ${ej}.` +
        (flojos.length ? " Si la primera prueba no anduvo, las siguientes dan lo mismo. Una prueba por video: si no pasa tu mediana, se descarta." : " Repetir sumó poco: mejor una idea nueva.") });
    }
    // 4) pruebas que Instagram no distribuyó (más de 24 h y casi sin vistas)
    const trabados = reels.filter(x => { const t = ts(x.m); return x.m.trial && !isNaN(t) && ahora - t > 24 * H && vistas(x) <= 5; });
    if (trabados.length) resumen.push({ titulo: `${trabados.length} ${trabados.length === 1 ? "prueba no se distribuyó" : "pruebas no se distribuyeron"}`,
      texto: `Tienen más de 24 h y 5 vistas o menos: ${trabados.slice(0, 5).map(x => `"${cap(x.m)}"`).join(", ")}. No es rendimiento bajo: abrilas en la app y fijate si dicen "no apto para recomendaciones" (música, marca de agua o texto).` });
    // 5) caption de pregunta tipo "¿…? Te leo / Te escucho"
    const PREG = /te (leo|escucho)|contame|¿[^?]{3,}\?\s*$/i;
    const conP = conX.filter(([x]) => PREG.test((x.m.caption || "").split("\n")[0])), sinP = conX.filter(([x]) => !PREG.test((x.m.caption || "").split("\n")[0]));
    if (conP.length >= 5 && sinP.length >= 5) {
      const a = med(conP.map(([, o]) => o.xmed)), b = med(sinP.map(([, o]) => o.xmed)), com = conP.reduce((s, [x]) => s + ((x.m.ins || {}).comments || 0), 0);
      if (a < 0.85 * b) evitar.push({ titulo: "Los captions de pregunta no traen comentarios", texto: `${conP.length} reels con "¿…? Te leo/Te escucho" rinden ×${f(a)} de mediana contra ×${f(b)} del resto, y sumaron ${com} ${com === 1 ? "comentario" : "comentarios"} en total. Pedí guardar o mandar, que es lo que la gente sí hace.` });
    }
    // 6) seguidores por semana (últimos 28 días)
    const segs = (r.seguidores || []).map(s => s.n || 0);
    if (segs.length >= 21) {
      const sem = []; for (let i = segs.length - 28 < 0 ? 0 : segs.length - 28; i + 7 <= segs.length; i += 7) sem.push(segs.slice(i, i + 7).reduce((a, b) => a + b, 0));
      if (sem.length >= 3) lectura.push(`Seguidores nuevos por semana (últimas ${sem.length}): ${sem.join(" → ")}.` + (sem[sem.length - 1] < 0.6 * sem[0] ? " El ritmo viene bajando." : ""));
    }

    if (reels.length < 10) resumen.push({ titulo: "Muestra chica", texto: `Hay ${reels.length} reels con datos: las medianas todavía se mueven mucho. Los umbrales son orientativos hasta tener unos 10.` });
    return { objetivo, resumen, metricas_cuenta: mc, reels: outReels, lectura, plan, evitar, medianas: { normal: meds.false, trial: meds.true } };
  }

  global.analizar = analizar;
})(typeof window !== "undefined" ? window : globalThis);
