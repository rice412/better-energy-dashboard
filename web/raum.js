import { esc, fmt, snAttr } from './util.js';
import { layoutFor, gridHtml, setFireplaceRoom, setDeviceRooms, setGateRooms, setAutoRooms } from './layout.js';
import { ico, card, homeData, roomBar, hasPopup, listAction } from './start.js';
import { geraeteCard } from './geraete.js';
import { torCard } from './tor.js';
import { innerGrid } from './inner.js';
import { zMin, zNum } from './ziel.js';

// Raumseite: Klima, Lichter, Rollos, Geräte (Fernseher, Schalter …) und (im Wohnzimmer) der Kamin samt Kaminsteuerung.
// Die Karten liegen im Layout-Raster (Seite "raum") und sind im Layout-Editor änderbar.

const num = (v, d = 1) => (v == null ? '–' : fmt(v, d));
const arrow = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const BTN = 'height:38px;border-radius:12px;justify-content:center;padding:0 12px';

/** Kopfzeile einer Karte: Icon, Titel, rechts beliebiger Inhalt. */
const head = (icon, title, right = '') => `<div class="rm-h"><span class="rm-hi">${ico(icon, 18)}</span><span class="lbl" style="font-size:12px">${esc(title)}</span><span style="margin-left:auto;display:flex;align-items:center;gap:8px">${right}</span></div>`;

function klima(D, room, ui, ctx = {}) {
  const cs = D.contacts.filter((c) => c.room === room.slug && c.type !== 'lock');
  const open = cs.filter((c) => c.open);
  const chip = (icon, txt, cls = '') => `<span class="rm-chip ${cls}">${ico(icon, 14)}${esc(txt)}</span>`;
  const big = (icon, v, unit, label, ids) => `<div class="rm-big"${snAttr(ids, `${label} ${room.name}`)}><span class="rm-bi">${ico(icon, 22)}</span><span><b class="num">${v}</b><span class="rm-unit">${unit}</span><span class="k" style="display:block">${label}</span></span></div>`;
  const wnd = cs.length ? (open.length ? chip('window', `${open.length} offen`, 'warn') : chip('check', 'Alles zu', 'ok')) : '';
  const bats = D.batteries.filter((b) => b.room === room.slug && b.pct <= D.battery_low);
  const bat = bats.length ? chip('battery', `${bats.length} Batterie schwach`, 'warn') : '';
  const lights = D.lights.filter((l) => l.room === room.slug && l.on).length;
  const parts = {
    kopf: head(room.icon || 'house', room.name),
    temp: big('thermo', num(room.temp), ' °C', 'Temperatur', room.temp_ids),
    hum: room.hum != null ? big('drop', num(room.hum, 0), ' %', 'Luftfeuchte', room.hum_ids) : '',
    chips: `<div class="rm-chips">${wnd}${chip('bulb', lights ? `${lights} Licht${lights === 1 ? '' : 'er'} an` : 'Lichter aus', lights ? 'lit' : '')}${bat}</div>`,
  };
  const own = innerGrid(`raum-${room.slug}.klima`, parts, ctx);
  return card('rm-card', own || `${parts.kopf}
<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;margin-top:2px">${parts.temp}${parts.hum}</div>${parts.chips}`, 'display:flex;flex-direction:column;gap:10px;padding:12px 16px');
}

function lichter(D, room, ui, ctx = {}) {
  const list = D.lights.filter((l) => l.room === room.slug).sort((a, b) => b.on - a.on || a.name.localeCompare(b.name, 'de'));
  const any = list.some((l) => l.on);
  const rows = list.map((x) => `<div class="st-t${x.on ? ' on' : ''}"${hasPopup(x) ? ` data-act="lt:${esc(x.id)}" style="cursor:pointer"` : ` data-act="ent:${esc(x.id)}" style="cursor:pointer"`}><span class="st-ti${x.on ? ' on' : ''}">${ico('bulb', 16)}</span><span class="st-tt"><b>${esc(x.name)}</b>${x.on && x.bri && x.bri < 100 ? `<span class="k">${x.bri} %</span>` : ''}</span><button class="st-sw${x.on ? ' on' : ''}" role="switch" aria-checked="${x.on}" aria-label="${esc(x.name)}" data-act="lst:${esc(x.id)}" data-do="toggle"></button></div>`).join('');
  const off = list.length > 1 ? `<button class="nav3d" data-act="lst:all" data-do="roomoff" data-room="${esc(room.slug)}" ${any ? '' : 'disabled'} style="height:30px;padding:0 10px;border-radius:10px;font-size:12px">Alle aus</button>` : '';
  const parts = { kopf: head('bulb', 'Lichter', off), liste: `<div class="rm-list">${rows || '<span class="k">Keine Lichter in diesem Raum</span>'}</div>` };
  const own = innerGrid(`raum-${room.slug}.lichter`, parts, ctx);
  return card('rm-card', own || `${parts.kopf}${parts.liste}`, 'display:flex;flex-direction:column;gap:8px;padding:12px 16px');
}

function rollos(D, room, ui, ctx = {}) {
  const list = D.covers.filter((c) => c.room === room.slug && !c.group).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const rows = list.map((x) => `<div class="st-t${x.pos > 0 ? ' on' : ''}" data-act="cv:${esc(x.id)}" style="cursor:pointer"><span class="st-ti${x.pos > 0 ? ' on' : ''} cv">${ico('blind', 16)}</span><span class="st-tt"><b>${esc(x.name)}</b><span class="k">${x.pos <= 0 ? 'geschlossen' : x.pos >= 100 ? 'offen' : `${x.pos} % offen`}</span></span><span class="st-cb"><button class="nav3d" aria-label="Öffnen" data-act="lst:${esc(x.id)}" data-do="open" ${x.pos >= 100 ? 'disabled' : ''}>${arrow('M6 15l6-6 6 6')}</button><button class="nav3d" aria-label="Schließen" data-act="lst:${esc(x.id)}" data-do="close" ${x.pos <= 0 ? 'disabled' : ''}>${arrow('M6 9l6 6 6-6')}</button></span></div>`).join('');
  const parts = { kopf: head('blind', 'Rollos'), liste: `<div class="rm-list">${rows || '<span class="k">Keine Rollos in diesem Raum</span>'}</div>` };
  const own = innerGrid(`raum-${room.slug}.rollos`, parts, ctx);
  return card('rm-card', own || `${parts.kopf}${parts.liste}`, 'display:flex;flex-direction:column;gap:8px;padding:12px 16px');
}

// --- Automationen ------------------------------------------------------------------------

const ARM_MS = 4000;          // so lange wartet „Ausführen“ auf den zweiten Tipp
const armed = new Map();      // id -> Zeitpunkt des ersten Tipps

/** „vor 5 Min.“, „vor 3 Std.“, „vor 2 Tagen“, ältere mit Datum. */
function ago(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  if (s < 7 * 86400) { const d = Math.floor(s / 86400); return `vor ${d} Tag${d === 1 ? '' : 'en'}`; }
  return `am ${new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: s > 300 * 86400 ? '2-digit' : undefined })}`;
}

/** Ausführen braucht zwei Tipps: der erste fragt „Sicher?“, der zweite innerhalb von 4 s führt aus. */
export function autoRun(ui, S, id) {
  const t = armed.get(id);
  if (t && Date.now() - t < ARM_MS) { armed.delete(id); listAction(ui, S, id, { do: 'trigger' }); return; }
  armed.set(id, Date.now());
}

function automationen(D, room, ui, ctx = {}) {
  const list = (D.automations || []).filter((a) => a.room === room.slug)
    .sort((a, b) => b.on - a.on || String(b.last).localeCompare(String(a.last)) || a.name.localeCompare(b.name, 'de'));
  const rows = list.map((x) => {
    const sure = armed.has(x.id) && Date.now() - armed.get(x.id) < ARM_MS;
    const sub = !x.available ? 'Nicht verfügbar' : x.running ? 'Läuft gerade' : x.last ? `Zuletzt ${ago(x.last)}` : 'Noch nie ausgelöst';
    return `<div class="st-t${x.on ? ' on' : ''}${x.available ? '' : ' au-na'}" data-act="ent:${esc(x.id)}" style="cursor:pointer"><span class="st-ti${x.running ? ' on' : ''}">${ico('robot', 16)}</span><span class="st-tt"><b>${esc(x.name)}</b><span class="k">${x.available && !x.on ? 'Aus · ' : ''}${sub}</span></span>`
      + `<button class="nav3d au-run${sure ? ' sure' : ''}" data-act="au:${esc(x.id)}" aria-label="${sure ? 'Wirklich ausführen' : 'Ausführen'}: ${esc(x.name)}" title="Aktionen jetzt ausführen"${x.available ? '' : ' disabled'}>${sure ? 'Sicher?' : ico('play', 14)}</button>`
      + `<button class="st-sw${x.on ? ' on' : ''}" role="switch" aria-checked="${x.on}" aria-label="${esc(x.name)} aktiv" data-act="lst:${esc(x.id)}" data-do="toggle"${x.available ? '' : ' disabled'}></button></div>`;
  }).join('');
  const count = list.length ? `<span class="k" style="font-size:12px">${list.filter((a) => a.on).length} von ${list.length} aktiv</span>` : '';
  const parts = { kopf: head('robot', 'Automationen', count), liste: `<div class="rm-list">${rows || '<span class="k">Keine Automationen in diesem Raum</span>'}</div>` };
  const own = innerGrid(`raum-${room.slug}.automationen`, parts, ctx);
  return card('rm-card', own || `${parts.kopf}${parts.liste}`, 'display:flex;flex-direction:column;gap:8px;padding:12px 16px');
}

// --- Kamin -------------------------------------------------------------------------------

/** Anzeige des Ofenzustands: Home Assistant liefert den Text des Ofens, sonst Ein/Aus. */
const fpStatus = (f) => (!f.available ? 'Nicht erreichbar' : f.state || (f.on ? 'Ein' : 'Aus'));

function stepper(key, spec, unit, label, dis, ist = null) {
  if (!spec) return '';
  const lo = spec.v <= spec.min, hi = spec.v >= spec.max;
  return `<div class="rm-row"><span class="rm-rl">${label}</span><span class="rm-step"><button class="nav3d" data-act="fp:${key}" data-dir="-1" aria-label="${esc(label)} senken" ${dis || lo ? 'disabled' : ''}>−</button><b ${zNum(zMin(ist, spec.v))}>${num(spec.v, spec.step < 1 ? 1 : 0)}<span class="rm-unit">${unit}</span></b><button class="nav3d" data-act="fp:${key}" data-dir="1" aria-label="${esc(label)} erhöhen" ${dis || hi ? 'disabled' : ''}>+</button></span></div>`;
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];

function kamin(S, D, ui, room, ctx = {}) {
  const f = D.fireplace;
  if (!f) return '';
  const dis = !f.available;
  const err = ui?.fpErr && Date.now() - ui.fpErr.at < 8000 ? `<div class="rm-err" role="alert">${esc(ui.fpErr.text)}</div>` : '';
  const glow = f.on ? ' burning' : '';
  const lvl = f.level;
  const levels = lvl ? Array.from({ length: Math.max(0, Math.min(5, lvl.max - lvl.min + 1)) }, (_, i) => lvl.min + i) : [];
  const levelRow = levels.length ? `<div class="rm-row"><span class="rm-rl">Heizstufe</span><span class="rm-seg">${levels.map((n) => `<button class="nav3d" data-act="fp:level" data-val="${n}" aria-pressed="${n === lvl.v}" ${dis ? 'disabled' : ''}>${ROMAN[n] || n}</button>`).join('')}</span></div>` : '';
  const fid = f.ids || {};
  const metric = (icon, v, unit, label, id) => (v == null ? '' : `<div class="rm-m"${snAttr(id ? [id] : [], label)}><span class="rm-mi">${ico(icon, 16)}</span><span><b class="num">${v}</b><span class="rm-unit">${unit}</span><span class="k" style="display:block">${label}</span></span></div>`);
  const pel = f.pellets == null ? '' : `<div class="rm-pel"${snAttr(fid.pellets ? [fid.pellets] : [], 'Pellets')}><div class="rm-pelh"><span class="k">${ico('hopper', 12)} Pellets</span><b class="num">${num(f.pellets, 0)} %</b></div><div class="rm-bar"><i style="width:${Math.max(0, Math.min(100, f.pellets))}%;${f.pellets < 15 ? 'background:#EF5350' : ''}"></i></div></div>`;
  const auto = kaminAuto(f) ? kaminCtlButton(f) : '';
  const parts = {
    kopf: `<div class="rm-fphead"><span class="rm-fire${glow}">${ico('fireplace', 36)}</span><span style="min-width:0;flex:1 1 auto"><b style="font-size:20px">${esc(f.name)}</b><span class="rm-state${glow}">${esc(fpStatus(f))}</span></span><button class="nav3d rm-pw${glow}" data-act="fp:power" data-val="${f.on ? 0 : 1}" ${dis ? 'disabled' : ''} style="${BTN};height:44px;gap:6px;flex:none">${ico('power', 16)}${f.on ? 'Aus' : 'Ein'}</button></div>${err}`,
    stufe: levelRow,
    soll: stepper('target', f.target, ' °C', 'Solltemperatur', dis, dis ? null : f.temp),
    werte: `<div class="rm-ms">${metric('thermo', num(f.temp), ' °C', 'Raum', fid.sensor || fid.temp)}${metric('flame', num(f.smoke, 0), ' °C', 'Rauchgas', fid.smoke)}${metric('gauge', num(f.power_kw, 1), ' kW', 'Leistung', fid.power_kw)}</div>`,
    pellets: pel,
    steuerung: auto,
  };
  const own = innerGrid(`raum-${room.slug}.kamin`, parts, ctx);
  return card(`rm-card rm-fp${glow}`, own || Object.values(parts).join('\n'), 'display:flex;flex-direction:column;gap:8px;padding:12px 16px;overflow-y:auto');
}

/** 24-Stunden-Leiste mit dem Zeitfenster der Kaminsteuerung. */
function windowBar(f) {
  const min = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const a = min(f.start), b = min(f.end);
  const seg = a <= b
    ? `<i style="left:${(a / 1440) * 100}%;width:${((b - a) / 1440) * 100}%"></i>`
    : `<i style="left:0;width:${(b / 1440) * 100}%"></i><i style="left:${(a / 1440) * 100}%;width:${((1440 - a) / 1440) * 100}%"></i>`;
  return `<div class="rm-win"><div class="rm-wb">${seg}</div><div class="rm-wl"><span>0</span><span>6</span><span>12</span><span>18</span><span>24 Uhr</span></div></div>`;
}

/** Knopf in der Kamin-Karte: Zusammenfassung der Kaminsteuerung, öffnet das Popup mit allen Einstellungen. */
function kaminCtlButton(f) {
  const on = f.auto ? f.auto.on : true;
  const bits = [];
  if (f.auto) bits.push(on ? 'An' : 'Aus');
  if (f.start != null && f.end != null) bits.push(`${f.start}–${f.end} Uhr`);
  if (f.temp_on && f.temp_off) bits.push(`${num(f.temp_on.v)}–${num(f.temp_off.v)} °C`);
  return `<button class="nav3d rm-fpctl${f.auto && !on ? ' off' : ''}" data-act="fpo:open" aria-haspopup="dialog" aria-label="Kaminsteuerung öffnen">${ico('clock', 16)}<span><b>Kaminsteuerung</b><span class="k">${esc(bits.join(' · '))}</span></span><span class="rm-chev" aria-hidden="true">›</span></button>`;
}

/** Popup mit der Kaminsteuerung. Liegt in der Seite, damit Live-Werte und alle Bedienelemente wie bisher funktionieren. */
function kaminPopup(f) {
  const body = kaminAuto(f);
  if (!body) return '';
  return `<div class="cv-back rm-fpback" data-act="fpo:bg"><div class="cv-pop card rm-fppop" role="dialog" aria-modal="true" aria-label="Kaminsteuerung">
<div class="cv-head"><button class="nav3d cv-x" data-act="fpo:close" aria-label="Fenster schließen"><span aria-hidden="true" style="font-size:18px">✕</span></button><span class="cv-title"><span class="k">${esc(f.name)}</span><b>Kaminsteuerung</b></span></div>${body}</div></div>`;
}

/** Inhalt der Kaminsteuerung (im Popup). */
function kaminAuto(f) {
  if (!f.auto && !f.start && !f.temp_on && !f.temp_off) return '';
  const on = f.auto ? f.auto.on : null;
  const sw = f.auto ? `<button class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="Kaminsteuerung" data-act="fp:auto" data-val="${on ? 0 : 1}"></button>` : '';
  const time = (key, label, v) => (v == null ? '' : `<label class="rm-time"><span class="k">${label}</span><input type="time" value="${esc(v)}" data-fptime="${key}" aria-label="${label}"></label>`);
  const times = f.start != null || f.end != null ? `<div class="rm-times">${time('start', 'Start', f.start)}${time('end', 'Ende', f.end)}</div>${f.start != null && f.end != null ? windowBar(f) : ''}` : '';
  const dis = f.auto && !on ? 'dim' : '';
  return `<div class="rm-sec">${head('clock', 'Kaminsteuerung', sw)}
<div class="rm-auto ${dis}">${times}${stepper('temp_on', f.temp_on, ' °C', 'Einschalten unter', false, f.temp)}${stepper('temp_off', f.temp_off, ' °C', 'Ausschalten über', false, f.temp)}${f.temp_on && f.temp_off ? tempBar(f) : ''}</div></div>`;
}

/** Temperaturleiste: wo liegt die Raumtemperatur zu den beiden Schaltgrenzen. */
function tempBar(f) {
  const on = f.temp_on.v, off = f.temp_off.v, t = f.temp;
  const lo = Math.floor(Math.min(on, t ?? on) - 2), hi = Math.ceil(Math.max(off, t ?? off) + 2);
  const pos = (v) => `${Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100))}%`;
  const inWin = f.start != null && f.end != null ? (() => {
    const d = new Date(); const m = d.getHours() * 60 + d.getMinutes();
    const mm = (x) => { const [h, k] = x.split(':').map(Number); return h * 60 + k; };
    const a = mm(f.start), b = mm(f.end);
    return a <= b ? m >= a && m < b : m >= a || m < b;
  })() : true;
  let msg = 'Bleibt, wie er ist';
  if (t == null) msg = 'Keine Raumtemperatur';
  else if (!inWin) msg = 'Außerhalb des Zeitfensters: aus';
  else if (t < on) msg = 'Zu kalt: Kamin soll laufen';
  else if (t > off) msg = 'Warm genug: Kamin aus';
  return `<div class="rm-tb"><div class="rm-tbt"><i class="a" style="left:0;width:${pos(on)}"></i><i class="b" style="left:${pos(off)};right:0"></i>${t == null ? '' : `<b style="left:${pos(t)}"></b>`}</div>
<div class="rm-tbl"><span>${lo} °</span><span>${t == null ? '' : `jetzt ${num(t)} °C`}</span><span>${hi} °</span></div><div class="rm-tbm">${esc(msg)}</div></div>`;
}

const CARDS = { klima, lichter, rollos, kamin, geraete: geraeteCard, tor: torCard, automationen };

export function raumHtml(slug, S, ui, profile = 'tablet') {
  const D = homeData(S);
  const room = D.rooms.find((x) => x.slug === slug);
  const phone = profile === 'phone';
  const pop = ui?.fpPop && D.fireplace && room && D.fireplace.room === room.slug ? kaminPopup(D.fireplace) : '';
  if (ui?.headUp && room) ui.head = { title: esc(room.name), info: '', end: '' };
  const bar = `<div style="flex:none">${roomBar(D, slug)}</div>`;
  if (!room) {
    return `<main style="flex:1;display:flex;flex-direction:column;padding:14px;gap:14px;min-height:0">${bar}<section class="card" style="margin:auto;padding:24px"><span class="k">Diesen Raum gibt es nicht.</span></section></main>`;
  }
  // Kamin-Karten nur im Raum des Kamins; sonst bleibt die Stelle leer.
  const here = D.fireplace && D.fireplace.room === room.slug;
  setFireplaceRoom(D.fireplace?.room);
  setDeviceRooms(D.devices);
  setGateRooms(D.gates);
  setAutoRooms(D.automations);
  const grid = gridHtml(profile, layoutFor(profile, `raum-${room.slug}`), (id, ctx) => {
    if (id === 'kamin') return here ? kamin(S, D, ui, room, ctx) : '';
    return CARDS[id](D, room, ui, ctx);
  }, { inner: true });
  return `<main class="rm-main" style="flex:${phone ? '0 0 auto' : '1'};display:flex;flex-direction:column;gap:${phone ? 10 : 6}px;padding:${phone ? 12 : 14}px 14px 14px;min-height:0">${bar}${grid}${pop}</main>`;
}

/** Bedienung des Kamins. Mit Beispieldaten ändert sich nur die Vorschau. */
export function fireplaceAction(ui, S, key, ds, draw) {
  const D = homeData(S);
  const f = D.fireplace;
  if (!f) return;
  let value;
  if (['power', 'auto'].includes(key)) value = ds.val === '1';
  else if (key === 'level') value = Number(ds.val);
  else if (ds.dir) {
    const spec = f[key];
    if (!spec) return;
    const dir = Number(ds.dir);
    value = Math.max(spec.min, Math.min(spec.max, Math.round((spec.v + dir * spec.step) * 100) / 100));
    if (key === 'temp_on' && f.temp_off && value > f.temp_off.v) value = f.temp_off.v;
    if (key === 'temp_off' && f.temp_on && value < f.temp_on.v) value = f.temp_on.v;
  } else value = ds.val;
  if (D.demo) { applyDemo(f, key, value); return; }
  const before = JSON.parse(JSON.stringify(f));
  applyDemo(f, key, value); // sofort sichtbar, der echte Stand kommt gleich über die Live-Verbindung
  send(ui, key, value, draw, () => Object.assign(f, before));
}

function applyDemo(f, key, value) {
  if (key === 'power') { f.on = value; if (f.demo) { f.state = value ? 'Heizt' : 'Aus'; f.power_kw = value ? 3.2 : 0; } }
  else if (key === 'auto') f.auto = { on: value };
  else if (['level', 'target', 'temp_on', 'temp_off'].includes(key)) f[key].v = value;
  else f[key] = value;
}

async function send(ui, key, value, draw, undo) {
  ui.fpErr = null;
  try {
    const r = await fetch(ui.api('api/home/fireplace'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, value }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    undo();
    ui.fpErr = { text: String(e.message || e), at: Date.now() };
    setTimeout(draw, 8100);
  }
  draw();
}
