// Raster-Layout: jede Seite ist eine Liste von Karten {id, x, y, w, h} (Spalte, Zeile, Breite, Höhe in Rasterzellen, ab 1).
// Es gibt zwei Profile. "tablet" ist die feste Bühne 1280 x 800 ohne Scrollen, "phone" ist einspaltig
// breit (4 Spalten), die Seite scrollt senkrecht.

export const TABLET = { cols: 12, rows: 8, gap: 14, pad: 14, w: 1280, h: 800 - 52 };
export const PHONE = { cols: 4, gap: 10, pad: 12 };

/** Smartphone nur, wenn es wirklich eins ist: schmaler Touch-Bildschirm. Test oder Wunsch: localStorage bed.layout = phone | tablet. */
export function isPhone() {
  let forced = null;
  try { forced = localStorage.getItem('bed.layout'); } catch { /* egal */ }
  if (forced === 'phone') return true;
  if (forced === 'tablet') return false;
  return window.matchMedia('(max-width: 600px) and (pointer: coarse)').matches;
}

/** Größe einer Rasterzelle in px (Breite) und Höhe der Zeilen. */
function metrics(profile) {
  if (profile === 'phone') {
    const col = (window.innerWidth - 2 * PHONE.pad - (PHONE.cols - 1) * PHONE.gap) / PHONE.cols;
    return { col, row: col, gap: PHONE.gap, pad: PHONE.pad, cols: PHONE.cols };
  }
  const g = TABLET;
  return {
    col: (g.w - 2 * g.pad - (g.cols - 1) * g.gap) / g.cols,
    row: (g.h - 2 * g.pad - (g.rows - 1) * g.gap) / g.rows,
    gap: g.gap, pad: g.pad, cols: g.cols,
  };
}

/** Karten in ein Raster setzen. render(id, ctx) liefert den Inhalt, ctx = {w, h, phone} in px. */
export function gridHtml(profile, cards, render) {
  const m = metrics(profile);
  const phone = profile === 'phone';
  const cells = cards.map((c) => {
    const w = c.w * m.col + (c.w - 1) * m.gap;
    const h = c.h * m.row + (c.h - 1) * m.gap;
    const inner = render(c.id, { w: Math.round(w), h: Math.round(h), phone });
    if (!inner) return '';
    return `<div data-card="${c.id}" style="grid-column:${c.x} / span ${c.w};grid-row:${c.y} / span ${c.h};min-width:0;min-height:0;display:flex;flex-direction:column">${inner}</div>`;
  }).join('');
  const cols = `grid-template-columns:repeat(${m.cols},minmax(0,1fr))`;
  const rows = phone
    ? `grid-auto-rows:minmax(${m.row.toFixed(1)}px,auto)`
    : `grid-template-rows:repeat(${TABLET.rows},minmax(0,1fr))`;
  return `<main style="flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:grid;${cols};${rows};gap:${m.gap}px;padding:${m.pad}px;box-sizing:border-box">${cells}</main>`;
}

/** Standardlayouts je Seite und Profil. */
export const DEFAULT_LAYOUT = {
  tablet: {
    uebersicht: [
      { id: 'kpi-netz', x: 1, y: 1, w: 3, h: 1 },
      { id: 'kpi-haus', x: 4, y: 1, w: 3, h: 1 },
      { id: 'kpi-pv', x: 7, y: 1, w: 3, h: 1 },
      { id: 'kpi-kosten', x: 10, y: 1, w: 3, h: 1 },
      { id: 'fluss', x: 1, y: 2, w: 6, h: 7 },
      { id: 'preis', x: 7, y: 2, w: 6, h: 7 },
    ],
    auto: [
      { id: 'fahrzeug', x: 1, y: 1, w: 5, h: 4 },
      { id: 'laden', x: 6, y: 1, w: 7, h: 4 },
      { id: 'vorschau', x: 1, y: 5, w: 12, h: 4 },
    ],
  },
  phone: {
    uebersicht: [
      { id: 'kpi-pv', x: 1, y: 1, w: 2, h: 1 },
      { id: 'kpi-kosten', x: 3, y: 1, w: 2, h: 1 },
      { id: 'kpi-netz', x: 1, y: 2, w: 2, h: 1 },
      { id: 'kpi-haus', x: 3, y: 2, w: 2, h: 1 },
      { id: 'fluss', x: 1, y: 3, w: 4, h: 5 },
      { id: 'preis', x: 1, y: 8, w: 4, h: 4 },
    ],
    auto: [
      { id: 'fahrzeug', x: 1, y: 1, w: 4, h: 4 },
      { id: 'laden', x: 1, y: 5, w: 4, h: 6 },
      { id: 'vorschau', x: 1, y: 11, w: 4, h: 4 },
    ],
  },
};
