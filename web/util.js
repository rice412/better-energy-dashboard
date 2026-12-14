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
      // data-keep: Inhalt gehört einem Skript (z. B. Karte) und bleibt beim Zeichnen unangetastet
      const keep = o.hasAttribute('data-keep') && n.hasAttribute('data-keep');
      syncAttrs(o, n);
      if (!keep) patch(o, n);
    }
  }
  while (parent.childNodes.length > want.length) parent.removeChild(parent.lastChild);
}
