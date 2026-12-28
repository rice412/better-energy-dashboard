// Eigene Karten und eigene Ansichten. Karten liegen in settings.yaml (display.cards) und lassen sich auf jeder Seite
// ins Layout setzen (Bezeichner c-xxxxxx). Ansichten (display.pages) bekommen ein Badge in der Raumleiste und die
// Layout-Seite seite-<slug>. Die Zustände der Entitäten schickt der Server laufend mit (S.custom).
// Muss zu app/settings.py (CARD_TYPES, PAGE_ICONS) passen.
import { esc, fmt } from './util.js';
import { ico } from './start.js';
import { videoHtml } from './kameras.js';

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

const RENDER = { liste, kacheln, wert, anzeige, verlauf, tasten, kamera, text };

/** Karte c-xxxxxx zeichnen. Gelöschte Karten liefern nichts (die Karte entfällt). */
export function customCardHtml(id, S, ctx, ui) {
  const c = cards[id];
  if (!c) return '';
  const body = (RENDER[c.type] || liste)({ ...c, entities: c.entities || [], opts: c.opts || {} }, S || {}, ctx || {}, ui);
  return `<section class="card ec ec-${esc(c.type)}" style="flex:1 1 0;min-height:0;min-width:0;display:flex;flex-direction:column;gap:10px">${body}</section>`;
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
  const page = `seite-${slug}`;
  const list = layoutFor(profile, page) || [];
  const grid = gridHtml(profile, list, () => '', {});
  if (list.some((c) => cards[c.id])) return grid;
  // Leere Ansicht: Raster bleibt (für den Bearbeitungsmodus), darüber ein Hinweis
  return `<div class="ep-wrap">${grid}<div class="ep-empty"><span class="ep-ic">${ico(p.icon, 30)}</span><b>${esc(p.name)}</b><span class="k">Noch keine Karten. Lange drücken und „Bearbeiten“ wählen, oder gleich:</span><button type="button" class="nav3d" data-ep="${esc(page)}" style="height:42px;padding:0 18px;border-radius:12px">${svg('M12 5v14M5 12h14')} Karte hinzufügen</button></div></div>`;
}
