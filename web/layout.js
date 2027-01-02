// Raster-Layout: jede Seite ist eine Liste von Karten {id, x, y, w, h} (Spalte, Zeile, Breite, Höhe in Rasterzellen, ab 1).
// Es gibt zwei Profile. "tablet" ist die feste Bühne 1280 x 800 ohne Scrollen, "phone" ist einspaltig
// breit (4 Spalten), die Seite scrollt senkrecht.

// Einheitliches Raster für alle Ansichten und Editoren: jede grobe Zelle (12 Spalten, 8 oder 12 Zeilen, Handy 4 Spalten)
// ist in SUB x SUB feine Zellen geteilt. Gespeichert wird immer im feinen Raster.
export const SUB = 4;
export const TABLET = { cols: 12, rows: 8, gap: 14, pad: 14, w: 1280, h: 800 - 52 };
export const PHONE = { cols: 4, gap: 10, pad: 12 };
export const FINE_COLS = { tablet: TABLET.cols * SUB, phone: PHONE.cols * SUB };

/** Smartphone nur, wenn es wirklich eins ist: schmaler Touch-Bildschirm. Test oder Wunsch: localStorage bed.layout = phone | tablet. */
export function isPhone() {
  let forced = null;
  try { forced = localStorage.getItem('bed.layout'); } catch { /* egal */ }
  if (forced === 'phone') return true;
  if (forced === 'tablet') return false;
  return window.matchMedia('(max-width: 600px) and (pointer: coarse)').matches;
}

const TABBAR = 64; // Reiterleiste (50 px) plus Abstand auf den Seiten mit Unterreitern

/** Zeilenzahl je Seite (Tablet). Seiten mit Unterreitern nutzen ein feineres Raster. */
/** Grobe Zeilenzahl je Seite (Tablet). */
export const pageRows = (page) => (String(page).startsWith('wp-') ? 12 : TABLET.rows);
/** Feine Zeilenzahl je Seite (Tablet). */
export const pageRowsFine = (page) => pageRows(page) * SUB;

/** Größe einer Rasterzelle in px. inner = Raster innerhalb einer Seite mit Reiterleiste (ohne eigenen Rand). */
function metrics(profile, rows, inner) {
  if (profile === 'phone') {
    const col = (window.innerWidth - 2 * PHONE.pad - (PHONE.cols - 1) * PHONE.gap) / PHONE.cols;
    return { col, row: col, gap: PHONE.gap, pad: inner ? 0 : PHONE.pad, cols: PHONE.cols };
  }
  const g = TABLET;
  const availH = g.h - 2 * g.pad - (inner ? TABBAR : 0);
  return {
    col: (g.w - 2 * g.pad - (g.cols - 1) * g.gap) / g.cols,
    row: (availH - (rows - 1) * g.gap) / rows,
    gap: g.gap, pad: inner ? 0 : g.pad, cols: g.cols,
  };
}

/** Karten in ein Raster setzen. render(id, ctx) liefert den Inhalt, ctx = {w, h, phone} in px.
 *  opts.rows: grobe Zeilen auf dem Tablet, opts.inner: Raster unter einer Reiterleiste, ohne eigenen Rand.
 *  Das Raster ist fein (SUB je grober Zelle) und hat keinen Abstand; der Abstand zwischen den Karten steckt als halber Rand in jeder Karte. */
export function gridHtml(profile, cards, render, opts = {}) {
  const rowsN = opts.rows || TABLET.rows;
  const m = metrics(profile, rowsN, !!opts.inner);
  const phone = profile === 'phone';
  const px = (m.col + m.gap) / SUB;   // Breite einer feinen Zelle
  const py = (m.row + m.gap) / SUB;   // Höhe einer feinen Zelle
  const half = m.gap / 2;
  // Seite des Rasters (von layoutFor angeheftet), damit sie sich direkt hier bearbeiten lässt
  const page = opts.page || cards.page || '';
  const editing = !!(page && edit && edit.page === page && edit.profile === profile && chrome);
  const cells = cards.map((c) => {
    const w = c.w * px - m.gap;
    const h = c.h * py - m.gap;
    const cctx = { w: Math.round(w), h: Math.round(h), phone, editing };
    // Eigene Karten (c-xxxxxx) zeichnet web/eigene.js, auf jeder Seite
    let inner = /^c-/.test(c.id) && customRender ? customRender(c.id, cctx) : render(c.id, cctx);
    // Leere Karten (z. B. Karte ohne Ort) beim Bearbeiten trotzdem zeigen, sonst ließen sie sich nicht anfassen
    if (!inner && editing) inner = '<section class="card" style="flex:1"></section>';
    if (!inner) return '';
    return `<div data-card="${c.id}" style="grid-column:${c.x} / span ${c.w};grid-row:${c.y} / span ${c.h};min-width:0;${phone ? '' : 'min-height:0;'}display:flex;flex-direction:column;padding:${half}px;box-sizing:border-box${editing ? ';position:relative' : ''}">${inner}${editing ? chrome(c, half) : ''}</div>`;
  }).join('');
  const cols = `grid-template-columns:repeat(${m.cols * SUB},minmax(0,1fr))`;
  // Smartphone beim Bearbeiten: feste Zeilen mit Platz unter der letzten Karte, damit man nach unten ziehen kann
  const phoneRows = editing ? Math.max(10 * SUB, Math.max(0, ...cards.map((c) => c.y + c.h - 1)) + 3 * SUB) : 0;
  const rows = phone
    ? (editing ? `grid-template-rows:repeat(${phoneRows},${py.toFixed(2)}px)` : `grid-auto-rows:minmax(${py.toFixed(2)}px,auto)`)
    : `grid-template-rows:repeat(${rowsN * SUB},minmax(0,1fr))`;
  const tag = opts.inner ? 'div' : 'main';
  // Der halbe Abstand liegt in den Karten; der Rand wird um genau diesen Betrag verkleinert (bei Reiterleiste negativ ausgeglichen)
  const pad = opts.inner ? `margin:${-half}px;` : `padding:${m.pad - half}px;box-sizing:border-box;`;
  const attrs = page ? ` data-egrid="${page}" data-ecols="${m.cols * SUB}" data-erows="${phone ? phoneRows : rowsN * SUB}" data-epy="${py.toFixed(3)}"` : '';
  // Feines Raster als Hintergrund beim Bearbeiten: dünne Linien je feiner Zelle, kräftigere je grober Zelle
  const bg = editing ? `background-image:linear-gradient(to right,var(--line) 1px,transparent 1px),linear-gradient(to bottom,var(--line) 1px,transparent 1px),linear-gradient(to right,var(--em-fine) 1px,transparent 1px),linear-gradient(to bottom,var(--em-fine) 1px,transparent 1px);background-size:${(px * SUB).toFixed(3)}px ${(py * SUB).toFixed(3)}px,${(px * SUB).toFixed(3)}px ${(py * SUB).toFixed(3)}px,${px.toFixed(3)}px ${py.toFixed(3)}px,${px.toFixed(3)}px ${py.toFixed(3)}px;background-origin:content-box;background-clip:content-box;` : '';
  return `<${tag}${attrs}${editing ? ' class="em-grid"' : ''} style="flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:grid;${cols};${rows};gap:0;${pad}${bg}">${cells}</${tag}>`;
}

// --- Bearbeiten direkt auf der Seite (web/editmode.js) --------------------------------------
// edit = {profile, page, draft}: solange gesetzt, liefert layoutFor für diese Seite den Entwurf.
// chrome(card, half) liefert die Bedienelemente, die über jede Karte gelegt werden.
let edit = null, chrome = null, customRender = null;
export function setCustomRender(fn) { customRender = fn; }
export function setEditDraft(e) { edit = e || null; }
export function setCardChrome(fn) { chrome = fn; }
/** Seite an die Kartenliste heften, ohne sie zu verändern oder beim Speichern mitzuschicken. */
const tag = (list, page) => {
  if (Array.isArray(list)) Object.defineProperty(list, 'page', { value: page, configurable: true, writable: true, enumerable: false });
  return list;
};

/** Standardlayouts je Seite und Profil. */
const COARSE_LAYOUT = {
  tablet: {
    start: [
      { id: 'raeume', x: 1, y: 1, w: 12, h: 1 },
      { id: 'personen', x: 1, y: 2, w: 4, h: 1 },
      { id: 'uhr', x: 5, y: 2, w: 3, h: 1 },
      { id: 'status', x: 1, y: 3, w: 7, h: 1 },
      { id: 'vertretung', x: 1, y: 4, w: 7, h: 3 },
      { id: 'fluss', x: 8, y: 2, w: 5, h: 3 },
      { id: 'preis', x: 8, y: 5, w: 5, h: 2 },
      { id: 'karte', x: 1, y: 7, w: 5, h: 2 },
      { id: 'kalender', x: 6, y: 7, w: 7, h: 2 },
    ],
    uebersicht: [
      { id: 'kpi-netz', x: 1, y: 1, w: 3, h: 1 },
      { id: 'kpi-haus', x: 4, y: 1, w: 3, h: 1 },
      { id: 'kpi-pv', x: 7, y: 1, w: 3, h: 1 },
      { id: 'kpi-kosten', x: 10, y: 1, w: 3, h: 1 },
      { id: 'fluss', x: 1, y: 2, w: 6, h: 7 },
      { id: 'preis', x: 7, y: 2, w: 6, h: 7 },
    ],
    ruhe: [
      { id: 'uhr', x: 1, y: 1, w: 12, h: 3 },
      { id: 'datum', x: 1, y: 4, w: 12, h: 1 },
      { id: 'preis', x: 1, y: 5, w: 4, h: 2 },
      { id: 'haus', x: 5, y: 5, w: 4, h: 2 },
      { id: 'solar', x: 9, y: 5, w: 4, h: 2 },
    ],
    'e-plan': [
      { id: 'fenster', x: 1, y: 1, w: 7, h: 8 },
      { id: 'hinweise', x: 8, y: 1, w: 5, h: 8 },
    ],
    'e-batterie': [
      { id: 'fahrplan', x: 1, y: 1, w: 12, h: 5 },
      { id: 'ersparnis', x: 1, y: 6, w: 7, h: 3 },
      { id: 'verbrauch', x: 8, y: 6, w: 5, h: 3 },
    ],
    'e-laden': [
      { id: 'summe', x: 1, y: 1, w: 12, h: 2 },
      { id: 'liste', x: 1, y: 3, w: 12, h: 6 },
    ],
    'e-einfach': [{ id: 'batterie', x: 1, y: 1, w: 7, h: 8 }, { id: 'schritte', x: 8, y: 1, w: 5, h: 8 }],
    'wp-einfach': [{ id: 'wasser', x: 1, y: 1, w: 4, h: 12 }, { id: 'heizung', x: 5, y: 1, w: 4, h: 12 }, { id: 'leise', x: 9, y: 1, w: 4, h: 12 }],
    'e-steuer': [
      { id: 'arbitrage', x: 1, y: 1, w: 4, h: 8 },
      { id: 'batterie', x: 5, y: 1, w: 4, h: 8 },
      { id: 'lastmanagement', x: 9, y: 1, w: 4, h: 8 },
    ],
    'e-stat': [
      { id: 'jahr', x: 1, y: 1, w: 12, h: 2 },
      { id: 'monate', x: 1, y: 3, w: 7, h: 6 },
      { id: 'prognose', x: 8, y: 3, w: 5, h: 3 },
      { id: 'tabelle', x: 8, y: 6, w: 5, h: 3 },
    ],
    'wp-live': [
      { id: 'status', x: 1, y: 1, w: 4, h: 12 },
      { id: 'verlauf', x: 5, y: 1, w: 8, h: 12 },
    ],
    'wp-stat': [
      { id: 'k0', x: 1, y: 1, w: 2, h: 2 }, { id: 'k1', x: 3, y: 1, w: 2, h: 2 }, { id: 'k2', x: 5, y: 1, w: 2, h: 2 },
      { id: 'k3', x: 7, y: 1, w: 2, h: 2 }, { id: 'k4', x: 9, y: 1, w: 2, h: 2 }, { id: 'k5', x: 11, y: 1, w: 2, h: 2 },
      { id: 'tage', x: 1, y: 3, w: 8, h: 10 },
      { id: 'strom', x: 9, y: 3, w: 4, h: 10 },
    ],
    'wp-ww': [
      { id: 'tank', x: 1, y: 1, w: 5, h: 5 },
      { id: 'einst', x: 6, y: 1, w: 7, h: 5 },
      { id: 'vorschau', x: 1, y: 6, w: 12, h: 7 },
    ],
    'wp-modi': [
      { id: 'modus', x: 1, y: 1, w: 12, h: 3 },
      { id: 'm0', x: 1, y: 4, w: 4, h: 5 },
      { id: 'm1', x: 1, y: 9, w: 4, h: 4 },
      { id: 'm2', x: 5, y: 4, w: 4, h: 5 },
      { id: 'm4', x: 5, y: 9, w: 4, h: 4 },
      { id: 'm3', x: 9, y: 4, w: 4, h: 9 },
    ],
    'wp-ctl': [
      { id: 'g0', x: 1, y: 1, w: 4, h: 12 },
      { id: 'g1', x: 5, y: 1, w: 4, h: 6 },
      { id: 'g2', x: 5, y: 7, w: 4, h: 6 },
      { id: 'g3', x: 9, y: 1, w: 4, h: 12 },
    ],
    'einst-themes': [{ id: 'design', x: 1, y: 1, w: 12, h: 8 }],
    raum: [
      { id: 'klima', x: 1, y: 1, w: 7, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 3, h: 6 }, { id: 'rollos', x: 4, y: 3, w: 4, h: 6 },
      { id: 'kamin', x: 8, y: 1, w: 5, h: 8 },
    ],
    'raum-ohne-kamin': [{ id: 'klima', x: 1, y: 1, w: 12, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 6, h: 6 }, { id: 'rollos', x: 7, y: 3, w: 6, h: 6 }],
    'raum-kamin-geraete': [
      { id: 'klima', x: 1, y: 1, w: 4, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 4, h: 6 }, { id: 'geraete', x: 5, y: 1, w: 4, h: 5 },
      { id: 'rollos', x: 5, y: 6, w: 4, h: 3 }, { id: 'kamin', x: 9, y: 1, w: 4, h: 8 },
    ],
    'raum-geraete': [{ id: 'klima', x: 1, y: 1, w: 12, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 4, h: 6 }, { id: 'rollos', x: 5, y: 3, w: 4, h: 6 }, { id: 'geraete', x: 9, y: 3, w: 4, h: 6 }],
    'raum-tor': [{ id: 'klima', x: 1, y: 1, w: 5, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 5, h: 6 }, { id: 'tor', x: 6, y: 1, w: 7, h: 8 }],
    'raum-tor-geraete': [{ id: 'klima', x: 1, y: 1, w: 5, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 5, h: 3 }, { id: 'geraete', x: 1, y: 6, w: 5, h: 3 }, { id: 'tor', x: 6, y: 1, w: 7, h: 8 }],
    'liste-lichter': [{ id: 'an', x: 1, y: 1, w: 6, h: 8 }, { id: 'aus', x: 7, y: 1, w: 6, h: 8 }],
    'liste-rollos': [{ id: 'gruppen', x: 1, y: 1, w: 12, h: 1 }, { id: 'offen', x: 1, y: 2, w: 4, h: 7 }, { id: 'zu', x: 5, y: 2, w: 4, h: 7 }, { id: 'steuerung', x: 9, y: 2, w: 4, h: 7 }],
    'liste-sicherheit': [{ id: 'unsicher', x: 1, y: 1, w: 6, h: 8 }, { id: 'sicher', x: 7, y: 1, w: 6, h: 8 }],
    'liste-batterien': [{ id: 'schwach', x: 1, y: 1, w: 6, h: 8 }, { id: 'ok', x: 7, y: 1, w: 6, h: 8 }],
    wetter: [{ id: 'jetzt', x: 1, y: 1, w: 3, h: 4 }, { id: 'stunden', x: 4, y: 1, w: 9, h: 4 }, { id: 'tage', x: 1, y: 5, w: 5, h: 4 }, { id: 'druck', x: 6, y: 5, w: 3, h: 4 }, { id: 'quellen', x: 9, y: 5, w: 4, h: 4 }],
    kalender: [{ id: 'monat', x: 1, y: 1, w: 8, h: 8 }, { id: 'tag', x: 9, y: 1, w: 4, h: 8 }],
    alarm: [{ id: 'status', x: 1, y: 1, w: 4, h: 8 }, { id: 'melder', x: 5, y: 1, w: 8, h: 8 }],
    'alarm-st': [{ id: 'reaktion', x: 1, y: 1, w: 6, h: 5 }, { id: 'pin', x: 1, y: 6, w: 6, h: 3 }, { id: 'nacht', x: 7, y: 1, w: 6, h: 4 }, { id: 'scharf', x: 7, y: 5, w: 6, h: 4 }],
    auto: [
      { id: 'fahrzeug', x: 1, y: 1, w: 5, h: 4 },
      { id: 'laden', x: 6, y: 1, w: 7, h: 4 },
      { id: 'vorschau', x: 1, y: 5, w: 12, h: 4 },
    ],
  },
  phone: {
    wetter: [{ id: 'jetzt', x: 1, y: 1, w: 4, h: 2 }, { id: 'stunden', x: 1, y: 3, w: 4, h: 3 }, { id: 'druck', x: 1, y: 6, w: 4, h: 3 }, { id: 'tage', x: 1, y: 9, w: 4, h: 5 }, { id: 'quellen', x: 1, y: 14, w: 4, h: 5 }],
    alarm: [{ id: 'status', x: 1, y: 1, w: 4, h: 4 }, { id: 'melder', x: 1, y: 5, w: 4, h: 5 }],
    'alarm-st': [{ id: 'reaktion', x: 1, y: 1, w: 4, h: 3 }, { id: 'nacht', x: 1, y: 4, w: 4, h: 2 }, { id: 'scharf', x: 1, y: 6, w: 4, h: 3 }, { id: 'pin', x: 1, y: 9, w: 4, h: 2 }],
    start: [
      { id: 'personen', x: 1, y: 1, w: 4, h: 1 },
      { id: 'raeume', x: 1, y: 2, w: 4, h: 3 },
      { id: 'uhr', x: 1, y: 5, w: 4, h: 1 },
      { id: 'status', x: 1, y: 6, w: 4, h: 2 },
      { id: 'vertretung', x: 1, y: 8, w: 4, h: 5 },
      { id: 'kalender', x: 1, y: 13, w: 4, h: 3 },
      { id: 'fluss', x: 1, y: 16, w: 4, h: 4 },
      { id: 'preis', x: 1, y: 20, w: 4, h: 3 },
      { id: 'karte', x: 1, y: 23, w: 4, h: 3 },
    ],
    uebersicht: [
      { id: 'kpi-pv', x: 1, y: 1, w: 2, h: 1 },
      { id: 'kpi-kosten', x: 3, y: 1, w: 2, h: 1 },
      { id: 'kpi-netz', x: 1, y: 2, w: 2, h: 1 },
      { id: 'kpi-haus', x: 3, y: 2, w: 2, h: 1 },
      { id: 'fluss', x: 1, y: 3, w: 4, h: 5 },
      { id: 'preis', x: 1, y: 8, w: 4, h: 4 },
    ],
    ruhe: [
      { id: 'uhr', x: 1, y: 1, w: 4, h: 2 },
      { id: 'datum', x: 1, y: 3, w: 4, h: 1 },
      { id: 'preis', x: 1, y: 4, w: 2, h: 2 },
      { id: 'haus', x: 3, y: 4, w: 2, h: 2 },
      { id: 'solar', x: 1, y: 6, w: 2, h: 2 },
    ],
    'e-plan': [
      { id: 'hinweise', x: 1, y: 1, w: 4, h: 4 },
      { id: 'fenster', x: 1, y: 5, w: 4, h: 6 },
    ],
    'e-batterie': [
      { id: 'fahrplan', x: 1, y: 1, w: 4, h: 7 },
      { id: 'ersparnis', x: 1, y: 8, w: 4, h: 4 },
      { id: 'verbrauch', x: 1, y: 12, w: 4, h: 3 },
    ],
    'e-laden': [
      { id: 'summe', x: 1, y: 1, w: 4, h: 4 },
      { id: 'liste', x: 1, y: 5, w: 4, h: 6 },
    ],
    'e-einfach': [{ id: 'batterie', x: 1, y: 1, w: 4, h: 4 }, { id: 'schritte', x: 1, y: 5, w: 4, h: 3 }],
    'wp-einfach': [{ id: 'wasser', x: 1, y: 1, w: 4, h: 3 }, { id: 'heizung', x: 1, y: 4, w: 4, h: 2 }, { id: 'leise', x: 1, y: 6, w: 4, h: 3 }],
    'e-steuer': [
      { id: 'arbitrage', x: 1, y: 1, w: 4, h: 1 },
      { id: 'batterie', x: 1, y: 2, w: 4, h: 1 },
      { id: 'lastmanagement', x: 1, y: 3, w: 4, h: 1 },
    ],
    'e-stat': [
      { id: 'jahr', x: 1, y: 1, w: 4, h: 4 },
      { id: 'monate', x: 1, y: 5, w: 4, h: 5 },
      { id: 'prognose', x: 1, y: 10, w: 4, h: 4 },
      { id: 'tabelle', x: 1, y: 14, w: 4, h: 6 },
    ],
    'wp-live': [
      { id: 'status', x: 1, y: 1, w: 4, h: 6 },
      { id: 'verlauf', x: 1, y: 7, w: 4, h: 7 },
    ],
    'wp-stat': [
      { id: 'k0', x: 1, y: 1, w: 2, h: 1 }, { id: 'k1', x: 3, y: 1, w: 2, h: 1 }, { id: 'k2', x: 1, y: 2, w: 2, h: 1 },
      { id: 'k3', x: 3, y: 2, w: 2, h: 1 }, { id: 'k4', x: 1, y: 3, w: 2, h: 1 }, { id: 'k5', x: 3, y: 3, w: 2, h: 1 },
      { id: 'tage', x: 1, y: 4, w: 4, h: 5 },
      { id: 'strom', x: 1, y: 9, w: 4, h: 4 },
    ],
    'wp-ww': [
      { id: 'tank', x: 1, y: 1, w: 4, h: 4 },
      { id: 'einst', x: 1, y: 5, w: 4, h: 1 },
      { id: 'vorschau', x: 1, y: 6, w: 4, h: 4 },
    ],
    'wp-modi': [
      { id: 'modus', x: 1, y: 1, w: 4, h: 1 },
      { id: 'm0', x: 1, y: 2, w: 4, h: 1 },
      { id: 'm1', x: 1, y: 3, w: 4, h: 1 },
      { id: 'm2', x: 1, y: 4, w: 4, h: 1 },
      { id: 'm4', x: 1, y: 5, w: 4, h: 1 },
      { id: 'm3', x: 1, y: 6, w: 4, h: 1 },
    ],
    'wp-ctl': [
      { id: 'g0', x: 1, y: 1, w: 4, h: 1 },
      { id: 'g1', x: 1, y: 2, w: 4, h: 1 },
      { id: 'g2', x: 1, y: 3, w: 4, h: 1 },
      { id: 'g3', x: 1, y: 4, w: 4, h: 1 },
    ],
    'einst-themes': [{ id: 'design', x: 1, y: 1, w: 4, h: 10 }],
    raum: [
      { id: 'klima', x: 1, y: 1, w: 4, h: 2 }, { id: 'kamin', x: 1, y: 3, w: 4, h: 9 },
      { id: 'lichter', x: 1, y: 12, w: 4, h: 5 }, { id: 'rollos', x: 1, y: 17, w: 4, h: 5 },
    ],
    'raum-ohne-kamin': [{ id: 'klima', x: 1, y: 1, w: 4, h: 2 }, { id: 'lichter', x: 1, y: 3, w: 4, h: 5 }, { id: 'rollos', x: 1, y: 8, w: 4, h: 5 }],
    'raum-kamin-geraete': [
      { id: 'klima', x: 1, y: 1, w: 4, h: 2 }, { id: 'geraete', x: 1, y: 3, w: 4, h: 9 }, { id: 'kamin', x: 1, y: 12, w: 4, h: 9 },
      { id: 'lichter', x: 1, y: 21, w: 4, h: 5 }, { id: 'rollos', x: 1, y: 26, w: 4, h: 5 },
    ],
    'raum-geraete': [{ id: 'klima', x: 1, y: 1, w: 4, h: 2 }, { id: 'geraete', x: 1, y: 3, w: 4, h: 9 }, { id: 'lichter', x: 1, y: 12, w: 4, h: 5 }, { id: 'rollos', x: 1, y: 17, w: 4, h: 5 }],
    'raum-tor': [{ id: 'tor', x: 1, y: 1, w: 4, h: 10 }, { id: 'klima', x: 1, y: 11, w: 4, h: 2 }, { id: 'lichter', x: 1, y: 13, w: 4, h: 5 }],
    'raum-tor-geraete': [{ id: 'tor', x: 1, y: 1, w: 4, h: 10 }, { id: 'klima', x: 1, y: 11, w: 4, h: 2 }, { id: 'lichter', x: 1, y: 13, w: 4, h: 5 }, { id: 'geraete', x: 1, y: 18, w: 4, h: 9 }],
    'liste-lichter': [{ id: 'an', x: 1, y: 1, w: 4, h: 6 }, { id: 'aus', x: 1, y: 7, w: 4, h: 6 }],
    'liste-rollos': [{ id: 'gruppen', x: 1, y: 1, w: 4, h: 2 }, { id: 'steuerung', x: 1, y: 3, w: 4, h: 9 }, { id: 'offen', x: 1, y: 12, w: 4, h: 6 }, { id: 'zu', x: 1, y: 18, w: 4, h: 5 }],
    'liste-sicherheit': [{ id: 'unsicher', x: 1, y: 1, w: 4, h: 5 }, { id: 'sicher', x: 1, y: 6, w: 4, h: 6 }],
    'liste-batterien': [{ id: 'schwach', x: 1, y: 1, w: 4, h: 5 }, { id: 'ok', x: 1, y: 6, w: 4, h: 6 }],
    kalender: [{ id: 'monat', x: 1, y: 1, w: 4, h: 7 }, { id: 'tag', x: 1, y: 8, w: 4, h: 5 }],
    auto: [
      { id: 'fahrzeug', x: 1, y: 1, w: 4, h: 4 },
      { id: 'laden', x: 1, y: 5, w: 4, h: 6 },
      { id: 'vorschau', x: 1, y: 11, w: 4, h: 4 },
    ],
  },
};

/** Standardlayouts sind grob (12 Spalten) beschrieben und werden hier aufs feine Raster umgerechnet. */
const fine = (list) => list.map((c) => ({ id: c.id, x: (c.x - 1) * SUB + 1, y: (c.y - 1) * SUB + 1, w: c.w * SUB, h: c.h * SUB }));
export const DEFAULT_LAYOUT = Object.fromEntries(Object.entries(COARSE_LAYOUT).map(([prof, pages]) => [prof, Object.fromEntries(Object.entries(pages).map(([pg, list]) => [pg, fine(list)]))]));

// --- Eigene Layouts (aus settings.yaml, display.layout) -------------------------------------

let custom = {};
/** Tablet-Anordnung als Ausgangspunkt fürs Handy: Karten zeilenweise von oben nach unten, schmale Karten (bis ein
 *  Drittel der Breite) paarweise nebeneinander, Höhe so, dass das Seitenverhältnis ungefähr bleibt. */
export function phoneFromTablet(list) {
  const cols = PHONE.cols * SUB, half = cols / 2;
  // Fläche einer feinen Zelle: Tablet etwa 26 x 21 px, Handy quadratisch etwa 22 px
  const tabW = 26.2, tabH = 21.3, ph = 22;
  const sorted = [...list].sort((a, b) => a.y - b.y || a.x - b.x);
  const out = [];
  let y = 1, pend = null;
  // Handyzellen sind quadratisch: Höhe in Zellen = Breite in Zellen mal Seitenverhältnis der Tablet-Karte
  const height = (c, w) => Math.max(2 * SUB, Math.min(10 * SUB, Math.round(((c.h * tabH) / (c.w * tabW)) * w)));
  for (const c of sorted) {
    if (c.w <= 4 * SUB) {
      const h = Math.max(SUB, Math.min(4 * SUB, Math.round((c.h * tabH) / ph)));
      if (pend) { out.push({ id: c.id, x: half + 1, y: pend.y, w: half, h: pend.h }); y = pend.y + pend.h; pend = null; continue; }
      out.push({ id: c.id, x: 1, y, w: half, h });
      pend = { y, h };
      continue;
    }
    if (pend) { y = pend.y + pend.h; pend = null; }
    const h = height(c, cols);
    out.push({ id: c.id, x: 1, y, w: cols, h });
    y += h;
  }
  return out;
}

/** Gespeicherte Layouts (zum Entfernen einer gelöschten eigenen Karte von allen Seiten). */
export const savedLayouts = () => custom || {};
export function setCustomLayout(v) { custom = v && typeof v === 'object' ? v : {}; }

// Jeder Raum hat eine eigene Seite "raum-<slug>". Nur der Raum mit dem Kamin bekommt dessen Karte im Standardlayout.
export const isRoomPage = (page) => /^raum-[a-z0-9-]+$/.test(String(page));
let fireRoom = null;
export function setFireplaceRoom(slug) { fireRoom = slug || null; }
let deviceRooms = new Set();
export function setDeviceRooms(devices) { deviceRooms = new Set((devices || []).map((d) => d.room)); }
let gateRooms = new Set();
export function setGateRooms(gates) { gateRooms = new Set((gates || []).map((g) => g.room)); }
let autoRooms = new Set();
export function setAutoRooms(autos) { autoRooms = new Set((autos || []).map((a) => a.room)); }
export const ROOM_CARDS = { klima: 'Klima', lichter: 'Lichter', rollos: 'Rollos', geraete: 'Geräte (Fernseher, Schalter …)', kamin: 'Kamin mit Kaminsteuerung', tor: 'Garagentor', automationen: 'Automationen' };
/** Seiten für Räume im Layout-Editor: [id, Name, Karten]. */
export const roomPages = (rooms) => (rooms || []).map((r) => {
  const cards = { ...ROOM_CARDS };
  if (!fireRoom || fireRoom !== r.slug) delete cards.kamin;
  if (!deviceRooms.has(r.slug)) delete cards.geraete;
  if (!gateRooms.has(r.slug)) delete cards.tor;
  if (!autoRooms.has(r.slug)) delete cards.automationen;
  return [`raum-${r.slug}`, r.name, cards];
});

/**
 * Automationen in ein Standardlayout einfügen: Tablet teilt die höhere Karte von Rollos und Lichtern
 * waagerecht und setzt die Automationen in die untere Hälfte, Smartphone hängt sie unten an.
 */
function withAutos(profile, list) {
  // Die Standardlayouts liegen hier schon im feinen Raster (SUB je grober Zelle)
  const out = list.map((c) => ({ ...c }));
  if (profile === 'phone') {
    const y = Math.max(...out.map((c) => c.y + c.h));
    return [...out, { id: 'automationen', x: 1, y, w: PHONE.cols * SUB, h: 5 * SUB }];
  }
  // Kamin mit Platz darunter (seit die Kaminsteuerung im Popup ist): Automationen unter den Kamin
  const fp = out.find((x) => x.id === 'kamin');
  if (fp && fp.h >= 7 * SUB) {
    out.push({ id: 'automationen', x: fp.x, y: fp.y + 5 * SUB, w: fp.w, h: fp.h - 5 * SUB });
    fp.h = 5 * SUB;
    return out;
  }
  const c = out.filter((x) => x.id === 'rollos' || x.id === 'lichter').sort((a, b) => b.h - a.h || (a.id === 'rollos' ? -1 : 1))[0];
  if (!c || c.h < 4 * SUB) return out;
  const top = Math.ceil(c.h / 2 / SUB) * SUB;
  out.push({ id: 'automationen', x: c.x, y: c.y + top, w: c.w, h: c.h - top });
  c.h = top;
  return out;
}

// Kameraseite: je Kamera eine Karte. Welche es gibt, weiß erst Home Assistant, deshalb entsteht der Standard hier.
let cams = [];
export const camCard = (c) => `k-${String(c.id).replace(/[^A-Za-z0-9_.-]/g, '_')}`.slice(0, 82);
export function setCameras(list) { cams = (list || []).map((c) => [camCard(c), c.name]); }
/** Karten der Kameraseite: {Karten-ID: Name}. */
export const cameraCards = () => Object.fromEntries(cams);
function camDefault(profile) {
  if (profile === 'phone') return cams.map(([id], i) => ({ id, x: 1, y: i * 12 + 1, w: PHONE.cols * SUB, h: 12 }));
  const n = cams.length, rows = TABLET.rows * SUB, full = TABLET.cols * SUB;
  const perRow = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4;
  const w = full / perRow, h = Math.floor(rows / Math.max(perRow > 1 ? 2 : 1, Math.min(4, Math.ceil(n / perRow))));
  return cams.slice(0, perRow * 4).map(([id], i) => ({ id, x: (i % perRow) * w + 1, y: Math.floor(i / perRow) * h + 1, w, h }));
}

/** Standardlayout einer Seite. */
export function defaultFor(profile, page) {
  if (isRoomPage(page)) {
    const slug = String(page).slice(5);
    const fire = slug === fireRoom, dev = deviceRooms.has(slug);
    const base = !fire && gateRooms.has(slug) ? DEFAULT_LAYOUT[profile][dev ? 'raum-tor-geraete' : 'raum-tor']
      : DEFAULT_LAYOUT[profile][fire ? (dev ? 'raum-kamin-geraete' : 'raum') : (dev ? 'raum-geraete' : 'raum-ohne-kamin')];
    return autoRooms.has(slug) ? withAutos(profile, base) : base;
  }
  // Eigene Ansicht: anfangs leer; auf dem Handy ohne eigene Anordnung aus der Tablet-Anordnung abgeleitet
  if (/^seite-/.test(String(page))) return profile === 'phone' && custom?.tablet?.[page]?.length ? phoneFromTablet(custom.tablet[page]) : [];
  if (page === 'kameras') return camDefault(profile);
  return DEFAULT_LAYOUT[profile][page];
}

/** Karten einer Seite: eigenes Layout, falls gespeichert (nicht leer), sonst Standard. */
export function layoutFor(profile, page) {
  if (edit && edit.profile === profile && edit.page === page) return tag(edit.draft, page);
  const own = custom?.[profile]?.[page];
  return tag(Array.isArray(own) && own.length ? own : defaultFor(profile, page), page);
}
export const hasCustom = (profile, page) => { const o = custom?.[profile]?.[page]; return Array.isArray(o) && o.length > 0; };

/** Seiten und Karten für den Editor. Muss zu app/settings.py (LAYOUT_PAGES) passen. */
export const LAYOUT_PAGES = [
  ['start', 'Start', { personen: 'Personen', vertretung: 'Vertretungsplan', uhr: 'Uhr und Spritpreise', raeume: 'Räume', fluss: 'Energiefluss', status: 'Status', preis: 'Strompreis', kalender: 'Termine', karte: 'Standorte', hinweise: 'Hinweise', fenster: 'Günstige Zeitfenster', wetter: 'Wetter' }],
  ['wetter', 'Wetter', { jetzt: 'Jetzt', tage: 'Nächste Tage', stunden: 'Stunden', druck: 'Luftdruck', quellen: 'Quellen und Genauigkeit' }],
  ['uebersicht', 'Energie', { 'kpi-netz': 'Netz', 'kpi-haus': 'Haus', 'kpi-pv': 'Solar', 'kpi-kosten': 'Kosten', fluss: 'Energiefluss', preis: 'Strompreis' }],
  // Muss zu web/ruhe.js (RUHE_ITEMS) passen
  ['ruhe', 'Ruhemodus', { uhr: 'Uhrzeit', datum: 'Datum', preis: 'Strompreis', haus: 'Hausverbrauch', solar: 'Solarleistung', batterie: 'Hausbatterie', netz: 'Netz', kosten: 'Kosten heute', monat: 'Kosten im Monat', aussen: 'Außentemperatur', auto: 'Auto', termin: 'Nächster Termin', preisband: 'Strompreis nächste Stunden', hinweise: 'Hinweise', fenster: 'Günstige Zeitfenster' }],
  ['e-plan', 'Energie · Planen', { fenster: 'Günstige Zeitfenster', hinweise: 'Hinweise' }],
  ['e-stat', 'Energie · Statistik', { jahr: 'Jahr', monate: 'Je Monat', tabelle: 'Monatstabelle', prognose: 'Hochrechnung' }],
  ['e-batterie', 'Energie · Batterie', { fahrplan: 'Batterie-Fahrplan', ersparnis: 'Ersparnis', verbrauch: 'Hausverbrauch' }],
  ['e-laden', 'Energie · Ladungen', { summe: 'Auto laden', liste: 'Ladeprotokoll' }],
  ['e-einfach', 'Energie · Steuerung', { batterie: 'Hausbatterie', schritte: 'Nächste Schritte' }],
  ['e-steuer', 'Energie · Steuerung, weitere', { arbitrage: 'Günstig laden, teuer nutzen', batterie: 'Batterie · Technik', lastmanagement: 'Haus und Automatik' }],
  ['auto', 'Auto', { fahrzeug: 'Fahrzeug', laden: 'Ladeeinstellungen', vorschau: 'Ladevorschau' }],
  ['wp-live', 'WP · Live', { status: 'Status', verlauf: 'Letzte 24 Stunden' }],
  ['wp-stat', 'WP · Statistik', { k0: 'Strom gesamt', k1: 'Wärme gesamt', k2: 'Arbeitszahl', k3: 'Kompressorstarts', k4: 'Betriebsstunden', k5: 'Zusatzheizer', tage: 'Tagesverbrauch', strom: 'Wofür der Strom geht' }],
  ['wp-ww', 'WP · Warmwasser', { tank: 'Speicher', einst: 'Einstellungen', vorschau: 'Vorschau' }],
  ['wp-modi', 'WP · Warmwasser, weitere', { modus: 'Status', m0: 'Komfort', m1: 'Eco', m2: 'Eco+', m3: 'Sonstiges', m4: 'Schaltabstand' }],
  ['wp-einfach', 'WP · Steuerung', { wasser: 'Warmwasser', heizung: 'Heizung', leise: 'Lautstärke außen' }],
  ['wp-ctl', 'WP · Steuerung, weitere', { g0: 'Warmwasser', g1: 'Heizen', g2: 'Leiser Betrieb', g3: 'Heizstab' }],
  ['einst-themes', 'Einstellungen · Themes', { design: 'Design' }],
  ['liste-lichter', 'Liste · Lichter', { an: 'Lichter an', aus: 'Lichter aus' }],
  ['liste-rollos', 'Liste · Rollos', { gruppen: 'Gruppen (z. B. Alle Rollläden)', offen: 'Offen', zu: 'Geschlossen', steuerung: 'Sonnenautomatik' }],
  ['liste-sicherheit', 'Liste · Sicherheit', { unsicher: 'Unsicher', sicher: 'Sicher' }],
  ['liste-batterien', 'Liste · Batterien', { schwach: 'Schwach', ok: 'Ok' }],
  ['kalender', 'Kalender', { monat: 'Monatsansicht', tag: 'Termine des Tages' }],
  ['alarm', 'Alarmanlage', { status: 'An und aus', melder: 'Was wird überwacht?' }],
  ['alarm-st', 'Alarm · Einstellungen', { reaktion: 'Was passiert bei Alarm?', nacht: 'Nachts', scharf: 'Zeit beim Gehen und Kommen', pin: 'PIN' }],
];

/** Größe einer Karte in px (Tablet oder Handy) laut Layout. Für den Editor der Energiefluss-Elemente. */
export function cardPx(profile, page, id) {
  const c = layoutFor(profile, page).find((x) => x.id === id);
  if (!c) return null;
  const m = metrics(profile, pageRows(page), profile === 'tablet' && INNER_PAGES(page)); // Seiten mit Reiterleiste
  const px = (m.col + m.gap) / SUB, py = ((profile === 'phone' ? m.col : m.row) + m.gap) / SUB;
  return { w: Math.round(c.w * px - m.gap), h: Math.round(c.h * py - m.gap) };
}

const INNER_PAGES = (page) => String(page).startsWith('wp-') || ['einst-themes', 'uebersicht', 'e-plan', 'e-stat', 'e-einfach', 'e-steuer', 'e-batterie', 'e-laden', 'alarm', 'alarm-st', 'kameras'].includes(page) || isRoomPage(page);
/** Maße des feinen Rasters einer Seite in echten px (Bühne 1280 breit, Handy 390): Zellbreite px, Zellhöhe py, Spalten, Zeilen. */
export function fineGeom(profile, page) {
  if (profile === 'phone') {
    const col = (390 - 2 * PHONE.pad - (PHONE.cols - 1) * PHONE.gap) / PHONE.cols;
    const px = (col + PHONE.gap) / SUB;
    return { cols: PHONE.cols * SUB, rows: 0, px, py: px, W0: PHONE.cols * SUB * px, H0: 0 };
  }
  const rows = pageRows(page);
  const m = metrics('tablet', rows, INNER_PAGES(page));
  const px = (m.col + m.gap) / SUB, py = (m.row + m.gap) / SUB;
  return { cols: TABLET.cols * SUB, rows: rows * SUB, px, py, W0: TABLET.cols * SUB * px, H0: rows * SUB * py };
}
