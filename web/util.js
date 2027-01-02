export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Ein Zahlenformat je Nachkommastellen, einmal angelegt: toLocaleString mit Optionen baut das Format bei jedem Aufruf
// neu, und das ist bei hunderten Zahlen pro Zeichnen (Preisbalken, Tabellen) spürbar langsam.
const NF = [];
export const fmt = (n, d = 1) => {
  if (n == null || Number.isNaN(n)) return '–';
  const f = NF[d] || (NF[d] = new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }));
  return f.format(Number(n));
};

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
  // Ohne Kopie der Attributlisten: läuft für jedes Element bei jedem Zeichnen
  const want = ref.attributes;
  for (let i = 0; i < want.length; i++) {
    const a = want[i];
    if (el.getAttribute(a.name) !== a.value) el.setAttribute(a.name, a.value);
  }
  const have = el.attributes;
  if (have.length === want.length) return;   // gleich viele und alle gewünschten vorhanden: keine überzähligen
  for (let i = have.length - 1; i >= 0; i--) {
    if (!ref.hasAttribute(have[i].name)) el.removeAttribute(have[i].name);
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
      // Auch ein anderer Inhalt (z. B. die nächste Kamera rückt auf diesen Platz) braucht einen neuen Knoten
      if (ok !== nk || (ok && o.getAttribute('data-keep') !== n.getAttribute('data-keep'))) { parent.replaceChild(n.cloneNode(true), o); continue; }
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

const BACK = `<a class="nav3d" href="#/start" aria-label="Zurück zur Startseite" style="height:36px;padding:0 12px 0 8px;border-radius:12px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Start</a>`;
/** Seitenkopf: Titel, Angaben dahinter (info) und Knöpfe am rechten Rand (end).
 *  Am Tablet ohne Hauptmenü steht er in der Kopfleiste (topSlimHtml in app.js) und hier bleibt nichts stehen. Mit Hauptmenü ist dort
 *  kein Platz, dann bleibt es eine eigene Zeile. Nur am Smartphone gehört „Start“ dazu, sonst hat ihn die Leiste. */
export function pageHead(ui, phone, title, info = '', end = '') {
  if (!phone && ui?.headUp) { ui.head = { title, info, end }; return ''; }
  return `<div class="st-lhead" style="display:flex;align-items:center;gap:12px;flex:none;min-height:36px">${phone ? BACK : ''}<b style="font-size:20px">${title}</b>${info}${end ? `<span class="st-lend">${end}</span>` : ''}</div>`;
}
