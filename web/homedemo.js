// Beispieldaten für die Startseite, solange der Server noch keine echten Haus-Daten liefert (S.home).
// Die Vorschau zeigt damit, wie die Seite aussieht. Echte Werte kommen mit der Raum-Strategie aus Home Assistant.

// Koordinaten der Beispielpersonen: Punkte in der Stadtmitte, keine echten Wohnorte.
export const DEMO_HOME = {
  demo: true,
  persons: [
    { id: 'anna', name: 'Anna', initials: 'AM', state: 'Zuhause', home: true, color: '#3DD68C', place: 'Zuhause', lat: 53.8921, lon: 11.4647 },
    { id: 'jonas', name: 'Jonas', initials: 'JM', state: 'Zuhause', home: true, color: '#E86AB5', place: 'Zuhause', lat: 53.8925, lon: 11.4655 },
    { id: 'mia', name: 'Mia', initials: 'MM', state: 'Schule', home: false, color: '#5AA9FF', place: 'Innenstadt', lat: 53.8996, lon: 11.4572 },
  ],
  info: { diesel: 1.98, super: 1.87, fuel_place: 'Tankstelle' },
  rooms: [
    { slug: 'wohnzimmer', name: 'Wohnzimmer', icon: 'sofa', temp: 21.4, hum: 52, lights: 2 },
    { slug: 'kueche', name: 'Küche', icon: 'kitchen', temp: 20.8, lights: 1 },
    { slug: 'ankleide', name: 'Ankleide', icon: 'hanger', temp: 19.5, lights: 0 },
    { slug: 'bastelraum', name: 'Bastelraum', icon: 'tools', temp: 18.9, lights: 1 },
    { slug: 'buero', name: 'Büro', icon: 'desk', temp: 21.0, lights: 0 },
    { slug: 'flur', name: 'Flur', icon: 'door', temp: 20.2, lights: 1 },
    { slug: 'garage', name: 'Garage', icon: 'car', temp: 11.3, lights: 0 },
    { slug: 'garten', name: 'Garten', icon: 'tree', temp: 4.1, lights: 0 },
    { slug: 'gaeste-bad', name: 'Gäste Bad', icon: 'bath', temp: 21.7, lights: 0 },
    { slug: 'hwr', name: 'HWR', icon: 'washer', temp: 19.8, lights: 0 },
    { slug: 'kinderzimmer', name: 'Kinderzimmer', icon: 'star', temp: 20.5, lights: 0 },
    { slug: 'masterbad', name: 'Masterbad', icon: 'bath', temp: 22.1, lights: 0 },
    { slug: 'schlafzimmer', name: 'Schlafzimmer', icon: 'bed', temp: 18.2, lights: 0 },
    { slug: 'vorgarten', name: 'Vorgarten', icon: 'house', temp: 4.0, lights: 0 },
    { slug: 'controlroom', name: 'ControlRoom', icon: 'server', temp: 24.3, lights: 0 },
  ],
  counts: { lights: 5, covers: 19, unsafe: 1, batteries: 4 },
  calendar: [],
  calendar_names: ['Müll', 'Familie'],
};

// Einzelne Geräte für die Listenseiten (Lichter, Rollos). Räume über slug, Rollo offen = Position > 0.
const L = (room, name, on = false) => ({ id: `light.${room}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, room, name, on });
const C = (room, name, pos = 100) => ({ id: `cover.${room}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, room, name, pos });
DEMO_HOME.lights = [
  L('wohnzimmer', 'Deckenlicht', true), L('wohnzimmer', 'Stehlampe', true), L('wohnzimmer', 'Regal LED'), L('wohnzimmer', 'Ambilight'), L('wohnzimmer', 'Kaminlicht'),
  L('kueche', 'Deckenlicht', true), L('kueche', 'Unterbau'), L('kueche', 'Esstisch'),
  L('ankleide', 'Deckenlicht'),
  L('bastelraum', 'Deckenlicht', true), L('bastelraum', 'Werkbank'),
  L('buero', 'Schreibtisch'), L('buero', 'Deckenlicht'),
  L('flur', 'Deckenlicht', true), L('flur', 'Treppe'),
  L('garage', 'Deckenlicht'),
  L('garten', 'Terrasse'), L('garten', 'Gartenweg'),
  L('gaeste-bad', 'Spiegel'),
  L('hwr', 'Deckenlicht'),
  L('kinderzimmer', 'Deckenlicht'), L('kinderzimmer', 'Nachtlicht'),
  L('masterbad', 'Spiegel'), L('masterbad', 'Deckenlicht'),
  L('schlafzimmer', 'Deckenlicht'), L('schlafzimmer', 'Nachttisch'),
];
// Einige Beispiellichter können mehr als Ein/Aus, damit das Licht-Popup in der Vorschau etwas zeigt
for (const l of DEMO_HOME.lights) {
  if (l.name === 'Stehlampe') Object.assign(l, { can: { bri: true, ct: true, color: false, fx: false }, bri: 70, ct: { v: 2700, min: 2200, max: 6500 }, mode: 'color_temp' });
  if (l.name === 'Kaminlicht') Object.assign(l, { can: { bri: true, ct: false, color: false, fx: false }, bri: null });
  if (l.name === 'Regal LED' || l.name === 'Ambilight') Object.assign(l, { can: { bri: true, ct: false, color: true, fx: true }, bri: null, hs: null, mode: 'hs', effect: null });
}

DEMO_HOME.covers = [
  { id: 'cover.demo_alle', room: '', name: 'Alle Rollläden', pos: 100, group: true, members: 13 },
  C('wohnzimmer', 'Terrassentür'), C('wohnzimmer', 'Fenster links'), C('wohnzimmer', 'Fenster rechts'), C('wohnzimmer', 'Erker', 0),
  C('kueche', 'Fenster'), C('kueche', 'Esszimmer'), C('kueche', 'Tür', 0),
  C('buero', 'Fenster'), C('buero', 'Dachfenster'),
  C('kinderzimmer', 'Fenster 1'), C('kinderzimmer', 'Fenster 2', 60), C('kinderzimmer', 'Dachfenster', 0),
  C('schlafzimmer', 'Fenster'), C('schlafzimmer', 'Fenster 2', 0),
  C('masterbad', 'Fenster'), C('masterbad', 'Dachfenster', 0),
  C('gaeste-bad', 'Fenster'), C('ankleide', 'Fenster'),
  C('flur', 'Fenster'), C('flur', 'Seitenteil'),
  C('hwr', 'Fenster'), C('garage', 'Fenster'), C('controlroom', 'Fenster'),
  C('bastelraum', 'Fenster'), C('bastelraum', 'Tür', 0),
];

// Kontakte (Fenster, Türen, Schlösser, Tore): open = offen bzw. entriegelt. Batterien in Prozent, schwach ab battery_low.
const K = (room, name, type = 'window', open = false) => ({ id: `contact.${room}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, room, name, type, open });
const B = (room, name, pct) => ({ id: `battery.${room}_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`, room, name, pct });
DEMO_HOME.contacts = [
  K('flur', 'Haustür', 'lock'), K('wohnzimmer', 'Terrassentür', 'door'), K('garage', 'Garagentor', 'garage'), K('garage', 'Seitentür', 'door'),
  K('wohnzimmer', 'Fenster links'), K('wohnzimmer', 'Fenster rechts'), K('kueche', 'Fenster'), K('buero', 'Fenster'),
  K('kinderzimmer', 'Fenster'), K('schlafzimmer', 'Fenster'), K('masterbad', 'Fenster'), K('gaeste-bad', 'Fenster'),
  K('bastelraum', 'Fenster', 'window', true), K('hwr', 'Fenster'),
];
DEMO_HOME.battery_low = 20;
DEMO_HOME.batteries = [
  B('flur', 'Bewegungsmelder', 12), B('buero', 'Fensterkontakt', 18), B('kinderzimmer', 'Thermostat', 9), B('hwr', 'Rauchmelder', 15),
  B('wohnzimmer', 'Temperatursensor', 87), B('wohnzimmer', 'Thermostat', 71), B('kueche', 'Fensterkontakt', 92), B('kueche', 'Thermostat', 64),
  B('garten', 'Bodenfeuchte', 64), B('flur', 'Türsensor Haustür', 55), B('schlafzimmer', 'Temperatursensor', 81), B('schlafzimmer', 'Thermostat', 47),
  B('masterbad', 'Thermostat', 68), B('buero', 'Thermostat', 59), B('bastelraum', 'Präsenzsensor', 100), B('garage', 'Temperatursensor', 76),
  B('kinderzimmer', 'Fensterkontakt', 88), B('gaeste-bad', 'Thermostat', 73), B('vorgarten', 'Bewegungsmelder', 41), B('controlroom', 'Temperatursensor', 95),
];

// Schule (Kind): Vertretungen heute und morgen, dazu Meldungen der Schule. Echte Daten liefert später der Vertretungsplan-Abruf.
DEMO_HOME.school = {
  who: 'Mia',
  days: [{ label: 'Morgen', list: [
    { lesson: '3', subject: 'Mathematik', text: 'Vertretung Hr. Meyer · Raum 204' },
    { lesson: '5', subject: 'Sport', text: 'entfällt' },
  ] }],
  changed: true,
  can_ack: true,
  messages: [
    { date: '12.12.', title: 'Weihnachtsfeier', text: 'Am Freitag, 19.12., endet der Unterricht um 11:30 Uhr.' },
    { date: '10.12.', title: 'Elternsprechtag', text: 'Der Termin wird auf den 21.01. verschoben, die Einladung folgt.' },
  ],
};

// Beispieltermine, immer relativ zu heute
{
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const ad = (n, title, cal, len = 1) => ({ title, start: iso(n), end: iso(n + len), all_day: true, cal, place: '' });
  const tm = (n, hh, title, cal, place = '') => ({ title, start: `${iso(n)}T${hh}:00`, end: `${iso(n)}T${String(+hh.slice(0, 2) + 1).padStart(2, '0')}${hh.slice(2)}:00`, all_day: false, cal, place });
  DEMO_HOME.calendar = [
    tm(0, '17:00', 'Zahnarzt', 1, 'Praxis Mitte'), ad(1, 'Restabfalltonne', 0), ad(3, 'Gelber Sack', 0), ad(4, 'Biotonne', 0),
    ad(4, 'Geburtstag Oma', 1), tm(6, '10:00', 'Elternabend', 1, 'Schule'), ad(7, 'Altpapier', 0), ad(10, 'Ferienbeginn', 1, 14), ad(15, 'Restabfalltonne', 0),
  ].sort((a, b) => a.start.localeCompare(b.start));
}

DEMO_HOME.fireplace = {
  demo: true, room: 'wohnzimmer', name: 'Kamin', available: true, on: false, state: 'Aus',
  level: { v: 2, min: 1, max: 3, step: 1 }, target: { v: 22, min: 5, max: 35, step: 1 },
  temp: 21.4, pellets: 64, smoke: 36.7, power_kw: 0,
  light: null, auto: { on: true },
  start: '05:00', end: '21:30',
  temp_on: { v: 21, min: 10, max: 30, step: 0.5 }, temp_off: { v: 23.5, min: 10, max: 30, step: 0.5 },
};

DEMO_HOME.sun_blinds = {
  enabled: true, open_on: true, close_on: true, open_elevation: 3, open_not_before: '06:30', open_days: [0, 1, 2, 3, 4, 5, 6], close_days: [0, 1, 2, 3, 4, 5, 6], open_times: { 5: '08:30', 6: '09:00' }, close_elevation: -3, exclude: [], exclude_open: [], exclude_close: [],
  sun: { elevation: 12.4, azimuth: 134, rising: true, next_rising: null, next_setting: null },
  open_now: true, close_now: false, last: { open: { at: Math.floor(Date.now() / 1000) - 3 * 3600, count: 18 } }, error: '',
};

DEMO_HOME.devices = [
  { id: 'media_player.demo_tv', room: 'wohnzimmer', name: 'Fernseher', kind: 'media_player', tv: true, on: true, playing: false, state: 'on', title: '', source: 'HDMI 1', sources: ['Fernsehen', 'HDMI 1', 'HDMI 2', 'HDMI 3'], vol: 0.25, muted: false, can: { power: true, step: true, vol: true, mute: true, play: true, skip: false } },
  { id: 'media_player.demo_soundbar', room: 'wohnzimmer', name: 'Soundbar', kind: 'media_player', tv: false, on: true, playing: true, state: 'playing', title: 'Beispielband – Beispiellied', source: '', sources: [], vol: 0.4, muted: false, can: { power: false, step: false, vol: true, mute: true, play: true, skip: true } },
  { id: 'switch.demo_ambilight', room: 'wohnzimmer', name: 'Ambilight + Hue', kind: 'switch', on: false },
  { id: 'select.demo_szene', room: 'wohnzimmer', name: 'Lichtstimmung', kind: 'select', value: 'Gemütlich', options: ['Gemütlich', 'Hell', 'Film'] },
  { id: 'number.demo_helligkeit', room: 'wohnzimmer', name: 'Displayhelligkeit', kind: 'number', v: 60, min: 0, max: 100, step: 10, unit: '%' },
  { id: 'scene.demo_film', room: 'wohnzimmer', name: 'Filmabend', kind: 'scene' },
];

DEMO_HOME.gates = [
  { id: 'cover.demo_garagentor', room: 'garage', name: 'Garagentor', state: 'closed', available: true, pos: 0, can: { stop: true }, extras: [{ op: 'vent', label: 'Lüften' }, { op: 'half', label: 'Halb öffnen' }] },
];
