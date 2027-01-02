// Eigene Karten und eigene Ansichten. Karten liegen in settings.yaml (display.cards) und lassen sich auf jeder Seite
// ins Layout setzen (Bezeichner c-xxxxxx). Ansichten (display.pages) bekommen ein Badge in der Raumleiste und die
// Layout-Seite seite-<slug>. Die Zustände der Entitäten schickt der Server laufend mit (S.custom).
// Muss zu app/settings.py (CARD_TYPES, PAGE_ICONS) passen.
import { esc, fmt } from './util.js';
import { ico } from './start.js';
import { videoHtml } from './kameras.js';
import { climateState, zNum } from './ziel.js';

let cards = {}, pages = [];
export function setCustom(d = {}) {
  cards = d.cards && typeof d.cards === 'object' ? d.cards : {};
  pages = Array.isArray(d.pages) ? d.pages : [];
}
export const customCards = () => cards;
export const customPages = () => pages;
export const isCustom = (id) => /^c-[a-z0-9]{4,12}$/.test(String(id));
export const newCardId = () => `c-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

/** Kartentypen: id, Name, Beschreibung, Symbol, wie viele Entitäten (min, max), passende Arten (leer = alle). */
export const CARD_TYPES = [
  ['liste', 'Entitäten', 'Liste mit Zustand und Schaltern, wie die Entitäten-Karte in HA.', 'M4 6h16M4 12h16M4 18h16', 1, 40, []],
  ['kacheln', 'Kacheln', 'Jede Entität als Kachel. Symbol antippen schaltet, Kachel öffnet die Details.', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', 1, 40, []],
  ['wert', 'Großer Wert', 'Ein Sensor groß, mit Einheit und letzter Änderung.', 'M5 18V8M12 18V4M19 18v-6', 1, 1, []],
  ['anzeige', 'Anzeige', 'Ein Zahlenwert als Halbkreis mit Minimum und Maximum.', 'M4 16a8 8 0 0 1 16 0M12 16l4-5', 1, 1, ['sensor', 'number', 'input_number']],
  ['verlauf', 'Verlauf', 'Bis zu sechs Sensoren als Linien über 24 Stunden, 7 oder 30 Tage.', 'M3 17l5-6 4 3 6-8 3 3', 1, 6, ['sensor', 'number', 'input_number']],
  ['tasten', 'Schaltflächen', 'Große Tasten für Szenen, Skripte, Schalter und Lichter.', 'M5 5h14v6H5zM5 14h6v5H5zM13 14h6v5h-6z', 1, 12, []],
  ['kamera', 'Kamera', 'Livebild einer Kamera.', 'M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6', 1, 1, ['camera']],
  ['text', 'Text', 'Eigener Text, zum Beispiel eine Notiz oder Überschrift.', 'M5 6h14M12 6v13M9 19h6', 0, 0, []],
  ['thermostat', 'Thermostat', 'Drehregler mit Soll- und Ist-Temperatur und Betriebsart.', 'M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0z', 1, 1, ['climate']],
  ['licht', 'Licht', 'Lichter mit Schalter und Helligkeitsschieber.', 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z', 1, 12, ['light']],
  ['rollo', 'Rollo', 'Rollos mit Positionsschieber und Auf, Stopp, Zu.', 'M4 4h16M4 8h16M4 12h16M12 12v6M10 18h4', 1, 12, ['cover']],
  ['medien', 'Medienplayer', 'Cover, Titel, Wiedergabe und Lautstärke.', 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', 1, 1, ['media_player']],
  ['wetter', 'Wetter', 'Aktuelles Wetter und Vorhersage für die nächsten Tage oder Stunden.', 'M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z', 1, 1, ['weather']],
];
export const cardType = (t) => CARD_TYPES.find((x) => x[0] === t) || CARD_TYPES[0];
/** Symbole für eigene Ansichten. Muss zu app/settings.py (PAGE_ICONS) passen. */
export const PAGE_ICONS = ['star', 'house', 'bolt', 'bulb', 'plug', 'camera', 'car', 'tree', 'sofa', 'bed', 'kitchen', 'desk', 'bath', 'tools', 'flame', 'drop', 'sun', 'tv', 'speaker', 'window', 'lock', 'garage', 'bell', 'thermo', 'robot', 'washer', 'server', 'shield', 'clock', 'gauge'];

/** Name einer Karte für Listen (Fach, Editor). */
export const cardLabel = (id) => { const c = cards[id]; return c ? (c.title || cardType(c.type)[1]) : id; };

// --- Zustände --------------------------------------------------------------------------------
const TOGGLE = new Set(['light', 'switch', 'input_boolean', 'fan', 'automation', 'siren', 'humidifier']);
const DOMAIN_ICON = {
  light: 'bulb', switch: 'power', input_boolean: 'power', fan: 'wind', automation: 'robot', script: 'play', scene: 'star',
  sensor: 'gauge', binary_sensor: 'shield', climate: 'thermo', cover: 'blind', lock: 'lock', media_player: 'speaker',
  camera: 'camera', person: 'house', button: 'check', input_button: 'check', vacuum: 'robot', water_heater: 'drop', weather: 'sun',
};
const DC_ICON = { temperature: 'thermo', humidity: 'drop', power: 'bolt', energy: 'bolt', battery: 'battery', window: 'window', door: 'door', motion: 'motion', garage_door: 'garage', moisture: 'drop' };
const STATE_DE = { on: 'an', off: 'aus', open: 'offen', closed: 'zu', opening: 'öffnet', closing: 'schließt', locked: 'verriegelt', unlocked: 'offen', unavailable: 'nicht verfügbar', unknown: 'unbekannt', home: 'zuhause', not_home: 'unterwegs', playing: 'spielt', paused: 'pausiert', idle: 'bereit', heat: 'heizen', cool: 'kühlen', auto: 'automatisch', heating: 'heizt', standby: 'Standby', cleaning: 'saugt', docked: 'in der Station', recording: 'nimmt auf', streaming: 'streamt' };
const BIN_DE = { window: ['zu', 'offen'], door: ['zu', 'offen'], garage_door: ['zu', 'offen'], opening: ['zu', 'offen'], motion: ['ruhig', 'Bewegung'], occupancy: ['frei', 'belegt'], presence: ['weg', 'da'], moisture: ['trocken', 'nass'], battery: ['ok', 'schwach'], problem: ['ok', 'Problem'], connectivity: ['getrennt', 'verbunden'], lock: ['zu', 'offen'] };

function entOf(S, eid) { return S.custom?.[eid] || null; }
function nameOf(c, S, eid) { return c.opts?.names?.[eid] || entOf(S, eid)?.a?.friendly_name || eid; }
function iconOf(S, eid) {
  const e = entOf(S, eid), d = eid.split('.')[0];
  return DC_ICON[e?.a?.device_class] || DOMAIN_ICON[d] || 'star';
}
export function stateText(S, eid) {
  const e = entOf(S, eid);
  if (!e) return 'nicht verfügbar';
  const d = eid.split('.')[0], s = e.s, a = e.a || {};
  if (d === 'binary_sensor' && BIN_DE[a.device_class] && (s === 'on' || s === 'off')) return BIN_DE[a.device_class][s === 'on' ? 1 : 0];
  const n = Number(s);
  if (s !== '' && s != null && Number.isFinite(n) && !['on', 'off'].includes(s)) {
    const digits = Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2;
    return `${fmt(n, Number.isInteger(n) ? 0 : digits)}${a.unit_of_measurement ? ` ${a.unit_of_measurement}` : ''}`;
  }
  if (d === 'cover' && a.current_position != null) return `${STATE_DE[s] || s} · ${a.current_position} %`;
  if (d === 'climate') return `${STATE_DE[a.hvac_action] || STATE_DE[s] || s}${a.current_temperature != null ? ` · ${fmt(a.current_temperature, 1)} °C` : ''}`;
  if (d === 'light' && s === 'on' && a.brightness != null) return `an · ${Math.round((a.brightness / 255) * 100)} %`;
  if (d === 'media_player' && a.media_title) return `${STATE_DE[s] || s} · ${a.media_title}`;
  return STATE_DE[s] || s;
}
const isOn = (S, eid) => ['on', 'open', 'unlocked', 'playing', 'heat', 'home', 'cleaning'].includes(entOf(S, eid)?.s);
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

// --- Darstellung je Kartentyp --------------------------------------------------------------------
const head = (c, extra = '') => (c.title ? `<div class="ec-h"><span class="lbl">${esc(c.title)}</span>${extra}</div>` : (extra ? `<div class="ec-h">${extra}</div>` : ''));
const empty = (txt) => `<div class="ec-empty k">${esc(txt)}</div>`;

function liste(c, S) {
  const rows = c.entities.map((eid) => {
    const on = isOn(S, eid), d = eid.split('.')[0];
    const tog = TOGGLE.has(d) && entOf(S, eid) && !['unavailable', 'unknown'].includes(entOf(S, eid).s)
      ? `<button type="button" class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(nameOf(c, S, eid))}" data-act="ctog:${esc(eid)}"></button>`
      : `<span class="ec-st">${esc(stateText(S, eid))}</span>`;
    return `<div class="ec-row" data-act="ent:${esc(eid)}" role="button" tabindex="0"><span class="ec-i${on ? ' on' : ''}">${ico(iconOf(S, eid), 18)}</span><span class="ec-n">${esc(nameOf(c, S, eid))}${TOGGLE.has(d) ? `<span class="k">${esc(stateText(S, eid))}</span>` : ''}</span>${tog}</div>`;
  }).join('');
  return `${head(c)}<div class="ec-list">${rows || empty('Noch keine Entitäten')}</div>`;
}

function kacheln(c, S, ctx) {
  const n = c.entities.length || 1;
  const cols = c.opts?.cols || Math.max(1, Math.min(n, Math.floor((ctx.w || 300) / 150)));
  const tiles = c.entities.map((eid) => {
    const on = isOn(S, eid), d = eid.split('.')[0];
    const icon = TOGGLE.has(d) || ['script', 'scene', 'button', 'input_button'].includes(d)
      ? `<button type="button" class="ec-ti${on ? ' on' : ''}" data-act="ctog:${esc(eid)}" aria-label="${esc(nameOf(c, S, eid))} schalten">${ico(iconOf(S, eid), 20)}</button>`
      : `<span class="ec-ti${on ? ' on' : ''}">${ico(iconOf(S, eid), 20)}</span>`;
    return `<div class="ec-tile${on ? ' on' : ''}" data-act="ent:${esc(eid)}" role="button" tabindex="0">${icon}<span class="ec-tt"><b>${esc(nameOf(c, S, eid))}</b><span class="k">${esc(stateText(S, eid))}</span></span></div>`;
  }).join('');
  return `${head(c)}<div class="ec-tiles" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${tiles || empty('Noch keine Entitäten')}</div>`;
}

function rel(t) {
  const ms = Date.now() - Date.parse(t);
  if (!Number.isFinite(ms)) return '';
  const m = Math.round(ms / 60e3);
  return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} min` : m < 1440 ? `vor ${Math.round(m / 60)} h` : `vor ${Math.round(m / 1440)} Tagen`;
}

function wert(c, S, ctx) {
  const eid = c.entities[0];
  if (!eid) return `${head(c)}${empty('Noch keine Entität')}`;
  const e = entOf(S, eid), txt = stateText(S, eid);
  const n = Number(e?.s), unit = e?.a?.unit_of_measurement || '';
  const big = Number.isFinite(n) && e?.s !== '' ? fmt(n, Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2) : txt;
  const size = Math.max(22, Math.min((ctx.h || 120) * 0.42, ((ctx.w || 200) / Math.max(3, String(big).length + 1)) * 1.6));
  return `<div class="ec-big" data-act="ent:${esc(eid)}" role="button" tabindex="0"><span class="lbl">${esc(c.title || nameOf(c, S, eid))}</span><b class="num" style="font-size:${size.toFixed(0)}px">${esc(big)}${Number.isFinite(n) && unit ? `<small> ${esc(unit)}</small>` : ''}</b><span class="k">${e?.t ? esc(rel(e.t)) : ''}</span></div>`;
}

function anzeige(c, S, ctx) {
  const eid = c.entities[0];
  if (!eid) return `${head(c)}${empty('Noch keine Entität')}`;
  const e = entOf(S, eid), v = Number(e?.s);
  const lo = c.opts?.min ?? (e?.a?.unit_of_measurement === '%' ? 0 : 0), hi = c.opts?.max ?? (e?.a?.unit_of_measurement === '%' ? 100 : 100);
  const f = Number.isFinite(v) && hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0;
  const W = Math.max(120, Math.min((ctx.w || 200) - 30, ((ctx.h || 160) - 60) * 2)), R = W / 2 - 10, cx = W / 2, cy = R + 10;
  const pt = (t) => [cx - R * Math.cos(Math.PI * t), cy - R * Math.sin(Math.PI * t)];
  const [x1, y1] = pt(f);
  const col = f < 0.5 ? '#3DD68C' : f < 0.8 ? '#F5B73B' : '#EF5350';
  const arc = (t, color, w) => { const [x, y] = pt(t); return `<path d="M${cx - R} ${cy} A${R} ${R} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`; };
  return `<div class="ec-big" data-act="ent:${esc(eid)}" role="button" tabindex="0"><span class="lbl">${esc(c.title || nameOf(c, S, eid))}</span>
<svg width="${W}" height="${cy + 8}" viewBox="0 0 ${W} ${cy + 8}" role="img" aria-label="${esc(stateText(S, eid))}">${arc(1, 'var(--track)', 14)}${f > 0.005 ? arc(f, col, 14) : ''}<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="5" fill="#fff"/></svg>
<b class="num" style="font-size:${Math.max(20, W / 6).toFixed(0)}px;margin-top:-${(W / 5).toFixed(0)}px">${esc(stateText(S, eid))}</b><span class="k">${fmt(lo, 0)} – ${fmt(hi, 0)}</span></div>`;
}

// Verlauf: Daten je Karte zwischenspeichern, neu laden nach einer Minute
const hist = new Map();
let drawHook = () => {};
export function setDrawHook(fn) { drawHook = fn; }
function loadHist(api, key, ids, range) {
  const h = hist.get(key);
  if (h && (h.busy || Date.now() - h.at < 60e3)) return h;
  const next = { ...(h || {}), busy: true, at: Date.now() };
  hist.set(key, next);
  fetch(api(`api/sensor/history?ids=${encodeURIComponent(ids.join(','))}&range=${range}`))
    .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
    .then(({ ok, j }) => { hist.set(key, { at: Date.now(), data: ok ? j : null, err: ok ? '' : j.detail || 'Fehler' }); drawHook(); })
    .catch((e) => { hist.set(key, { at: Date.now(), err: String(e.message || e) }); drawHook(); });
  return next;
}
const LINE_COLORS = ['#5AA9FF', '#F5B73B', '#3DD68C', '#A78BFA', '#EF5350', '#2DD4BF'];
function verlauf(c, S, ctx, ui) {
  if (!c.entities.length) return `${head(c)}${empty('Noch keine Sensoren')}`;
  const range = c.opts?.range || '24h';
  const h = loadHist(ui.api, `${c.entities.join(',')}|${range}`, c.entities, range);
  const legend = c.entities.map((eid, i) => `<span><i style="background:${LINE_COLORS[i % 6]}"></i>${esc(nameOf(c, S, eid))} <b>${esc(stateText(S, eid))}</b></span>`).join('');
  if (!h.data) return `${head(c, `<span class="k">${range === '24h' ? '24 Stunden' : range === '7d' ? '7 Tage' : '30 Tage'}</span>`)}${h.err ? `<div class="cv-err">${esc(h.err)}</div>` : '<div class="sn-msg">Lädt …</div>'}<div class="ec-leg">${legend}</div>`;
  const D = h.data, W = Math.max(160, (ctx.w || 300) - 32), Hh = Math.max(60, (ctx.h || 200) - (c.title ? 40 : 14) - 26 - 20);
  const ser = D.series.map((s, i) => ({ col: LINE_COLORS[i % 6], pts: (s.points || []).map((p) => [p[0], p[1]]).concat((s.bars || []).map((b) => [b[0], b[1]])).filter((p) => p[1] != null) }));
  const all = ser.flatMap((s) => s.pts.map((p) => p[1]));
  if (!all.length) return `${head(c)}${empty('Keine Werte im Zeitraum')}`;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 1e-6) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const x = (t) => ((t - D.start) / (D.end - D.start)) * W, y = (v) => Hh - ((v - lo) / (hi - lo)) * Hh;
  const lines = ser.map((s) => (s.pts.length ? `<path d="M${s.pts.map((p) => `${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(' L')}" stroke="${s.col}" stroke-width="2" fill="none" stroke-linejoin="round"/>` : '')).join('');
  const grid = [lo + pad, (lo + hi) / 2, hi - pad].map((v) => `<line x1="0" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)"/><text x="2" y="${(y(v) - 3).toFixed(1)}" font-size="10" fill="var(--mute)">${fmt(v, Math.abs(v) >= 100 ? 0 : 1)}</text>`).join('');
  return `${head(c, `<span class="k">${range === '24h' ? '24 Stunden' : range === '7d' ? '7 Tage' : '30 Tage'}</span>`)}<svg width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" style="display:block;flex:none;overflow:visible" role="img" aria-label="Verlauf">${grid}${lines}</svg><div class="ec-leg">${legend}</div>`;
}

function tasten(c, S, ctx) {
  const n = c.entities.length || 1;
  const cols = c.opts?.cols || Math.max(1, Math.min(n, Math.floor((ctx.w || 300) / 130)));
  const btns = c.entities.map((eid) => {
    const on = isOn(S, eid);
    return `<button type="button" class="nav3d ec-btn${on ? ' on' : ''}" data-act="ctog:${esc(eid)}"><span class="ec-ti${on ? ' on' : ''}">${ico(iconOf(S, eid), 22)}</span><b>${esc(nameOf(c, S, eid))}</b><span class="k">${esc(stateText(S, eid))}</span></button>`;
  }).join('');
  return `${head(c)}<div class="ec-btns" style="grid-template-columns:repeat(${cols},minmax(0,1fr))">${btns || empty('Noch keine Entitäten')}</div>`;
}

function kamera(c, S) {
  const eid = c.entities[0];
  if (!eid) return `${head(c)}${empty('Noch keine Kamera')}`;
  return `${head(c)}<div class="ec-cam cam-view" data-keep="${esc(eid)}" data-act="ccam:${esc(eid)}" role="button" aria-label="${esc(nameOf(c, S, eid))} öffnen">${videoHtml(eid)}</div>`;
}

/** Sehr einfacher Text: Zeilenumbrüche, **fett** und Überschriften mit #. Alles wird zuerst maskiert. */
function text(c) {
  const html = esc(c.opts?.text || '').split('\n').map((l) => {
    const b = l.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    return /^#\s/.test(l) ? `<b style="font-size:20px">${b.slice(2)}</b>` : b;
  }).join('<br>');
  return `${head(c)}<div class="ec-text">${html || '<span class="k">Leerer Text</span>'}</div>`;
}

// --- Thermostat ----------------------------------------------------------------------------------
const HVAC_DE = { off: 'Aus', heat: 'Heizen', cool: 'Kühlen', auto: 'Auto', heat_cool: 'Heizen/Kühlen', dry: 'Trocknen', fan_only: 'Lüften' };
function thermostat(c, S, ctx) {
  const eid = c.entities[0];
  if (!eid) return `${head(c)}${empty('Noch kein Thermostat')}`;
  const e = entOf(S, eid);
  if (!e) return `${head(c)}${empty('nicht verfügbar')}`;
  const a = e.a || {}, lo = a.min_temp ?? 7, hi = a.max_temp ?? 30, step = a.target_temp_step || 0.5;
  const soll = a.temperature, ist = a.current_temperature;
  const f = soll != null ? Math.max(0, Math.min(1, (soll - lo) / (hi - lo))) : 0;
  // Platz für die Knöpfe links und rechts (je 56 px) und für die Betriebsarten darunter
  const S0 = Math.max(100, Math.min((ctx.w || 220) - 40 - 2 * 60, (ctx.h || 220) - (c.title ? 40 : 10) - 64));
  const R = S0 / 2 - 12, cx = S0 / 2, cy = S0 / 2;
  // Bogen von 135° bis 405° (270°), wie ein Drehregler
  const ang = (t) => ((135 + 270 * t) * Math.PI) / 180;
  const p = (t) => [cx + R * Math.cos(ang(t)), cy + R * Math.sin(ang(t))];
  const arc = (t, col, w) => { const [x0, y0] = p(0), [x1, y1] = p(t); return `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${R} ${R} 0 ${t > 2 / 3 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`; };
  const heating = a.hvac_action === 'heating', mode = e.s;
  const col = mode === 'off' ? 'var(--mute)' : heating ? '#F5893B' : '#5AA9FF';
  const [kx, ky] = p(f);
  const modes = (a.hvac_modes || []).filter((m) => HVAC_DE[m]).slice(0, 4);
  const set = (d) => (soll == null ? '' : `data-act="cact:${esc(eid)}" data-svc="set_temperature" data-val="${Math.max(lo, Math.min(hi, Math.round((soll + d) / step) * step))}"`);
  return `${head(c, `<span class="k">${esc(STATE_DE[a.hvac_action] || HVAC_DE[mode] || mode)}</span>`)}
<div class="ec-th"><button type="button" class="nav3d ec-rb" ${set(-step)} aria-label="Kälter">${svg('M5 12h14', 22)}</button><div class="ec-dial" style="width:${S0}px;height:${S0}px" data-act="ent:${esc(eid)}" role="button" tabindex="0" aria-label="${esc(nameOf(c, S, eid))}">
<svg width="${S0}" height="${S0}" viewBox="0 0 ${S0} ${S0}" aria-hidden="true">${arc(1, 'var(--track)', 12)}${soll != null && mode !== 'off' ? arc(Math.max(0.01, f), col, 12) : ''}${soll != null ? `<circle cx="${kx.toFixed(1)}" cy="${ky.toFixed(1)}" r="9" fill="#fff" stroke="${col}" stroke-width="3"/>` : ''}</svg>
<div class="ec-dv"><b ${zNum(climateState(mode, ist, soll))} style="font-size:${Math.max(20, S0 / 4.2).toFixed(0)}px">${soll != null ? fmt(soll, 1) : '–'}<small>°C</small></b><span class="k">Ist ${ist != null ? `${fmt(ist, 1)} °C` : '–'}</span></div></div>
<button type="button" class="nav3d ec-rb" ${set(step)} aria-label="Wärmer">${svg('M12 5v14M5 12h14', 22)}</button></div>
${modes.length > 1 ? `<div class="ec-modes">${modes.map((m) => `<button type="button" class="nav3d es-chip${m === mode ? ' on' : ''}" data-act="cact:${esc(eid)}" data-svc="set_hvac_mode" data-val="${m}" aria-pressed="${m === mode}">${HVAC_DE[m]}</button>`).join('')}</div>` : ''}`;
}

// --- Licht und Rollo: Zeilen mit Schieber -----------------------------------------------------------
function licht(c, S) {
  const rows = c.entities.map((eid) => {
    const e = entOf(S, eid), on = e?.s === 'on';
    const pct = on && e?.a?.brightness != null ? Math.max(1, Math.round((e.a.brightness / 255) * 100)) : 0;
    const dim = e?.a?.brightness != null;   // Helligkeit meldet HA nur bei dimmbaren Lichtern, die an sind
    return `<div class="ec-sl${on ? ' on' : ''}"><button type="button" class="ec-i${on ? ' on' : ''}" data-act="ctog:${esc(eid)}" aria-label="${esc(nameOf(c, S, eid))} schalten" style="border:0;cursor:pointer">${ico('bulb', 18)}</button>
<div class="ec-slb"><div class="ec-sln"><b data-act="ent:${esc(eid)}" role="button" tabindex="0">${esc(nameOf(c, S, eid))}</b><span class="k">${on ? (pct ? `${pct} %` : 'an') : e ? 'aus' : 'nicht verfügbar'}</span></div>
${dim ? `<input type="range" min="1" max="100" value="${pct || 1}" data-cset="${esc(eid)}" data-svc="turn_on" aria-label="Helligkeit ${esc(nameOf(c, S, eid))}" class="ec-range" style="--p:${pct}%">` : ''}</div></div>`;
  }).join('');
  return `${head(c)}<div class="ec-list">${rows || empty('Noch keine Lichter')}</div>`;
}

function rollo(c, S) {
  const rows = c.entities.map((eid) => {
    const e = entOf(S, eid), pos = e?.a?.current_position;
    const b = (svc, d, label) => `<button type="button" class="nav3d ec-rb sm" data-act="cact:${esc(eid)}" data-svc="${svc}" aria-label="${label}">${svg(d, 16)}</button>`;
    return `<div class="ec-sl"><span class="ec-i">${ico('blind', 18)}</span>
<div class="ec-slb"><div class="ec-sln"><b data-act="ent:${esc(eid)}" role="button" tabindex="0">${esc(nameOf(c, S, eid))}</b><span class="k">${esc(stateText(S, eid))}</span></div>
${pos != null ? `<input type="range" min="0" max="100" value="${pos}" data-cset="${esc(eid)}" data-svc="set_cover_position" aria-label="Position ${esc(nameOf(c, S, eid))}" class="ec-range" style="--p:${pos}%">` : ''}</div>
<span class="ec-rbs">${b('open_cover', 'M6 15l6-6 6 6', 'Auf')}${b('stop_cover', 'M7 7h10v10H7z', 'Stopp')}${b('close_cover', 'M6 9l6 6 6-6', 'Zu')}</span></div>`;
  }).join('');
  return `${head(c)}<div class="ec-list">${rows || empty('Noch keine Rollos')}</div>`;
}

// --- Medienplayer --------------------------------------------------------------------------------
function medien(c, S, ctx, ui) {
  const eid = c.entities[0];
  if (!eid) return `${head(c)}${empty('Noch kein Medienplayer')}`;
  const e = entOf(S, eid);
  if (!e) return `${head(c)}${empty('nicht verfügbar')}`;
  const a = e.a || {}, playing = e.s === 'playing';
  const pic = a.entity_picture ? `<img class="ec-cover" src="${esc(ui.api(`api/entity/picture?id=${encodeURIComponent(eid)}&v=${encodeURIComponent(a.entity_picture.slice(-24))}`))}" alt="" loading="lazy">` : `<span class="ec-cover ec-nocover">${ico('speaker', 34)}</span>`;
  const b = (svc, d, label, big = false) => `<button type="button" class="nav3d ec-rb${big ? ' big' : ''}" data-act="cact:${esc(eid)}" data-svc="${svc}" aria-label="${label}">${svg(d, big ? 26 : 20)}</button>`;
  const vol = a.volume_level != null ? Math.round(a.volume_level * 100) : null;
  const wide = (ctx.w || 300) > 420;
  return `${head(c, `<span class="k">${esc(STATE_DE[e.s] || e.s)}</span>`)}
<div class="ec-mp${wide ? ' wide' : ''}">${pic}<div class="ec-mpi"><b data-act="ent:${esc(eid)}" role="button" tabindex="0">${esc(a.media_title || nameOf(c, S, eid))}</b><span class="k">${esc([a.media_artist, a.media_album_name].filter(Boolean).join(' · ') || (a.source || ''))}</span>
<div class="ec-mpb">${b('media_previous_track', 'M19 20L9 12l10-8zM5 19V5', 'Zurück')}${b('media_play_pause', playing ? 'M8 5h3v14H8zM13 5h3v14h-3z' : 'M7 4l13 8-13 8z', playing ? 'Pause' : 'Abspielen', true)}${b('media_next_track', 'M5 4l10 8-10 8zM19 5v14', 'Weiter')}</div>
${vol != null ? `<div class="ec-vol"><button type="button" class="ec-i" data-act="cact:${esc(eid)}" data-svc="volume_mute" data-val="${a.is_volume_muted ? 'false' : 'true'}" aria-label="${a.is_volume_muted ? 'Ton an' : 'Stumm'}" style="border:0;cursor:pointer">${ico(a.is_volume_muted ? 'mute' : 'vol', 16)}</button><input type="range" min="0" max="100" value="${vol}" data-cset="${esc(eid)}" data-svc="volume_set" data-scale="0.01" aria-label="Lautstärke" class="ec-range" style="--p:${vol}%"></div>` : ''}
</div></div>`;
}

// --- Wetter ----------------------------------------------------------------------------------------
export const WX = {
  'clear-night': ['klar', 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'], sunny: ['sonnig', 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],
  partlycloudy: ['teils bewölkt', 'M12 2v2M5 5l1.4 1.4M2 12h2M9 8a4 4 0 0 1 6.5 1.5M17.5 20H9a5 5 0 1 1 4.6-7h1.9a3.5 3.5 0 1 1 0 7z'], cloudy: ['bewölkt', 'M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z'],
  rainy: ['Regen', 'M16 13v8M8 13v8M12 15v8M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3'], pouring: ['Starkregen', 'M16 13v8M8 13v8M12 15v8M20 16.6A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3'],
  snowy: ['Schnee', 'M20 17.6A5 5 0 0 0 18 8h-1.3A8 8 0 1 0 4 16.3M8 16h.01M8 20h.01M12 18h.01M12 22h.01M16 16h.01M16 20h.01'], 'snowy-rainy': ['Schneeregen', 'M20 17.6A5 5 0 0 0 18 8h-1.3A8 8 0 1 0 4 16.3M8 16v4M12 18h.01M16 16v4'],
  fog: ['Nebel', 'M4 14h16M4 18h16M6 10h12'], lightning: ['Gewitter', 'M19 16.9A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3M13 11l-4 6h6l-4 6'], 'lightning-rainy': ['Gewitter', 'M19 16.9A5 5 0 0 0 18 7h-1.3A8 8 0 1 0 4 15.3M13 11l-4 6h6l-4 6'],
  windy: ['windig', 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7'], 'windy-variant': ['windig', 'M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7'], hail: ['Hagel', 'M20 17.6A5 5 0 0 0 18 8h-1.3A8 8 0 1 0 4 16.3M8 16h.01M12 18h.01M16 16h.01'], exceptional: ['Unwetter', 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'],
};
const fc = new Map();
function loadFc(api, eid, kind) {
  const key = `${eid}|${kind}`, h = fc.get(key);
  if (h && (h.busy || Date.now() - h.at < 10 * 60e3)) return h;
  fc.set(key, { ...(h || {}), busy: true, at: Date.now() });
  fetch(api(`api/weather?id=${encodeURIComponent(eid)}&type=${kind}`)).then((r) => r.json().then((j) => ({ ok: r.ok, j })))
    .then(({ ok, j }) => { fc.set(key, { at: Date.now(), data: ok ? j.forecast : null, err: ok ? '' : j.detail || 'Fehler' }); drawHook(); })
    .catch((e) => { fc.set(key, { at: Date.now(), err: String(e.message || e) }); drawHook(); });
  return fc.get(key);
}
function wetter(c, S, ctx, ui) {
  const eid = c.entities[0];
  if (!eid) return `${head(c)}${empty('Noch kein Wetter')}`;
  const e = entOf(S, eid);
  if (!e) return `${head(c)}${empty('nicht verfügbar')}`;
  const a = e.a || {}, [txt, icon] = WX[e.s] || [e.s, WX.cloudy[1]];
  const kind = c.opts?.fc || 'daily';
  const h = loadFc(ui.api, eid, kind);
  const n = Math.max(3, Math.min(8, Math.floor((ctx.w || 300) / 70)));
  const items = (h.data || []).slice(0, n).map((f) => {
    const d = new Date(f.datetime);
    const lab = kind === 'hourly' ? `${String(d.getHours()).padStart(2, '0')}:00` : d.toLocaleDateString('de-DE', { weekday: 'short' });
    const [, ic] = WX[f.condition] || [f.condition, WX.cloudy[1]];
    return `<div class="ec-fc"><span class="k">${esc(lab)}</span>${svg(ic, 24)}<b>${f.temperature != null ? `${fmt(f.temperature, 0)}°` : '–'}</b>${f.templow != null ? `<span class="k">${fmt(f.templow, 0)}°</span>` : f.precipitation_probability != null ? `<span class="k">${fmt(f.precipitation_probability, 0)} %</span>` : ''}</div>`;
  }).join('');
  return `${head(c)}<div class="ec-wx" data-act="ent:${esc(eid)}" role="button" tabindex="0"><span class="ec-wxi">${svg(icon, 54)}</span><div><b class="num" style="font-size:42px">${a.temperature != null ? fmt(a.temperature, 1) : '–'}<small> ${esc(a.temperature_unit || '°C')}</small></b><span class="k">${esc(txt)}${a.humidity != null ? ` · ${fmt(a.humidity, 0)} % Feuchte` : ''}${a.wind_speed != null ? ` · Wind ${fmt(a.wind_speed, 0)} ${esc(a.wind_speed_unit || 'km/h')}` : ''}</span></div></div>
<div class="ec-fcs">${items || (h.err ? `<span class="k">${esc(h.err)}</span>` : '<span class="k">Vorhersage lädt …</span>')}</div>`;
}

const RENDER = { liste, kacheln, wert, anzeige, verlauf, tasten, kamera, text, thermostat, licht, rollo, medien, wetter };

// --- Bedingungen -------------------------------------------------------------------------------
export const COND_OPS = [['is', 'ist'], ['not', 'ist nicht'], ['above', 'über'], ['below', 'unter']];
/** Treffen alle Bedingungen zu? Ohne Bedingungen: ja. Unbekannter Zustand: nein. */
export function condOk(c, S) {
  return (c.opts?.cond || []).every((q) => {
    const s = S.custom?.[q.e]?.s;
    if (s == null) return false;
    if (q.op === 'is' || q.op === 'not') {
      const hit = String(s).toLowerCase() === String(q.v).trim().toLowerCase();
      return q.op === 'is' ? hit : !hit;
    }
    const n = Number(s), v = Number(String(q.v).replace(',', '.'));
    return Number.isFinite(n) && Number.isFinite(v) && (q.op === 'above' ? n > v : n < v);
  });
}

/** Karte c-xxxxxx zeichnen. Gelöschte Karten liefern nichts (die Karte entfällt). */
export function customCardHtml(id, S, ctx, ui) {
  const c = cards[id];
  if (!c) return '';
  // Bedingte Karte: fehlt, solange die Bedingung nicht zutrifft; beim Bearbeiten blass mit Hinweis, damit man sie findet
  const ok = condOk(c, S || {});
  if (!ok && !ctx?.editing) return '';
  const body = (RENDER[c.type] || liste)({ ...c, entities: c.entities || [], opts: c.opts || {} }, S || {}, ctx || {}, ui);
  const tag = c.opts?.cond?.length ? `<span class="ec-cond${ok ? ' ok' : ''}">${svg('M3 6h18M7 12h10M10 18h4', 13)}${ok ? 'Bedingung erfüllt' : 'Gerade ausgeblendet'}</span>` : '';
  return `<section class="card ec ec-${esc(c.type)}${ok ? '' : ' ec-off'}" style="flex:1 1 0;min-height:0;min-width:0;display:flex;flex-direction:column;gap:10px">${ctx?.editing ? tag : ''}${body}</section>`;
}

/** Aktion für Schalter und Tasten: passender Dienst je Art. */
export function quickService(S, eid) {
  const d = eid.split('.')[0], s = S.custom?.[eid]?.s;
  if (d === 'scene' || d === 'script') return 'turn_on';
  if (d === 'button' || d === 'input_button') return 'press';
  if (d === 'lock') return s === 'locked' ? 'unlock' : 'lock';
  if (d === 'cover') return s === 'open' || s === 'opening' ? 'close_cover' : 'open_cover';
  if (d === 'media_player') return 'media_play_pause';
  // Diese Arten kennen kein „toggle“ (siehe app/entity.py SERVICES)
  if (['automation', 'siren', 'humidifier'].includes(d)) return s === 'on' ? 'turn_off' : 'turn_on';
  if (TOGGLE.has(d)) return 'toggle';
  return null;
}

// --- Eigene Ansichten ----------------------------------------------------------------------------
export function customPageHtml(slug, S, ui, profile, gridHtml, layoutFor) {
  const p = pages.find((x) => x.slug === slug);
  if (!p) return `<main style="flex:1;display:flex;align-items:center;justify-content:center"><section class="card" style="padding:26px;text-align:center"><b>Diese Ansicht gibt es nicht mehr</b></section></main>`;
  if (ui?.headUp) ui.head = { title: esc(p.name), info: '', end: '' };
  const page = `seite-${slug}`;
  const list = layoutFor(profile, page) || [];
  const grid = gridHtml(profile, list, () => '', {});
  if (list.some((c) => cards[c.id])) return grid;
  // Leere Ansicht: Raster bleibt (für den Bearbeitungsmodus), darüber ein Hinweis
  return `<div class="ep-wrap">${grid}<div class="ep-empty"><span class="ep-ic">${ico(p.icon, 30)}</span><b>${esc(p.name)}</b><span class="k">Noch keine Karten. Lange drücken und „Bearbeiten“ wählen, oder gleich:</span><button type="button" class="nav3d" data-ep="${esc(page)}" style="height:42px;padding:0 18px;border-radius:12px">${svg('M12 5v14M5 12h14')} Karte hinzufügen</button></div></div>`;
}
