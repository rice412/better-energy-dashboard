// Elemente innerhalb einer Karte frei anordnen (Tablet). Raster 48 x 48 je Karte (einheitlich fein), gespeichert in
// settings.yaml (display.inner). Ohne eigene Anordnung bleibt die Karte unverändert. Muss zu
// app/settings.py (INNER_PARTS) passen.

export const INNER_COLS = 48;
export const INNER_ROWS = 48;

// Standardanordnungen sind unten im groben 24er Raster beschrieben und werden aufs feine 48er Raster umgerechnet
const P = (id, x, y, w, h) => ({ id, x: (x - 1) * 2 + 1, y: (y - 1) * 2 + 1, w: w * 2, h: h * 2 });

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
      t0: 'Preisgrenze / Akkustand', t1: 'PV-Überschuss ab', t2: 'Maximaler Strom', t3: 'Ladeziel', t4: 'Einschalten nach', t5: 'Ausschalten nach', t6: 'Fertig bis', t7: 'Akkugröße',
    },
    def: [
      P('kopf', 1, 1, 24, 3), P('sw-aktiv', 1, 4, 12, 3), P('sw-sofort', 13, 4, 12, 3),
      P('t0', 1, 7, 6, 7), P('t1', 7, 7, 6, 7), P('t2', 13, 7, 6, 7), P('t3', 19, 7, 6, 7),
      P('t4', 1, 14, 6, 7), P('t5', 7, 14, 6, 7), P('t6', 13, 14, 6, 7), P('t7', 19, 14, 6, 7),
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

// --- Weitere Karten (Generatoren für gleichartige Karten) -------------------------------------

/** Kennzahlkarte: Beschriftung, Wert, Zusatz. */
const kpiEntry = (page, card, label) => ({
  page, card, label,
  pad: 4,
  parts: { label: 'Beschriftung', wert: 'Wert', sub: 'Zusatzzeile' },
  def: [P('label', 1, 1, 24, 7), P('wert', 1, 8, 15, 17), P('sub', 16, 8, 9, 17)],
});
/** Listenkarte: Titel plus Zeilen z0, z1, ... untereinander. extra = weitere Elemente am Ende. */
const listEntry = (page, card, label, rows, extra = {}) => {
  const parts = { kopf: 'Titel' };
  rows.forEach((r, i) => { parts[`z${i}`] = r; });
  Object.assign(parts, extra);
  const ids = Object.keys(parts).filter((k) => k !== 'kopf');
  const h = Math.max(2, Math.floor(21 / ids.length));
  return { page, card, label, parts, def: [P('kopf', 1, 1, 24, 3), ...ids.map((id, i) => P(id, 1, 4 + i * h, 24, h))] };
};

[['kpi-netz', 'Netzbezug'], ['kpi-haus', 'Hausverbrauch'], ['kpi-pv', 'PV-Ertrag'], ['kpi-kosten', 'Kosten']].forEach(([c, l]) => { INNER[`uebersicht.${c}`] = kpiEntry('uebersicht', c, l); });
['Strom gesamt', 'Wärme gesamt', 'Arbeitszahl', 'Kompressorstarts', 'Betriebsstunden', 'Zusatzheizer'].forEach((l, i) => { INNER[`wp-stat.k${i}`] = kpiEntry('wp-stat', `k${i}`, l); });

INNER['uebersicht.fluss'] = {
  page: 'uebersicht', card: 'fluss', label: 'Energiefluss',
  parts: { kopf: 'Titel', diagramm: 'Diagramm' },
  def: [P('kopf', 1, 1, 24, 3), P('diagramm', 1, 4, 24, 21)],
};
INNER['uebersicht.preis'] = {
  page: 'uebersicht', card: 'preis', label: 'Strompreis',
  parts: { kopf: 'Titel', chips: 'Auswahl (Preis, PV, Verbrauch)', diagramm: 'Diagramm', info: 'Infozeile' },
  def: [P('kopf', 1, 1, 24, 3), P('chips', 1, 4, 24, 2), P('diagramm', 1, 6, 24, 16), P('info', 1, 22, 24, 3)],
};
INNER['auto.vorschau'] = {
  page: 'auto', card: 'vorschau', label: 'Ladevorschau',
  parts: { kopf: 'Titel', ergebnis: 'Ergebnis', diagramm: 'Diagramm', legende: 'Legende' },
  def: [P('kopf', 1, 1, 24, 3), P('ergebnis', 1, 4, 24, 3), P('diagramm', 1, 7, 24, 15), P('legende', 1, 22, 24, 3)],
};
INNER['wp-stat.tage'] = {
  page: 'wp-stat', card: 'tage', label: 'Tagesverbrauch',
  parts: { kopf: 'Titel', diagramm: 'Diagramm', legende: 'Legende' },
  def: [P('kopf', 1, 1, 24, 3), P('diagramm', 1, 4, 24, 17), P('legende', 1, 21, 24, 4)],
};
INNER['wp-stat.strom'] = {
  page: 'wp-stat', card: 'strom', label: 'Wofür der Strom geht',
  parts: { kopf: 'Titel', ring: 'Ring und Legende', zaehler: 'Zähler' },
  def: [P('kopf', 1, 1, 24, 3), P('ring', 1, 4, 24, 9), P('zaehler', 1, 13, 24, 12)],
};
INNER['wp-ww.tank'] = {
  page: 'wp-ww', card: 'tank', label: 'Warmwasserspeicher',
  parts: { bild: 'Speicher und Status', temp: 'Temperatur', intern: 'Intern', zusatz: 'Zusatzheizer', strom: 'Strom Warmwasser' },
  def: [P('bild', 1, 1, 24, 12), P('temp', 1, 13, 24, 5), P('intern', 1, 18, 8, 7), P('zusatz', 9, 18, 8, 7), P('strom', 17, 18, 8, 7)],
};
INNER['wp-ww.einst'] = {
  page: 'wp-ww', card: 'einst', label: 'Warmwasser-Einstellungen',
  parts: { kopf: 'Titel und Status', schalter: 'Schalter Automatik', t0: 'Günstigste Stunden', t1: 'Preisgrenze', t2: 'PV-Überschuss', t3: 'Normal', t4: 'Boost', t5: 'Umschaltsperre' },
  def: [P('kopf', 1, 1, 24, 3), P('schalter', 1, 4, 24, 4), P('t0', 1, 8, 8, 8), P('t1', 9, 8, 8, 8), P('t2', 17, 8, 8, 8), P('t3', 1, 16, 8, 8), P('t4', 9, 16, 8, 8), P('t5', 17, 16, 8, 8)],
};
INNER['wp-ww.vorschau'] = {
  page: 'wp-ww', card: 'vorschau', label: 'Warmwasservorschau',
  parts: { kopf: 'Titel', zeile: 'Heute und morgen', diagramm: 'Diagramm', legende: 'Legende' },
  def: [P('kopf', 1, 1, 24, 3), P('zeile', 1, 4, 24, 3), P('diagramm', 1, 7, 24, 15), P('legende', 1, 22, 24, 3)],
};
INNER['wp-modi.modus'] = {
  page: 'wp-modi', card: 'modus', label: 'WW-Modi Status', pad: 4,
  parts: { komfort: 'Komfort-Modus', ziel: 'Aktuelles Ziel', speicher: 'Speicher', regler: 'Betriebsart Regler', banner: 'Hinweis Steuerung aus', hinweis: 'Erklärung' },
  def: [P('komfort', 1, 1, 8, 12), P('ziel', 9, 1, 6, 12), P('speicher', 15, 1, 5, 12), P('regler', 20, 1, 5, 12), P('banner', 1, 13, 24, 5), P('hinweis', 1, 18, 24, 7)],
};
INNER['wp-modi.m0'] = listEntry('wp-modi', 'm0', 'Komfort', ['Ziel', 'Ausschalttemp. (max)']);
INNER['wp-modi.m1'] = listEntry('wp-modi', 'm1', 'ECO', ['Einschalttemperatur', 'Ausschalttemp.']);
INNER['wp-modi.m2'] = listEntry('wp-modi', 'm2', 'ECO+', ['Ziel', 'Ausschalttemp.']);
INNER['wp-modi.m3'] = listEntry('wp-modi', 'm3', 'Sonstiges', ['Maximale Temperatur', 'Einmalladung', 'Desinfektion']);
INNER['wp-modi.m4'] = listEntry('wp-modi', 'm4', 'Hysterese', ['Einschalttemperaturdiff.', 'Ausschalttemperaturdiff.']);
INNER['wp-ctl.g0'] = listEntry('wp-ctl', 'g0', 'Warmwasser', ['Warmwasserbereitung', 'Solltemperatur', 'Reduzierte Solltemperatur', 'Komfort-Modus', 'Einmalladung', 'Zirkulationsmodus', 'Zirkulationspumpe']);
INNER['wp-ctl.g1'] = listEntry('wp-ctl', 'g1', 'Heizen', ['Heizbetrieb', 'Vorlauf-Solltemperatur', 'Max. Kompressorleistung']);
INNER['wp-ctl.g2'] = listEntry('wp-ctl', 'g2', 'Silentmodus und Betrieb', ['Silentmodus', 'Silentmodus von', 'Silentmodus bis', 'Pumpenmodus']);
INNER['wp-ctl.g3'] = listEntry('wp-ctl', 'g3', 'Zusatzheizer', ['Zusatzheizer gesperrt', 'Zusatzheizer-Modus', 'Heizstab-Limit Heizen', 'Heizstab-Limit mit Kompressor', 'Heizstab-Limit Warmwasser'], { weitere: 'Weitere Regler' });

// Energie · Steuerung: Zeilen wie in web/esteuer.js (ENERGY_CARDS)
INNER['e-steuer.arbitrage'] = listEntry('e-steuer', 'arbitrage', 'Preis-Arbitrage', ['Status', 'Automation', 'Batterie halten', 'Min. Preisspread', 'Ziel SoC', 'Ladeleistung', 'Batteriegröße', 'Min SoC normal', 'Hausverbrauch']);
INNER['e-steuer.batterie'] = listEntry('e-steuer', 'batterie', 'Batterie (FoxESS)', ['Betriebsart', 'Min SoC am Netz', 'Zwangsladen', 'Zwangsentladen', 'Max. Ladestrom', 'Max. Entladestrom', 'Max SoC']);
INNER['e-steuer.lastmanagement'] = listEntry('e-steuer', 'lastmanagement', 'Lastmanagement', ['Lastmanagement aktiv', 'Wallbox dynamisch laden', 'Sofortladen', 'Netz-Limit', 'Wallbox max. Strom', 'Max. Ladeleistung', 'Max. Ladepreis', 'Min. PV-Überschuss', 'Einschaltverzögerung', 'Ausschaltverzögerung', 'Günstige Stunden']);

// --- Startseite: Karten mit mehreren Teilen. inset = Rand der Karte (Polster plus Linie) in px, pad = Abstand des Rasters ---
const startEntry = (card, label, inset, parts, def) => { INNER[`start.${card}`] = { page: 'start', card, label, inset, pad: 4, parts, def }; };
startEntry('personen', 'Personen', [26, 14], { p0: 'Person 1', p1: 'Person 2', p2: 'Person 3', p3: 'Person 4' }, [P('p0', 1, 1, 8, 24), P('p1', 9, 1, 8, 24), P('p2', 17, 1, 8, 24)]); // vierte Person bei Bedarf über „Ausgeblendet“ dazunehmen
startEntry('status', 'Status', [18, 18], { s0: 'Lichter', s1: 'Rollos', s2: 'Unsicher', s3: 'Batterien' }, [P('s0', 1, 1, 6, 24), P('s1', 7, 1, 6, 24), P('s2', 13, 1, 6, 24), P('s3', 19, 1, 6, 24)]);
startEntry('uhr', 'Uhr und Spritpreise', [30, 14], { zeit: 'Uhrzeit und Datum', sprit: 'Spritpreise' }, [P('zeit', 1, 1, 14, 24), P('sprit', 15, 1, 10, 24)]);
startEntry('raeume', 'Räume', [0, 0], {}, []);
Object.assign(INNER['start.raeume'], { pad: 0, cellPad: 1, bleed: 6 }); // möglichst wenig Rand, damit die Badges hoch werden können // Elemente = Badges der Räume, kommen aus setBadgeParts
/** Badges der Raumleiste (Räume wechseln): {id, name}. Setzt Elementliste und Standardanordnung (8 pro Reihe, Reihen teilen die Höhe). */
export function setBadgeParts(list) {
  const e = INNER['start.raeume'];
  e.parts = Object.fromEntries(list.map((b) => [b.id, b.name]));
  const rows = Math.max(1, Math.ceil(list.length / 8)), h = Math.floor(INNER_ROWS / rows);
  e.def = list.map((b, i) => ({ id: b.id, x: (i % 8) * 6 + 1, y: Math.floor(i / 8) * h + 1, w: 6, h }));
}
startEntry('vertretung', 'Vertretungsplan', [30, 22], { kopf: 'Titel und Status', plan: 'Vertretungen', meldungen: 'Meldungen' }, [P('kopf', 1, 1, 24, 4), P('plan', 1, 5, 12, 20), P('meldungen', 13, 5, 12, 20)]);
startEntry('kalender', 'Termine', [30, 22], { kopf: 'Titel', liste: 'Terminliste' }, [P('kopf', 1, 1, 24, 3), P('liste', 1, 4, 24, 21)]);
startEntry('preis', 'Strompreis', [30, 20], { kopf: 'Titel', diagramm: 'Diagramm' }, [P('kopf', 1, 1, 24, 3), P('diagramm', 1, 4, 24, 21)]);

// --- Raumseiten: jede Raumseite (raum-<slug>) hat ihre eigene Anordnung je Karte, Schlüssel "raum-<slug>.<karte>" ---
// Die Elemente sind feste Teile der Karte (die Lichter eines Raums wechseln, deshalb ist die Liste ein Element).
const roomEntry = (card, label, parts, def) => ({ card, label, inset: [34, 26], pad: 4, parts, def });
export const ROOM_INNER = {
  klima: roomEntry('klima', 'Klima', { kopf: 'Titel', temp: 'Temperatur', hum: 'Luftfeuchte', chips: 'Fenster, Lichter, Batterien' },
    [P('kopf', 1, 1, 24, 4), P('temp', 1, 5, 12, 10), P('hum', 13, 5, 12, 10), P('chips', 1, 15, 24, 6)]),
  lichter: roomEntry('lichter', 'Lichter', { kopf: 'Titel und Alle aus', liste: 'Lichter' }, [P('kopf', 1, 1, 24, 3), P('liste', 1, 4, 24, 21)]),
  rollos: roomEntry('rollos', 'Rollos', { kopf: 'Titel', liste: 'Rollos' }, [P('kopf', 1, 1, 24, 3), P('liste', 1, 4, 24, 21)]),
  geraete: roomEntry('geraete', 'Geräte', { kopf: 'Titel', medien: 'Fernseher und Lautsprecher', schalter: 'Schalter', regler: 'Auswahl, Zahlen, Szenen' },
    [P('kopf', 1, 1, 24, 3), P('medien', 1, 4, 24, 10), P('schalter', 1, 14, 24, 6), P('regler', 1, 20, 24, 5)]),
  kamin: roomEntry('kamin', 'Kamin', { kopf: 'Name, Status, Ein/Aus', stufe: 'Heizstufe', soll: 'Solltemperatur', werte: 'Raum, Rauchgas, Leistung', pellets: 'Pellets', steuerung: 'Kaminsteuerung' },
    [P('kopf', 1, 1, 24, 4), P('stufe', 1, 5, 24, 3), P('soll', 1, 8, 24, 3), P('werte', 1, 11, 24, 6), P('pellets', 1, 17, 24, 3), P('steuerung', 1, 20, 24, 5)]),
};
ROOM_INNER.automationen = roomEntry('automationen', 'Automationen', { kopf: 'Titel und Anzahl', liste: 'Automationen' }, [P('kopf', 1, 1, 24, 3), P('liste', 1, 4, 24, 21)]);
ROOM_INNER.tor = roomEntry('tor', 'Tor', { kopf: 'Name und Status', bild: 'Tor-Animation', steuerung: 'Tasten' }, [P('kopf', 1, 1, 24, 3), P('bild', 1, 4, 24, 15), P('steuerung', 1, 19, 24, 6)]);
const ROOM_KEY = /^(raum-[a-z0-9-]{1,40})\.([a-z]+)$/;
const roomCache = {};
/** Beschreibung einer Karte: feste Karten aus INNER, Raumkarten aus ROOM_INNER. */
export function innerInfo(key) {
  if (INNER[key]) return INNER[key];
  const m = ROOM_KEY.exec(String(key));
  if (!m || !ROOM_INNER[m[2]]) return null;
  return (roomCache[key] ||= { ...ROOM_INNER[m[2]], page: m[1] });
}

let custom = {};
export function setCustomInner(v) { custom = v && typeof v === 'object' ? v : {}; }
/** Gespeicherte Elemente einer Karte. Bei den Raum-Badges fallen Einträge weg, die es nicht mehr gibt (entfernte oder ausgeblendete Räume). */
const savedInner = (key) => {
  const list = Array.isArray(custom[key]) ? custom[key] : [];
  return key === 'start.raeume' ? list.filter((c) => c.id in INNER[key].parts) : list;
};
export const hasCustomInner = (key) => savedInner(key).length > 0;
export const innerLayout = (key) => (hasCustomInner(key) ? savedInner(key) : innerInfo(key).def);
export const innerKeyFor = (page, card) => (/^raum-/.test(String(page)) ? (ROOM_INNER[card] ? `${page}.${card}` : null) : Object.keys(INNER).find((k) => INNER[k].page === page && INNER[k].card === card) || null);

/** Fläche (px), die das Raster einer Karte der Größe w x h tatsächlich bekommt. Der Editor zeichnet genau diese Fläche. */
export function innerArea(key, w, h) {
  const I = innerInfo(key) || {};
  const inset = I.inset || [32, 28], pad = I.pad ?? 10, b = 2 * (I.bleed || 0);
  return { W0: Math.max(60, w + b - inset[0] - 2 * pad), H0: Math.max(40, h + b - inset[1] - 2 * pad), pad };
}

/** Eigene Anordnung als Raster-HTML (nur Tablet). null = keine eigene Anordnung, die Karte nutzt ihr bisheriges Aussehen. */
export function innerGrid(key, parts, ctx = {}, padArg) {
  // Beim Anordnen direkt auf der Seite (web/editmode.js) zeigt die Karte den Entwurf, auch ohne eigene Anordnung
  const editing = !!(iedit && iedit.key === key && pchrome);
  if (ctx.phone || (!editing && !hasCustomInner(key))) return null;
  const { W0, H0, pad } = innerArea(key, ctx.w || 0, ctx.h || 0);
  const pd = padArg ?? pad;
  const cw = (W0 + 2 * pad - 2 * pd) / INNER_COLS, ch = (H0 + 2 * pad - 2 * pd) / INNER_ROWS;
  const cp = innerInfo(key)?.cellPad ?? 3, bl = innerInfo(key)?.bleed || 0;
  const cells = (editing ? iedit.draft : savedInner(key)).map((c) => {
    const src = parts[c.id];
    // Elemente können als Funktion geliefert werden und bekommen ihre Größe in px (für Diagramme)
    let html = typeof src === 'function' ? src({ w: Math.max(60, Math.round(c.w * cw - 2 * cp)), h: Math.max(40, Math.round(c.h * ch - 2 * cp)) }) : src;
    if (!html && editing) html = '<span></span>';   // leeres Element trotzdem anfassbar
    if (!html) return '';
    return `<div data-part="${c.id}" style="grid-column:${c.x} / span ${c.w};grid-row:${c.y} / span ${c.h};min-width:0;min-height:0;display:flex;flex-direction:column;overflow:hidden;padding:${cp}px;box-sizing:border-box${editing ? ';position:relative;overflow:visible' : ''}">${html}${editing ? pchrome(c, key) : ''}</div>`;
  }).join('');
  const bg = editing ? `;background-image:linear-gradient(to right,var(--em-fine) 1px,transparent 1px),linear-gradient(to bottom,var(--em-fine) 1px,transparent 1px);background-size:${(100 / INNER_COLS * 4).toFixed(4)}% ${(100 / INNER_ROWS * 4).toFixed(4)}%;background-origin:content-box;background-clip:content-box` : '';
  const attrs = editing ? ` data-igrid="${key}" data-ecols="${INNER_COLS}" data-erows="${INNER_ROWS}" class="em-igrid"` : '';
  return `<div${attrs} style="flex:1 1 0;min-height:0;align-self:stretch;width:100%;display:grid;grid-template-columns:repeat(${INNER_COLS},minmax(0,1fr));grid-template-rows:repeat(${INNER_ROWS},minmax(0,1fr));padding:${pd}px;box-sizing:border-box${bl ? `;margin:-${bl}px;width:calc(100% + ${2 * bl}px);align-self:stretch` : ''}${bg}">${cells}</div>`;
}

// --- Anordnen direkt auf der Seite (web/editmode.js) ---------------------------------------
// iedit = {key, draft}: solange gesetzt, zeigt innerGrid für diese Karte den Entwurf. pchrome(part, key) liefert die Bedienelemente je Element.
let iedit = null, pchrome = null;
export function setInnerEdit(e) { iedit = e || null; }
export const innerEditing = (key) => !!(iedit && iedit.key === key);
export function setPartChrome(fn) { pchrome = fn; }
