// Funciones comunes de la interfaz.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = n => n == null ? "–" : Number(n).toLocaleString("es-AR");
const kfmt = n => n == null ? "–" : n >= 1e6 ? (n / 1e6).toFixed(1).replace(".", ",") + "M" : n >= 1e4 ? (n / 1e3).toFixed(1).replace(".", ",") + "K" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(".", ",") + "K" : String(n);
const pct = (n, d = 1) => n == null || !isFinite(n) ? "–" : (n * 100).toFixed(d).replace(".", ",") + "%";
const fx = (n, d = 1) => n == null || !isFinite(n) ? "–" : n.toFixed(d).replace(".", ",");
function abrir(html, wide = false) { $("dlg").classList.toggle("wide", wide); $("dlg-body").className = wide ? "" : "dlg"; $("dlg-body").innerHTML = html; if (!$("dlg").open) $("dlg").showModal(); }
function fmtFecha(iso, corto) {
  const d = new Date(iso); if (isNaN(d)) return esc(iso);
  const ar = new Date(d.getTime() - d.getTimezoneOffset() * 60e3), dias = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"], p2 = n => String(n).padStart(2, "0");
  return corto ? `${p2(ar.getUTCDate())}/${p2(ar.getUTCMonth() + 1)}/${String(ar.getUTCFullYear()).slice(2)}` : `${dias[ar.getUTCDay()]} ${p2(ar.getUTCDate())}/${p2(ar.getUTCMonth() + 1)} · ${p2(ar.getUTCHours())}:${p2(ar.getUTCMinutes())}`;
}
