// Darstellung aller Strompreisdiagramme (display.price in settings.yaml): Farben, Beschriftung, Markierungen.
// Ein Modul für alle Diagramme, damit Energie, Startseite, Auto, Warmwasser, Planen und Ruhemodus gleich aussehen.
import { fmt, TIER, priceTier } from './util.js';

export const PRICE_DEF = {
  colors: 'stufen',      // stufen (Drittel des Tages) | verlauf (stufenlos) | schwellen (feste ct-Grenzen) | einfarbig
  c_lo: '', c_mid: '', c_hi: '',   // leer = Farbe des Themes
  c_one: '#3A8FFF',      // Farbe bei „einfarbig“
  c_now: '',             // aktueller Abschnitt, leer = Akzentfarbe
  thr_lo: 20, thr_hi: 35,
  now_label: true,       // aktueller Preis über dem aktuellen Balken
  now_line: true,        // senkrechte Linie bei der aktuellen Uhrzeit
  labels: 'keine',       // keine | auto: Preise über den Balken, so dicht, wie Platz ist
  axis: true,            // Preisachse links
  avg: false,            // Linie beim Tagesdurchschnitt
  best: true, best_h: 4, // günstigstes Fenster hervorheben, Länge in Stunden
  peak: true,            // teuersten Abschnitt hervorheben
  past: true,            // Vergangenes blass
  tomorrow: true,        // morgen anzeigen, sobald die Preise da sind
  legend: true,          // Zeile mit Bestpreis, Spitze und Farblegende
  pv: true, house: true, // PV-Prognose und Verbrauch im großen Diagramm
  ruhe_hours: 12,        // Ruhemodus: so viele Stunden ab jetzt
  ruhe_labels: 'beides', // Ruhemodus: balken | achse | beides | keine
};

export let PO = { ...PRICE_DEF };
export function setPriceOpts(o) { PO = { ...PRICE_DEF, ...(o && typeof o === 'object' ? o : {}) }; }

const cols = (o) => ({ lo: o.c_lo || TIER.lo, mid: o.c_mid || TIER.mid, hi: o.c_hi || TIER.hi });

/** Liefert p -> Farbe für die Balken, je nach gewählter Farbgebung. */
export function priceColorer(values, o = PO) {
  const c = cols(o);
  if (o.colors === 'einfarbig') return () => o.c_one || 'var(--accent)';
  if (o.colors === 'schwellen') return (p) => (p <= o.thr_lo ? c.lo : p >= o.thr_hi ? c.hi : c.mid);
  if (o.colors === 'verlauf') {
    const v = values.filter(Number.isFinite);
    const lo = Math.min(...v), hi = Math.max(...v);
    return (p) => {
      const f = hi > lo ? Math.max(0, Math.min(1, (p - lo) / (hi - lo))) : 0.5;
      // color-mix statt Umrechnung in JS, damit auch Theme-Variablen als Farbe gehen
      return f <= 0.5 ? `color-mix(in srgb, ${c.mid} ${Math.round(f * 200)}%, ${c.lo})` : `color-mix(in srgb, ${c.hi} ${Math.round((f - 0.5) * 200)}%, ${c.mid})`;
    };
  }
  const tier = priceTier(values);
  return (p) => c[tier(p)];
}

export const nowColor = (o = PO) => o.c_now || 'var(--accent)';

/** Kleine Legende passend zur Farbgebung. */
export function priceLegend(o = PO) {
  const c = cols(o);
  const dot = (col, t) => `<span style="display:flex;align-items:center;gap:4px;font-size:11px;color:var(--soft)"><span style="width:9px;height:9px;border-radius:3px;background:${col}"></span>${t}</span>`;
  if (o.colors === 'einfarbig') return dot(nowColor(o), 'jetzt');
  if (o.colors === 'schwellen') return dot(c.lo, `bis ${fmt(o.thr_lo, 0)} ct`) + dot(c.mid, 'dazwischen') + dot(c.hi, `ab ${fmt(o.thr_hi, 0)} ct`);
  if (o.colors === 'verlauf') return `<span style="display:flex;align-items:center;gap:6px;font-size:11px;color:var(--soft)">günstig<span style="width:46px;height:9px;border-radius:3px;background:linear-gradient(90deg,${c.lo},${c.mid},${c.hi})"></span>teuer</span>`;
  return dot(c.lo, 'günstig') + dot(c.mid, 'mittel') + dot(c.hi, 'teuer');
}

/** Preise über den Balken: Gruppen ganzer Stunden (oder Teile davon), so dass je Beschriftung mindestens minPx Platz ist.
 *  values: Preise je Balken, top(i): Oberkante des Balkens in Prozent von oben, widthPx: Breite der Balkenfläche. */
export function labelLayer(values, top, widthPx, perH = 1, minPx = 30, skip = -1) {
  const n = values.length;
  if (!n || !widthPx) return '';
  const bw = widthPx / n;
  const steps = [1, perH / 2, perH, 2 * perH, 3 * perH, 4 * perH, 6 * perH, 12 * perH].filter((s) => s >= 1 && Number.isInteger(s));
  const step = steps.find((s) => s * bw >= minPx) || steps[steps.length - 1];
  let out = '';
  for (let a = 0; a < n; a += step) {
    const g = values.slice(a, a + step).filter(Number.isFinite);
    if (!g.length || (skip >= a && skip < a + step)) continue;
    const mean = g.reduce((x, y) => x + y, 0) / g.length;
    let t = 100;
    for (let i = a; i < Math.min(n, a + step); i++) t = Math.min(t, top(i));
    const x = ((a + Math.min(step, n - a) / 2) / n) * 100;
    out += `<span class="pr-lab" style="left:${x.toFixed(2)}%;top:${t.toFixed(2)}%">${fmt(mean, mean >= 10 || step > 1 ? 0 : 1)}</span>`;
  }
  return out;
}

/** Schild mit dem aktuellen Preis über dem aktuellen Balken. x in Prozent der Breite, t: Oberkante in Prozent von oben. */
export function nowBadge(p, x, t, o = PO) {
  if (!o.now_label || !Number.isFinite(p)) return '';
  const side = x > 88 ? 'translateX(-100%)' : x < 8 ? 'none' : 'translateX(-50%)';
  return `<span class="pr-now" style="left:${x.toFixed(2)}%;top:${t.toFixed(2)}%;transform:${side} translateY(-100%);--pr-now:${nowColor(o)}">jetzt ${fmt(p, 1)} ct</span>`;
}

/** Waagerechte Linie beim Durchschnitt. y in Prozent von oben. */
export function avgLine(avg, y, o = PO) {
  if (!o.avg || !Number.isFinite(avg)) return '';
  return `<div style="position:absolute;left:0;right:0;top:${y.toFixed(2)}%;border-top:1px dashed var(--soft);opacity:.7;pointer-events:none"><span style="position:absolute;left:2px;top:-13px;font-size:10px;color:var(--soft);white-space:nowrap">Ø ${fmt(avg, 1)} ct</span></div>`;
}

/** Alles, was über den Balken liegt: Preise, aktueller Preis, Durchschnitt. Für Diagramme mit einem Balken je Abschnitt. */
export function priceOverlay(values, top, nowI, widthPx, avgY, perH = 0, o = PO) {
  const n = values.length;
  // Abschnitte je Stunde schätzen, wenn nicht bekannt: Viertelstunden bei mehr als 48 Werten
  const ph = perH || (n > 48 ? 4 : 1);
  const labs = o.labels === 'auto' ? labelLayer(values, top, widthPx, ph, 30, o.now_label ? nowI : -1) : '';
  const badge = nowI >= 0 ? nowBadge(values[nowI], ((nowI + 0.5) / n) * 100, top(nowI), o) : '';
  const v = values.filter(Number.isFinite);
  const avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
  return `<div style="position:absolute;inset:0;pointer-events:none">${labs}${badge}${avgLine(avg, avgY, o)}</div>`;
}
