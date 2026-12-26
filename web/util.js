export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const fmt = (n, d = 1) =>
  n == null || Number.isNaN(n) ? '–' : Number(n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Watt in kW mit zwei Nachkommastellen, immer positiv. */
export const kw = (w) => (w == null ? '–' : fmt(Math.abs(w) / 1000, 2));

/**
 * Überträgt neues HTML in das bestehende DOM, ohne alles auszutauschen.
 * Dadurch laufen Animationen weiter und nichts flackert bei jedem Update.
 */
export function render(target, html) {
  const next = document.createElement(target.tagName);
  next.innerHTML = html;
  patch(target, next);
}

function syncAttrs(el, ref) {
  for (const { name, value } of [...ref.attributes]) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }
  for (const { name } of [...el.attributes]) {
    if (!ref.hasAttribute(name)) el.removeAttribute(name);
  }
}

function patch(parent, ref) {
  const want = ref.childNodes;
  for (let i = 0; i < want.length; i++) {
    const n = want[i];
    const o = parent.childNodes[i];
    if (!o) { parent.appendChild(n.cloneNode(true)); continue; }
    if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { parent.replaceChild(n.cloneNode(true), o); continue; }
    if (n.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; continue; }
    if (n.nodeType === 1) {
      // data-keep: Inhalt gehört einem Skript (z. B. Karte) und bleibt beim Zeichnen unangetastet.
      // Wechselt ein Platz zwischen Skript-Inhalt und normalem Inhalt, wird der Knoten ersetzt statt umgebaut:
      // sonst würde z. B. das Element der Karte zur Raumleiste umgebaut und beim nächsten Öffnen wieder eingehängt.
      const ok = o.hasAttribute('data-keep'), nk = n.hasAttribute('data-keep');
      if (ok !== nk) { parent.replaceChild(n.cloneNode(true), o); continue; }
      syncAttrs(o, n);
      if (!ok) patch(o, n);
    }
  }
  while (parent.childNodes.length > want.length) parent.removeChild(parent.lastChild);
}

/** Preisstufen für die Balken: unteres Drittel günstig (grün), mittleres mittel (gelb), oberes teuer (rot). */
export const TIER = { lo: 'var(--p-lo)', mid: 'var(--p-mid)', hi: 'var(--p-hi)' };
export function priceTier(values) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < 6 || v[v.length - 1] - v[0] < 1) return () => 'mid'; // kaum Unterschied: alles „mittel“
  const lo = v[Math.floor(v.length / 3)], hi = v[Math.floor((v.length * 2) / 3)];
  return (p) => (p <= lo ? 'lo' : p >= hi ? 'hi' : 'mid');
}
/** Kleine Legende der drei Stufen. */
export const tierLegend = () => ['lo', 'mid', 'hi'].map((k, i) => `<span style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--soft)"><span style="width:9px;height:9px;border-radius:3px;background:${TIER[k]}"></span>${['günstig', 'mittel', 'teuer'][i]}</span>`).join('');

/** Macht ein Element zum Auslöser des Statistik-Popups (web/sensor.js) für die genannten Sensoren. */
export const snAttr = (ids, title = '') => (ids && ids.length
  ? ` data-act="sn:${esc(ids.join(','))}" data-title="${esc(title)}" role="button" tabindex="0" aria-label="Verlauf ${esc(title)}"`
  : '');
