import { snAttr, esc, fmt } from './util.js';
import { layoutFor, gridHtml, isPhone } from './layout.js';
import { sonneCard } from './sonne.js';
import { hasCustomInner, innerEditing, innerGrid, innerLayout, setBadgeParts } from './inner.js';
import { flowGridHtml, flowNodes, priceLevel } from './flow.js';
import { priceChartCard } from './pricechart.js';
import { DEMO_HOME } from './homedemo.js';
import { kalenderCard } from './kalender.js';
import { fensterCard, hinweiseCard } from './planen.js';
import { customPages } from './eigene.js';
import { alarmBadge } from './alarm.js';
import { wetterCard } from './wetter.js';
import { haMenuBtn } from './vollbild.js';
import { devicePrefs } from './device.js';

// Startseite: Personen, Räume, Energiefluss, Preis, Status, Termine, Standorte.
// Daten aus S.home (Server), solange es die noch nicht gibt, Beispieldaten (DEMO_HOME).

const ICONS = {
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  up: 'M6 15l6-6 6 6M6 20h12',
  down: 'M6 9l6 6 6-6M6 4h12',
  stop: 'M7 7h10v10H7z',
  wind: 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7',
  half: 'M4 6h16M4 12h16M4 18h16M4 12v6h16v-6',
  sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 15v-2a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v2M4 15v3M20 15v3',
  kitchen: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 2-2 6 0 8v10',
  hanger: 'M12 8a2 2 0 1 0-2-2M12 8v2L3 17h18l-9-7z',
  tools: 'M14 6a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z',
  desk: 'M3 5h18v11H3zM8 20h8M12 16v4',
  door: 'M6 21V4h12v17M4 21h16M14 12h.01',
  car: 'M3 16v-3l2-5h14l2 5v3M3 16h18M7 19v-3M17 19v-3',
  tree: 'M12 21v-6M12 3a5 5 0 0 0-4 8 4 4 0 0 0 4 5 4 4 0 0 0 4-5 5 5 0 0 0-4-8z',
  bath: 'M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2',
  washer: 'M6 3h12v18H6zM6 7h12M12 17a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  star: 'M12 3l2.6 5.6 6 .8-4.4 4.2 1.1 6L12 16.8 6.7 19.6l1.1-6L3.4 9.4l6-.8z',
  bed: 'M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5M7 11h.01',
  house: 'M3 11l9-7 9 7M5 10v10h14V10',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  flame: 'M12 3c3 4 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z',
  window: 'M4 4h16v16H4zM12 4v16M4 12h16',
  lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3',
  garage: 'M3 21V9l9-6 9 6v12M7 21v-8h10v8',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9zM10 21a2 2 0 0 0 4 0',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
  camera: 'M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  motion: 'M13 4a1.5 1.5 0 1 0 0-.01M9 21l2-6 3 3v3M7 12l3-3 4 1 2 3h3M10 9l-2 4',
  robot: 'M12 3v3M8 6h8a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM9.5 11.5v1M14.5 11.5v1M9 15.5h6',
  blind: 'M4 4h16M4 8h16M4 12h16M12 12v6M10 18h4',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  battery: 'M3 8h16v8H3zM21 11v2M7 11v2',
  check: 'M5 12l4 4 10-10',
  fuel: 'M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M5 12h10M15 8h2a2 2 0 0 1 2 2v7a1.5 1.5 0 0 0 3 0V9l-3-3',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  fireplace: 'M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M12 18c2.4 0 3.8-1.6 3.8-3.6 0-1.8-1.3-2.7-2.2-4.2-.4 1.1-1 1.6-1.7 1.9-.3-1.3-1-2.3-1.2-3.8-1.6 1.5-2.5 3.6-2.5 6.1 0 2 1.4 3.6 3.8 3.6z',
  thermo: 'M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z',
  drop: 'M12 3c3.5 4.2 6 7.2 6 10.5a6 6 0 0 1-12 0C6 10.2 8.5 7.2 12 3z',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  power: 'M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0',
  hopper: 'M4 5h16l-5 7v7h-6v-7z',
  gauge: 'M4 16a8 8 0 1 1 16 0M12 16l4-5',
  cloud: 'M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  tv: 'M3 6h18v11H3zM8 21h8M12 17v4',
  speaker: 'M7 3h10v18H7zM12 14a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 6h.01',
  play: 'M7 5l12 7-12 7z',
  pause: 'M8 5v14M16 5v14',
  next: 'M6 5l9 7-9 7zM18 5v14',
  prev: 'M18 5l-9 7 9 7zM6 5v14',
  vol: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  vold: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6',
  mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6',
  plug: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3',
  pin: 'M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
};
export const ico = (name, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.house}"/></svg>`;

// Beispieldaten sind veränderbar, damit sich die Vorschau bedienen lässt (Schalter, Zähler).
const demo = JSON.parse(JSON.stringify(DEMO_HOME));
export function homeData(S) {
  // Die Raumleiste kennt nur D, soll aber wissen, ob es Wetter gibt
  if (S.home) { S.home.wx = !!S.weather; return S.home; }
  demo.counts.lights = demo.lights.filter((l) => l.on).length;
  demo.counts.covers = demo.covers.filter((c) => c.pos > 0 && !c.group).length;
  demo.counts.unsafe = demo.contacts.filter((c) => c.open).length;
  demo.counts.batteries = demo.batteries.filter((b) => b.pct <= demo.battery_low).length;
  demo.rooms.forEach((r) => { r.lights = demo.lights.filter((l) => l.room === r.slug && l.on).length; });
  return demo;
}

export const card = (cls, inner, extra = '') => `<section class="card ${cls}" style="flex:1 1 0;min-width:0;${extra}">${inner}</section>`;
const DAY_F = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
const TIME_F = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const dayName = () => DAY_F.format(new Date());
const timeNow = () => TIME_F.format(new Date());

/** Teil einer Karte, vertikal mittig (für die frei anordenbaren Elemente der Startseite). */
const mid = (h) => (h ? `<div style="flex:1 1 0;min-height:0;display:flex;align-items:center;min-width:0">${h}</div>` : '');

function personen(D, ctx = {}) {
  const items = D.persons.map((p) => `<div class="st-p${p.home ? '' : ' away'}" style="--c:${p.color}"><span class="st-av">${esc(p.initials)}</span><span class="st-pt"><b>${esc(String(p.name).split(' ')[0])}</b><span class="k"><i class="st-dot"></i>${esc(p.state)}</span></span></div>`);
  const own = innerGrid('start.personen', Object.fromEntries(items.slice(0, 4).map((h, i) => [`p${i}`, mid(h)])), ctx);
  if (own) return card('st-custom', own, 'display:flex;flex-direction:column;padding:6px 12px');
  return card('st-persons', items.join(''));
}

/** Vertretungsplan mit Meldungen der Schule. Der Server liefert einen Plan (days), Meldungen nur, wenn eine Quelle da ist. */
function vertretung(D, ctx = {}) {
  const V = D.school;
  if (!V) return '';
  const days = V.days || [];
  const pill = (d) => `<span class="st-vp ${d.list.length ? 'warn' : 'ok'}">${esc(d.label)}: ${d.list.length ? `${d.list.length} ${d.list.length === 1 ? 'Vertretung' : 'Vertretungen'}` : 'keine'}</span>`;
  const sub = (list) => list.map((e) => `<div class="st-vr"><span class="st-vl">${esc(e.lesson)}${e.lesson ? '.' : ''}</span><span class="st-tt"><b>${esc(e.subject)}</b><span class="k">${esc(e.text)}</span></span></div>`).join('');
  const day = (d) => (d.list.length ? `<div class="st-vh">${esc(d.label)}${d.stale ? ' · älterer Plan' : ''}</div>${sub(d.list)}` : '');
  const msgs = (V.messages || []).map((m) => `<div class="st-vm"><span class="st-mi">${ico('bell', 14)}</span><span class="st-tt"><b>${esc(m.title)}</b><span class="k">${esc(m.text)}</span></span><span class="k st-vd">${esc(m.date)}</span></div>`).join('');
  const none = days.every((d) => !d.list.length) ? `<div class="st-vr"><span class="st-mi ok">${ico('check', 14)}</span><span class="st-tt"><b>Keine Vertretungen</b><span class="k">${days.length ? `${esc(days[0].label)}: Unterricht läuft planmäßig` : 'Kein Plan vorhanden'}</span></span></div>` : '';
  const isNew = V.changed ? (V.can_ack !== false ? `<button class="st-vp warn st-vnew" data-act="sch:ack" aria-label="Änderung quittieren">Neu · quittieren</button>` : '<span class="st-vp warn">Neu</span>') : '';
  const head = `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="lbl">Vertretungsplan${V.who ? ` · ${esc(V.who)}` : ''}</span>${isNew}<span style="margin-left:auto;display:flex;gap:6px">${days.map(pill).join('')}</span></div>`;
  const planHtml = `<div class="st-vbody">${days.map(day).join('')}${none}</div>`;
  const msgHtml = `<div class="st-vbody"><div class="st-vh">Meldungen</div>${msgs || '<span class="k">Keine neuen Meldungen</span>'}</div>`;
  const own = innerGrid('start.vertretung', { kopf: head, plan: planHtml, meldungen: msgHtml }, ctx);
  if (own) return card('st-custom', own, 'display:flex;flex-direction:column;padding:10px 14px');
  return card('st-vert', `${head}\n<div class="st-vgrid">${planHtml}${msgHtml}</div>`,
    'display:flex;flex-direction:column;gap:8px;padding:10px 14px');
}

function uhr(D, ctx = {}) {
  const i = D.info || {};
  const f = (v) => (v == null ? '–' : `${fmt(v, 2)} €`);
  const zeit = `<span class="st-ct"><b class="num st-time">${timeNow()}</b><span class="st-date">${esc(dayName())}</span></span>`;
  const fi = i.fuel_ids || {};
  const sprit = `<span class="st-fuel"><span${snAttr(fi.diesel ? [fi.diesel] : [], 'Diesel')}>${ico('fuel', 12)}Diesel <b class="num">${f(i.diesel)}</b></span><span${snAttr(fi.super ? [fi.super] : [], 'Super')}>${ico('fuel', 12)}Super <b class="num">${f(i.super)}</b></span></span>`;
  const own = innerGrid('start.uhr', { zeit: mid(zeit), sprit: mid(sprit) }, ctx);
  if (own) return card('st-custom', own, 'display:flex;flex-direction:column;padding:6px 14px');
  return card('st-clock', `${zeit}${sprit}`);
}

const al0 = (all) => all.find((r) => r.id === 'e-alarm');

/** Raumleiste: Badges im Stil des Hauptmenüs. cur = Slug des geöffneten Raums (oder null). */
export function badgeItems(D) {
  const rooms = D.rooms.map((r) => ({ ...r, id: `r-${r.slug}`, href: `#/raum/${r.slug}` }));
  const extra = [
    { id: 'e-energie', name: 'Energie', icon: 'bolt', href: '#/uebersicht', sp: true },
  ];
  // Wetter gibt es nur, wenn mindestens eine Quelle da ist
  if (D.wx) extra.push({ id: 'e-wetter', name: 'Wetter', icon: 'cloud', href: '#/wetter', sp: true });
  // Eigene Ansichten (Einstellungen → Layout) mit eigenem Badge
  customPages().forEach((p) => extra.push({ id: `p-${p.slug}`, name: p.name, icon: p.icon, href: `#/seite/${p.slug}`, sp: true }));
  // Kameras erscheinen, sobald es mindestens eine gibt
  if ((D.cameras || []).length) extra.push({ id: 'e-kameras', name: 'Kameras', icon: 'camera', href: '#/kameras', sp: true });
  // Die Alarmanlage steht vorn und zeigt ihren Zustand als Namen
  const al = alarmBadge(D);
  const all = (al ? [al] : []).concat(rooms, extra);
  setBadgeParts(all);
  return all;
}

/** Badges auf zwei Reihen verteilen. Eine eigene Anordnung in zwei Zeilen bleibt erhalten, sonst werden beide etwa gleich breit. */
export function twoRows(list, order = null) {
  const lines = [];
  // Was ungefähr auf gleicher Höhe liegt, ist eine Zeile, auch wenn es nicht genau ausgerichtet ist
  (order || []).forEach((c) => {
    const l = lines[lines.length - 1];
    if (l && c.y < l[0].y + Math.max(1, l[0].h / 2)) l.push(c); else lines.push([c]);
  });
  if (lines.length === 2) {
    const pick = (l) => l.sort((a, b) => a.x - b.x).map((c) => list.find((r) => r.id === c.id)).filter(Boolean);
    const a = pick(lines[0]), b = pick(lines[1]);
    // Was die Anordnung noch nicht kennt: Alarmanlage nach vorn, alles andere hinten an die zweite Zeile
    list.filter((r) => !a.includes(r) && !b.includes(r)).forEach((r) => (r.id === 'e-alarm' ? a.unshift(r) : b.push(r)));
    if (a.length && b.length) return [a, b];
  }
  const w = (r) => r.name.length * 8 + 60;   // ungefähre Breite: Schrift, Symbol und Abstände
  const total = list.reduce((n, r) => n + w(r), 0);
  let sum = 0, cut = 0;
  while (cut < list.length && sum + w(list[cut]) / 2 < total / 2) sum += w(list[cut++]);
  return [list.slice(0, cut), list.slice(cut)];
}

export function roomBar(D, cur = null, ctx = null) {
  const all = badgeItems(D);
  const badge = (r, fill = false) => `<a class="nav3d st-b${r.lights ? ' lit' : ''}${r.sp ? ' sp' : ''}${r.cls ? ` ${r.cls}` : ''}" href="${r.href}" aria-current="${r.slug && r.slug === cur ? 'page' : 'false'}"${r.lights ? ` title="${r.lights} Licht${r.lights === 1 ? '' : 'er'} an"` : ''}${fill ? ' style="height:100%;width:100%;justify-content:center;min-width:0;padding:0 6px;box-sizing:border-box;font-size:15px;border-radius:14px"' : ''}><span class="st-bi">${ico(r.icon, fill ? 20 : 15)}</span>${esc(r.name)}</a>`;
  // Beim Anordnen der Badges (Bearbeiten → Inhalt) zeigt die Karte das Raster, damit sich Reihenfolge und Auswahl ändern lassen
  if (ctx && innerEditing('start.raeume')) return innerGrid('start.raeume', Object.fromEntries(all.map((r) => [r.id, badge(r, true)])), ctx);
  const phone = ctx ? ctx.phone : isPhone();
  if (phone) return `<div class="st-bar">${all.map((r) => badge(r)).join('')}</div>`;
  // Tablet: eine Zeile, die man seitlich wischt. Eine eigene Anordnung bestimmt Reihenfolge (zeilenweise gelesen) und Auswahl.
  let list = all, order = null;
  if (hasCustomInner('start.raeume')) {
    order = [...innerLayout('start.raeume')].sort((a, b) => a.y - b.y || a.x - b.x);
    list = order.map((c) => all.find((r) => r.id === c.id)).filter(Boolean);
    // Neue eigene Ansichten und das Wetter erscheinen auch, wenn die gespeicherte Anordnung sie noch nicht kennt
    if (al0(all) && !order.some((c) => c.id === 'e-alarm')) list.unshift(al0(all));
    all.filter((r) => (r.id.startsWith('p-') || r.id === 'e-wetter') && !order.some((c) => c.id === r.id)).forEach((r) => list.push(r));
  }
  // Zwei Reihen nur auf der Startseite: auf den Raumseiten fehlte den Karten sonst der Platz. Die Größe passt fitRows an.
  const two = !!ctx && devicePrefs().rows === 2 && list.length > 1;
  const inner = two ? `<div class="st-two">${twoRows(list, order).map((l) => `<div class="st-line">${l.map((r) => badge(r)).join('')}</div>`).join('')}</div>` : list.map((r) => badge(r)).join('');
  // Pfeile für Maus und Touchpad (nur bei Geräten mit Maus sichtbar, siehe start.css)
  const arrow = (dir, label, d) => `<button type="button" class="nav3d st-arr ${dir}" data-rowarr="${dir}" aria-label="${label}" tabindex="-1"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`;
  return `<div class="st-rowwrap${two ? ' two' : ''}">${arrow('l', 'Räume nach links schieben', 'M15 18l-6-6 6-6')}<div class="st-bar row${two ? ' two' : ''}" data-rowbar role="navigation" aria-label="Räume">${inner}</div>${arrow('r', 'Räume nach rechts schieben', 'M9 18l6-6-6-6')}</div>`;
}

/** Zwei Reihen sollen ohne Wischen auf den Bildschirm passen: Schrift und Abstände so weit verkleinern, wie nötig.
 *  Unter 70 % wäre es nicht mehr lesbar, dann bleibt das Wischen. Gemessen wird nur, wenn sich Inhalt oder Breite ändern. */
const fitted = new WeakMap();
function fitRows(bar) {
  const key = `${bar.clientWidth}|${bar.textContent}`;
  const old = fitted.get(bar);
  let k = old?.key === key ? old.k : 1;
  bar.style.setProperty('--k', k);
  if (old?.key === key || !bar.clientWidth) return;
  while (k > 0.7 && bar.scrollWidth > bar.clientWidth + 1) { k = Math.round((k - 0.03) * 100) / 100; bar.style.setProperty('--k', k); }
  fitted.set(bar, { key, k });
}

/** Wischbare Raumleisten: Verlauf an der Seite, an der es weitergeht, und der geöffnete Raum ins Bild. Nach jedem Zeichnen aufgerufen. */
export function syncRoomBars(root) {
  root.querySelectorAll('[data-rowbar]').forEach((bar) => {
    if (bar.classList.contains('two')) fitRows(bar); else bar.style.removeProperty('--k');
    if (!bar.dataset.init) {
      bar.dataset.init = '1';
      // Mit der endgültigen Schrift noch einmal messen
      document.fonts?.ready.then(() => { fitted.delete(bar); if (bar.classList.contains('two')) fitRows(bar); fades(bar); });
      bar.addEventListener('scroll', () => fades(bar), { passive: true });
      // Mausrad am Rechner: senkrecht drehen schiebt die Leiste seitlich
      bar.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || bar.scrollWidth <= bar.clientWidth) return;
        e.preventDefault();
        bar.scrollLeft += e.deltaY;
      }, { passive: false });
      // Pfeile: um etwa drei Viertel der sichtbaren Breite weiter
      bar.parentElement?.querySelectorAll('[data-rowarr]').forEach((b) => b.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        bar.scrollBy({ left: (b.dataset.rowarr === 'l' ? -1 : 1) * bar.clientWidth * 0.75, behavior: 'smooth' });
      }));
      // Mit gedrückter Maustaste ziehen; wer zieht, soll dabei keinen Raum öffnen
      let drag = null, moved = false;
      bar.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        drag = { x: e.clientX, left: bar.scrollLeft }; moved = false;
      });
      window.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        if (!moved && Math.abs(dx) > 6) { moved = true; bar.classList.add('drag'); }
        if (moved) bar.scrollLeft = drag.left - dx;
      });
      window.addEventListener('pointerup', () => { drag = null; bar.classList.remove('drag'); });
      bar.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
      bar.addEventListener('dragstart', (e) => e.preventDefault());   // Links nicht als Datei wegziehen
      const cur = bar.querySelector('[aria-current="page"]');
      if (cur) bar.scrollLeft = Math.max(0, cur.offsetLeft - (bar.clientWidth - cur.offsetWidth) / 2);
    }
    fades(bar);
  });
}
function fades(bar) {
  const max = bar.scrollWidth - bar.clientWidth;
  const l = bar.scrollLeft > 4, r = max > 4 && bar.scrollLeft < max - 4;
  bar.classList.toggle('fl', l);
  bar.classList.toggle('fr', r);
  bar.parentElement?.classList.toggle('fl', l);
  bar.parentElement?.classList.toggle('fr', r);
}

/** Namen der Verbindungen, die gerade gestört sind. */
export const troubles = (U) => (U?.S?.conns || []).filter((c) => c.s !== 'ok' || (c.n === 'Home Assistant' && !U.wsOpen)).map((c) => c.n);

function raeume(S, D, U, ctx) {
  const bar = roomBar(D, null, ctx);
  if (!U?.noMenu) return bar;
  // Ohne Hauptmenü stehen hier fest am Rand: Menü von Home Assistant, zurück dorthin, Störungen und die Einstellungen
  const b = (href, label, icon, extra = '') => `<a class="nav3d st-side" href="${esc(href)}" aria-label="${label}" title="${label}"${extra}>${icon}</a>`;
  const back = S.system?.back_url;
  const bad = troubles(U);
  return `<div class="st-top">${haMenuBtn('st-side')}${back ? b(back, 'Zurück zum Home-Assistant-Dashboard', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>', ' target="_top"') : ''}${bar}${bad.length ? `<span class="pill st-bad" role="status">Gestört: ${esc(bad.join(', '))}</span>` : ''}${b('#/einstellungen', 'Einstellungen', ico('gear', 20))}</div>`;
}

function fluss(S, ctx) {
  const lvl = priceLevel(S);
  const pill = S.price?.now != null ? `<span class="pill" style="background:${lvl.bg};color:${lvl.color}">${fmt(S.price.now, 1)} ct</span>` : '';
  const head = `<div style="display:flex;align-items:center;gap:8px"><span class="lbl">Energiefluss · jetzt</span>${pill}</div>`;
  const W = Math.max(160, ctx.w - 24), H = Math.max(100, ctx.h - 20 - 22 - 6);
  return card('st-flow', `${head}<div style="flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center"><div style="width:${W}px;height:${H}px;position:relative">${flowGridHtml(S, W, H, flowNodes(W, H, 'start'))}</div></div>`, 'display:flex;flex-direction:column;gap:6px;padding:10px 12px');
}

function status(D, ctx = {}) {
  const c = D.counts;
  const t = (icon, n, label, color, warn, href = '#/start') => `<a class="st-stat${warn ? ' warn' : ''}" href="${href}" style="--c:${color};flex:1 1 0;height:100%"><span class="st-sico">${ico(icon, 18)}</span><span class="st-st"><b class="num">${n}</b><span class="k">${label}</span></span></a>`;
  const tiles = [
    t('bulb', c.lights, c.lights === 1 ? 'Licht an' : 'Lichter an', '#F5B73B', false, '#/liste/lichter'),
    t('blind', c.covers, c.covers === 1 ? 'Rollo offen' : 'Rollos offen', '#5AA9FF', false, '#/liste/rollos'),
    t('shield', c.unsafe, 'unsicher', '#F5B73B', c.unsafe > 0, '#/liste/sicherheit'),
    t('battery', c.batteries, 'Batterien schwach', '#EF5350', c.batteries > 0, '#/liste/batterien'),
  ];
  const own = innerGrid('start.status', Object.fromEntries(tiles.map((h, i) => [`s${i}`, h.replace('style="', 'style="min-height:0;')])), ctx);
  if (own) return card('st-custom', own, 'display:flex;flex-direction:column;padding:8px');
  return card('st-status', tiles.join('').replaceAll(';flex:1 1 0;height:100%', ''));
}

/** Kleine Karte mit allen Personen. Ein Klick öffnet die Vollbildkarte. */
function karte(D) {
  if (!D.persons.length) return '';
  const who = D.persons.map((p) => `<span class="st-mw" style="--c:${esc(p.color)}"><b><i class="st-kd"></i><span>${esc(String(p.name).split(' ')[0])}</span></b><span class="k">${esc(p.state)}</span></span>`).join('');
  return card('st-map',
    `<div class="st-mapbox st-mapmini" data-keep data-map="mini"></div>
<a class="st-maplink" href="#/karte/alle" aria-label="Karte mit allen Standorten vergrößern"></a>
<div class="st-maplbl">${who}</div>`,
    'position:relative;overflow:hidden;padding:0');
}

/** Vollbildkarte: verschieben und zoomen mit Finger, Maus oder den Knöpfen. */
export function kartePageHtml(id, S) {
  const D = homeData(S);
  const cur = D.persons.find((x) => x.id === id) || { id: 'alle' };
  const all = `<a class="nav3d st-kc" href="#/karte/alle" aria-current="${cur.id === 'alle' ? 'page' : 'false'}">Alle</a>`;
  const chips = all + D.persons.map((q) => `<a class="nav3d st-kc" href="#/karte/${esc(q.id)}" aria-current="${q.id === cur.id ? 'page' : 'false'}" style="--c:${esc(q.color)}"><i class="st-kd"></i>${esc(q.name)}<span class="st-ks">${esc(q.state)}</span></a>`).join('');
  const btn = (act, label, svg) => `<button class="nav3d" data-act="map:${act}" aria-label="${label}">${svg}</button>`;
  const sv = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  return `<main class="st-kmain"><div class="st-fullmap" data-keep data-map="full" data-focus="${esc(cur.id)}"></div>
<div class="st-kui"><a class="nav3d st-kback" href="#/start"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Start</a>
<div class="st-kchips">${chips}</div>
<div class="st-kzoom">${btn('in', 'Vergrößern', sv('M12 5v14M5 12h14'))}${btn('out', 'Verkleinern', sv('M5 12h14'))}${btn('home', 'Zentrieren', sv('M12 3v3M12 18v3M3 12h3M18 12h3M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'))}${btn('all', 'Alle zeigen', sv('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5'))}</div></div></main>`;
}

const CARDS = {
  personen: (S, D, H, U, ctx) => personen(D, ctx),
  vertretung: (S, D, H, U, ctx) => vertretung(D, ctx),
  uhr: (S, D, H, U, ctx) => uhr(D, ctx),
  raeume: (S, D, H, U, ctx) => raeume(S, D, U, ctx),
  fluss: (S, D, H, U, ctx) => fluss(S, ctx),
  status: (S, D, H, U, ctx) => status(D, ctx),
  preis: (S, D, H, U, ctx) => priceChartCard(S, H, U, { ...ctx, compact: true }),
  kalender: (S, D, H, U, ctx) => kalenderCard(D, ctx, card),
  // Aus Energie · Planen, auf der Startseite über „+ Karte“ zuschaltbar
  hinweise: (S, D, H, U, ctx) => hinweiseCard(S, ctx),
  fenster: (S, D, H, U, ctx) => fensterCard(S, ctx),
  karte: (S, D) => karte(D),
  wetter: (S, D, H, U, ctx) => wetterCard(S, ctx),
};

export function startHtml(S, H, U, profile = 'tablet') {
  const D = homeData(S);
  const cards = layoutFor(profile, 'start');
  const grid = gridHtml(profile, cards, (id, ctx) => (CARDS[id] ? CARDS[id](S, D, H, U, ctx) : ''));
  const badge = D.demo ? '<div class="st-demo">Vorschau mit Beispieldaten für Personen, Räume, Status, Termine und Karten</div>' : '';
  return badge + grid;
}

/** Lichter mit mehr als Ein/Aus (dimmen, Farbe, Effekte) bekommen ein Popup. */
export const hasPopup = (l) => !!(l.can && (l.can.bri || l.can.color || l.can.ct || l.can.fx));

/** Schalten in der Listenseite. Mit Beispieldaten ändert sich nur die Vorschau, echte Steuerung folgt mit der Raum-Strategie. */
export function listAction(ui, S, id, ds, draw = () => {}) {
  const D = homeData(S);
  const op = ds.do;
  if (!D.demo) {
    sendAction(ui, D, id, op, ds.room);
    // Licht sofort umschalten. Kommt die Rückmeldung nicht, gilt nach 4 s wieder der echte Stand.
    const want = op !== 'toggle' ? false : null;
    const hit = D.lights.filter((l) => (op === 'toggle' ? l.id === id : l.on && (op === 'alloff' || (op === 'roomoff' && l.room === ds.room))));
    hit.forEach((l) => { l.on = want ?? !l.on; });
    if (hit.length) setTimeout(() => { const now = homeData(ui.S).lights; const back = hit.filter((l) => now.includes(l)); back.forEach((l) => { l.on = !l.on; }); if (back.length) draw(); }, 4000);
    return;
  }
  if (op === 'alloff') D.lights.forEach((l) => { l.on = false; });
  else if (op === 'roomoff') D.lights.filter((l) => l.room === ds.room).forEach((l) => { l.on = false; });
  else if (op === 'allclose') D.covers.forEach((c) => { c.pos = 0; });
  else if (op === 'allopen') D.covers.forEach((c) => { c.pos = 100; });
  else {
    const l = D.lights.find((x) => x.id === id);
    const c = D.covers.find((x) => x.id === id);
    const au = (D.automations || []).find((x) => x.id === id);
    if (au && op === 'toggle') au.on = !au.on;
    if (au && op === 'trigger') au.last = new Date().toISOString();
    if (l && op === 'toggle') l.on = !l.on;
    if (c && op === 'open') c.pos = 100;
    if (c && op === 'close') c.pos = 0;
  }
}

/** Änderungs-Hinweis quittieren (Demo: nur ausblenden). */
export async function schoolAck(ui, S) {
  const D = homeData(S);
  if (D.demo) { D.school.changed = false; return; }
  try { await fetch(ui.api('api/home/school/ack'), { method: 'POST' }); } catch (e) { console.warn('Quittieren nicht möglich', e); }
}

/** Echte Daten: der Server schaltet nur freigegebene Lichter und Rollos, der neue Stand kommt über die Verbindung zurück. */
async function sendAction(ui, D, id, op, room = '') {
  const body = op === 'alloff' ? { do: 'off', ids: D.lights.filter((l) => l.on).map((l) => l.id) }
    : op === 'roomoff' ? { do: 'off', ids: D.lights.filter((l) => l.on && l.room === room).map((l) => l.id) }
    : op === 'allclose' ? { do: 'close', ids: D.covers.filter((c) => c.pos > 0 && !c.group).map((c) => c.id) }
    : op === 'allopen' ? { do: 'open', ids: D.covers.filter((c) => c.pos < 100 && !c.group).map((c) => c.id) }
      : { do: op, ids: [id] };
  if (!body.ids.length) return;
  try {
    const r = await fetch(ui.api('api/home/action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) console.warn('Schalten nicht möglich:', (await r.json().catch(() => ({}))).detail || r.status);
  } catch (e) { console.warn('Schalten nicht möglich', e); }
}

function listCol(label, list, tone, tile) {
  return `<section class="card st-lcol" style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px"><div style="display:flex;align-items:center;gap:8px"><span class="lbl">${label}</span><span class="pill" style="background:${tone};color:var(--text)">${list.length}</span></div><div class="st-tiles">${list.map(tile).join('') || '<span class="k">Keine</span>'}</div></section>`;
}

/** Kopfzeile fest, darunter die Karten der Seite im Layout-Raster (Seite "liste-<art>", im Layout-Editor änderbar). */
function listShell(page, profile, title, summary, demo, bulk, parts) {
  const phone = profile === 'phone';
  const head = `<div class="st-lhead" style="display:flex;align-items:center;gap:12px;flex:none;min-height:36px"><a class="nav3d" href="#/start" style="height:36px;padding:0 12px 0 8px;border-radius:12px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Start</a><b style="font-size:20px">${title}</b><span class="k">${summary}</span>${demo ? '<span class="k" style="opacity:.7">· Beispieldaten</span>' : ''}${bulk}</div>`;
  const grid = gridHtml(profile, layoutFor(profile, page), (id) => parts[id] || '', { inner: true });
  return `<main class="st-lmain" style="flex:${phone ? '0 0 auto' : '1'};display:flex;flex-direction:column;gap:${phone ? 12 : 14}px;padding:${phone ? 12 : 14}px;min-height:0">${head}${grid}</main>`;
}

/** Nur lesende Listen: Sicherheit (Fenster, Türen, Schlösser, Tore) und Batterien. */
function listeInfoHtml(kind, S, profile) {
  const D = homeData(S);
  const roomName = (slug) => D.rooms.find((r) => r.slug === slug)?.name || slug;
  const byRoom = (a, b) => roomName(a.room).localeCompare(roomName(b.room), 'de') || a.name.localeCompare(b.name, 'de');
  if (kind === 'sicherheit') {
    const A = D.contacts.filter((x) => x.open).sort(byRoom), B = D.contacts.filter((x) => !x.open).sort(byRoom);
    const tile = (x) => {
      const lock = x.type === 'lock';
      const txt = x.open ? (lock ? 'Entriegelt' : 'Offen') : (lock ? 'Verriegelt' : 'Zu');
      const pill = x.open ? 'background:rgba(245,183,59,.25);color:#F5B73B' : 'background:rgba(61,214,140,.18);color:#3DD68C';
      return `<div class="st-t${x.open ? ' on' : ''}"${x.id.startsWith('binary_sensor.') ? snAttr([x.id], `${x.name} · ${roomName(x.room)}`) : ` data-act="ent:${esc(x.id)}" style="cursor:pointer"`}><span class="st-ti${x.open ? ' warn' : ''}">${ico(x.type === 'door' ? 'door' : x.type, 16)}</span><span class="st-tt"><b>${esc(x.name)}</b><span class="k">${esc(roomName(x.room))}</span></span><span class="pill" style="${pill}">${txt}</span></div>`;
    };
    return listShell('liste-sicherheit', profile, 'Sicherheit', `${A.length} unsicher · ${B.length} sicher`, D.demo, '', { unsicher: listCol('Unsicher', A, 'rgba(245,183,59,.28)', tile), sicher: listCol('Sicher', B, 'var(--tile)', tile) });
  }
  const low = D.battery_low ?? 20;
  const asc = (a, b) => a.pct - b.pct || byRoom(a, b);
  const A = D.batteries.filter((x) => x.pct <= low).sort(asc), B = D.batteries.filter((x) => x.pct > low).sort(asc);
  const tile = (x) => {
    const weak = x.pct <= low;
    const c = weak ? '#EF5350' : x.pct <= 40 ? '#F5B73B' : '#3DD68C';
    return `<div class="st-t${weak ? ' on' : ''}"${snAttr([x.id], `${x.name} · ${roomName(x.room)}`)}><span class="st-ti${weak ? ' bad' : ''}">${ico('battery', 16)}</span><span class="st-tt"><b>${esc(x.name)}</b><span class="k">${esc(roomName(x.room))}</span></span><span class="st-bat"><b class="num" style="color:${c}">${x.pct} %</b><i style="--p:${x.pct}%;--c:${c}"></i></span></div>`;
  };
  return listShell('liste-batterien', profile, 'Batterien', `${A.length} schwach (bis ${low} %) · ${B.length} ok`, D.demo, '', { schwach: listCol('Schwach', A, 'rgba(239,83,80,.30)', tile), ok: listCol('Ok', B, 'var(--tile)', tile) });
}

/** Seite mit allen Lichtern bzw. Rollos, getrennt nach An/Aus bzw. Offen/Geschlossen. */
export function listeHtml(kind, S, profile = 'tablet', ui = null) {
  if (kind === 'sicherheit' || kind === 'batterien') return listeInfoHtml(kind, S, profile);
  const D = homeData(S);
  const isL = kind !== 'rollos';
  const groups = isL ? [] : D.covers.filter((x) => x.group);
  const items = isL ? D.lights : D.covers.filter((x) => !x.group);
  const roomName = (slug) => D.rooms.find((r) => r.slug === slug)?.name || slug;
  const isOn = (x) => (isL ? x.on : x.pos > 0);
  const sort = (a, b) => roomName(a.room).localeCompare(roomName(b.room), 'de') || a.name.localeCompare(b.name, 'de');
  const A = items.filter(isOn).sort(sort);
  const B = items.filter((x) => !isOn(x)).sort(sort);
  const lblA = isL ? 'An' : 'Offen', lblB = isL ? 'Aus' : 'Geschlossen';
  const tile = (x) => {
    const on = isOn(x);
    const pct = !isL && on && x.pos < 100 ? ` · ${x.pos} %` : isL && on && x.bri && x.bri < 100 ? ` · ${x.bri} %` : '';
    // Rollos heißen oft gleich (z. B. „Rollladen“): der Raum steht vorn, der Name darunter
    const head = `<span class="st-ti${on ? ' on' : ''}${isL ? '' : ' cv'}">${ico(isL ? 'bulb' : 'blind', 16)}</span><span class="st-tt">${isL ? `<b>${esc(x.name)}</b><span class="k">${esc(roomName(x.room))}${pct}</span>` : `<b>${esc(roomName(x.room))}</b><span class="k">${esc(x.name)}${pct}</span>`}</span>`;
    const ctl = isL
      ? `<button class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(x.name)}" data-act="lst:${x.id}" data-do="toggle"></button>`
      : `<span class="st-cb"><button class="nav3d" aria-label="Öffnen" data-act="lst:${x.id}" data-do="open" ${x.pos >= 100 ? 'disabled' : ''}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button><button class="nav3d" aria-label="Schließen" data-act="lst:${x.id}" data-do="close" ${x.pos <= 0 ? 'disabled' : ''}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button></span>`;
    const pop = isL ? (hasPopup(x) ? `lt:${esc(x.id)}` : `ent:${esc(x.id)}`) : `cv:${esc(x.id)}`;
    return `<div class="st-t${on ? ' on' : ''}"${pop ? ` data-act="${pop}" style="cursor:pointer"` : ''}>${head}${ctl}</div>`;
  };
  const bulk = isL
    ? `<button class="nav3d" data-act="lst:all" data-do="alloff" ${A.length ? '' : 'disabled'} style="height:36px;padding:0 14px;border-radius:12px;margin-left:auto">Alle ausschalten</button>`
    : `<button class="nav3d" data-act="lst:all" data-do="allopen" ${B.length ? '' : 'disabled'} style="height:36px;padding:0 14px;border-radius:12px;margin-left:auto">Alle öffnen</button><button class="nav3d" data-act="lst:all" data-do="allclose" ${A.length ? '' : 'disabled'} style="height:36px;padding:0 14px;border-radius:12px">Alle schließen</button>`;
  const arrow = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const gtile = (g) => `<div class="st-t${g.pos > 0 ? ' on' : ''}" data-act="cv:${esc(g.id)}" style="flex:1 1 260px;min-width:0;cursor:pointer"><span class="st-ti${g.pos > 0 ? ' on' : ''} cv">${ico('blind', 16)}</span><span class="st-tt"><b>${esc(g.name)}</b><span class="k">${g.members ? `${g.members} Rollos · ` : ''}${g.pos > 0 ? (g.pos < 100 ? `${g.pos} % offen` : 'offen') : 'geschlossen'}</span></span><span class="st-cb"><button class="nav3d" aria-label="Öffnen" data-act="lst:${g.id}" data-do="open" ${g.pos >= 100 ? 'disabled' : ''}>${arrow('M6 15l6-6 6 6')}</button><button class="nav3d" aria-label="Schließen" data-act="lst:${g.id}" data-do="close" ${g.pos <= 0 ? 'disabled' : ''}>${arrow('M6 9l6 6 6-6')}</button></span></div>`;
  const top = groups.length ? `<section class="card st-lgroups" style="flex:1 1 0;min-height:0;overflow:auto;display:flex;flex-wrap:wrap;align-content:flex-start;gap:10px;padding:10px">${groups.sort((a, b) => a.name.localeCompare(b.name, 'de')).map(gtile).join('')}</section>` : '';
  const colA = listCol(lblA, A, isL ? 'rgba(245,183,59,.28)' : 'rgba(90,169,255,.28)', tile), colB = listCol(lblB, B, 'var(--tile)', tile);
  return listShell(isL ? 'liste-lichter' : 'liste-rollos', profile, isL ? 'Lichter' : 'Rollos', `${A.length} ${lblA.toLowerCase()} · ${B.length} ${lblB.toLowerCase()}`, D.demo, bulk,
    isL ? { an: colA, aus: colB } : { gruppen: top, offen: colA, zu: colB, steuerung: sonneCard(D, ui) });
}
