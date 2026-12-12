// Elemente innerhalb einer Karte frei anordnen (Tablet). Raster 24 x 24 je Karte, gespeichert in
// settings.yaml (display.inner). Ohne eigene Anordnung bleibt die Karte unverändert. Muss zu
// app/settings.py (INNER_PARTS) passen.

export const INNER_COLS = 24;
export const INNER_ROWS = 24;

const P = (id, x, y, w, h) => ({ id, x, y, w, h });

/** key = Seite.Karte. parts = Elemente mit Namen, def = Standardanordnung (ähnlich dem bisherigen Aussehen). */
export const INNER = {
  'auto.fahrzeug': {
    page: 'auto', card: 'fahrzeug', label: 'Fahrzeug',
    parts: { bild: 'Bild und Status', akku: 'Akkustand', reichweite: 'Reichweite', sitzung: 'Sitzung', gesamt: 'Wallbox gesamt' },
    def: [P('bild', 1, 1, 24, 13), P('akku', 1, 14, 24, 5), P('reichweite', 1, 19, 8, 6), P('sitzung', 9, 19, 8, 6), P('gesamt', 17, 19, 8, 6)],
  },
  'auto.laden': {
    page: 'auto', card: 'laden', label: 'Ladeeinstellungen',
    parts: {
      kopf: 'Titel und Status', 'sw-aktiv': 'Schalter Lastmanagement', 'sw-sofort': 'Schalter Sofortladen',
      t0: 'Preisgrenze', t1: 'PV-Überschuss ab', t2: 'Maximaler Strom', t3: 'Ladeziel', t4: 'Einschalten nach', t5: 'Ausschalten nach', t6: 'Fertig bis', t7: 'Akkugröße',
    },
    def: [
      P('kopf', 1, 1, 24, 3), P('sw-aktiv', 1, 4, 12, 3), P('sw-sofort', 13, 4, 12, 3),
      P('t0', 1, 7, 6, 9), P('t1', 7, 7, 6, 9), P('t2', 13, 7, 6, 9), P('t3', 19, 7, 6, 9),
      P('t4', 1, 16, 6, 9), P('t5', 7, 16, 6, 9), P('t6', 13, 16, 6, 9), P('t7', 19, 16, 6, 9),
    ],
  },
  'wp-live.status': {
    page: 'wp-live', card: 'status', label: 'Status jetzt',
    parts: { kopf: 'Titel', figur: 'Wärmepumpe und Leistung', vorlauf: 'Vorlauf', ruecklauf: 'Rücklauf', aussen: 'Außentemperatur', ww: 'Warmwasser', heiz: 'Heizbetrieb', zusatz: 'Zusatzheizer', fehler: 'Letzter Fehler' },
    def: [
      P('kopf', 1, 1, 24, 2), P('figur', 1, 3, 24, 8),
      P('vorlauf', 1, 11, 12, 4), P('ruecklauf', 13, 11, 12, 4), P('aussen', 1, 15, 12, 4), P('ww', 13, 15, 12, 4), P('heiz', 1, 19, 12, 4), P('zusatz', 13, 19, 12, 4),
      P('fehler', 1, 23, 24, 2),
    ],
  },
  'wp-live.verlauf': {
    page: 'wp-live', card: 'verlauf', label: 'Letzte 24 Stunden',
    parts: { kopf: 'Titel', k0: 'Ø Leistung', k1: 'Strom 24 h', k2: 'Vorlauf max.', k3: 'Außen min. / max.', diagramm: 'Diagramm' },
    def: [P('kopf', 1, 1, 24, 2), P('k0', 1, 3, 6, 4), P('k1', 7, 3, 6, 4), P('k2', 13, 3, 6, 4), P('k3', 19, 3, 6, 4), P('diagramm', 1, 7, 24, 18)],
  },
  'einst-themes.design': {
    page: 'einst-themes', card: 'design', label: 'Design',
    parts: { kopf: 'Titel', th0: 'Nachtblau', th1: 'Anthrazit', th2: 'OLED', th3: 'Wald', th4: 'Glut', th5: 'Hell', th6: 'Liquid Glass', th7: 'Jarvis' },
    def: [
      P('kopf', 1, 1, 24, 2),
      P('th0', 1, 3, 6, 11), P('th1', 7, 3, 6, 11), P('th2', 13, 3, 6, 11), P('th3', 19, 3, 6, 11),
      P('th4', 1, 14, 6, 11), P('th5', 7, 14, 6, 11), P('th6', 13, 14, 6, 11), P('th7', 19, 14, 6, 11),
    ],
  },
};

let custom = {};
export function setCustomInner(v) { custom = v && typeof v === 'object' ? v : {}; }
export const hasCustomInner = (key) => Array.isArray(custom[key]) && custom[key].length > 0;
export const innerLayout = (key) => (hasCustomInner(key) ? custom[key] : INNER[key].def);
export const innerKeyFor = (page, card) => Object.keys(INNER).find((k) => INNER[k].page === page && INNER[k].card === card) || null;

/** Eigene Anordnung als Raster-HTML (nur Tablet). null = keine eigene Anordnung, die Karte nutzt ihr bisheriges Aussehen. */
export function innerGrid(key, parts, ctx = {}, pad = 10) {
  if (ctx.phone || !hasCustomInner(key)) return null;
  const cells = custom[key].map((c) => {
    const html = parts[c.id];
    if (!html) return '';
    return `<div data-part="${c.id}" style="grid-column:${c.x} / span ${c.w};grid-row:${c.y} / span ${c.h};min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden;padding:3px;box-sizing:border-box">${html}</div>`;
  }).join('');
  return `<div style="flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(${INNER_COLS},minmax(0,1fr));grid-template-rows:repeat(${INNER_ROWS},minmax(0,1fr));padding:${pad}px;box-sizing:border-box">${cells}</div>`;
}
