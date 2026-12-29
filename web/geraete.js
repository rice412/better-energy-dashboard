import { esc, fmt } from './util.js';
import { ico, card } from './start.js';
import { innerGrid } from './inner.js';
import { climateState, zNum } from './ziel.js';

// Karte „Geräte“ einer Raumseite: Fernseher und Lautsprecher (Ein/Aus, Quelle, Lautstärke, Wiedergabe),
// Schalter, Auswahlfelder, Zahlen, Thermostate, Szenen und Skripte des Raums.
// Welche Geräte erscheinen und was erlaubt ist, entscheidet der Server (app/home.py, device_act).

const ORDER = { media_player: 0, switch: 2, fan: 2, select: 3, number: 4, climate: 4, scene: 5, script: 5 };
const BTN = 'height:38px;border-radius:12px;justify-content:center;padding:0 12px';
const num = (v, step) => fmt(v, step < 1 ? 1 : 0);

const head = (icon, title, right = '') => `<div class="rm-h"><span class="rm-hi">${ico(icon, 18)}</span><span class="lbl" style="font-size:12px">${esc(title)}</span><span style="margin-left:auto;display:flex;align-items:center;gap:8px">${right}</span></div>`;
const ib = (act, id, val, icon, label, dis = false, extra = '') => `<button class="nav3d dv-ib" data-act="dv:${act}" data-id="${esc(id)}" ${val === undefined ? '' : `data-val="${val}"`} aria-label="${esc(label)}" ${extra} ${dis ? 'disabled' : ''}>${ico(icon, 16)}</button>`;

/** Fernseher oder Lautsprecher. */
function media(d) {
  const c = d.can || {};
  const status = !d.on ? 'Aus' : d.playing ? (d.title || 'Spielt') : d.state === 'paused' ? 'Pause' : (d.source || 'An');
  const power = c.power ? `<button class="nav3d rm-pw${d.on ? ' burning' : ''}" data-act="dv:power" data-id="${esc(d.id)}" data-val="${d.on ? 0 : 1}" style="${BTN};gap:6px;flex:none">${ico('power', 16)}${d.on ? 'Aus' : 'Ein'}</button>` : '';
  const sources = d.sources.length && d.on
    ? `<div class="dv-src" role="group" aria-label="Quelle">${d.sources.map((s) => `<button class="nav3d" data-act="dv:source" data-id="${esc(d.id)}" data-val="${esc(s)}" aria-pressed="${s === d.source}">${esc(s)}</button>`).join('')}</div>` : '';
  const play = c.play && d.on ? `<span class="dv-grp">${c.skip ? ib('previous', d.id, undefined, 'prev', 'Zurück') : ''}${ib('play_pause', d.id, undefined, d.playing ? 'pause' : 'play', d.playing ? 'Pause' : 'Wiedergabe')}${c.skip ? ib('next', d.id, undefined, 'next', 'Weiter') : ''}</span>` : '';
  const vol = (c.step || c.vol) && d.on
    ? `<span class="dv-grp">${ib('vol_step', d.id, -1, 'vold', 'Leiser', false, 'data-dir="-1"')}<b class="num dv-vol">${d.vol == null ? '' : `${Math.round(d.vol * 100)} %`}</b>${ib('vol_step', d.id, 1, 'vol', 'Lauter', false, 'data-dir="1"')}${c.mute ? ib('mute', d.id, d.muted ? 0 : 1, d.muted ? 'mute' : 'vol', d.muted ? 'Ton an' : 'Stumm', false, `aria-pressed="${d.muted}"`) : ''}</span>` : '';
  return `<div class="dv-media${d.on ? ' on' : ''}"><div class="dv-mh" data-act="ent:${esc(d.id)}" style="cursor:pointer"><span class="st-ti${d.on ? ' on' : ''}">${ico(d.tv ? 'tv' : 'speaker', 18)}</span><span class="st-tt"><b>${esc(d.name)}</b><span class="k">${esc(status)}</span></span>${power}</div>${sources}${play || vol ? `<div class="dv-ctl">${play}${vol}</div>` : ''}</div>`;
}

function toggle(d) {
  return `<div class="st-t${d.on ? ' on' : ''}" data-act="ent:${esc(d.id)}" style="cursor:pointer"><span class="st-ti${d.on ? ' on' : ''}">${ico('plug', 16)}</span><span class="st-tt"><b>${esc(d.name)}</b></span><button class="st-sw${d.on ? ' on' : ''}" role="switch" aria-checked="${d.on}" aria-label="${esc(d.name)}" data-act="dv:power" data-id="${esc(d.id)}" data-val="${d.on ? 0 : 1}"></button></div>`;
}

function select(d) {
  return `<div class="rm-row"><span class="rm-rl" data-act="ent:${esc(d.id)}" style="cursor:pointer">${esc(d.name)}</span><select class="dv-sel" data-dvsel="${esc(d.id)}" aria-label="${esc(d.name)}">${d.options.map((o) => `<option value="${esc(o)}"${o === d.value ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
}

function stepper(d) {
  const unit = d.kind === 'climate' ? ' °C' : d.unit ? ` ${d.unit}` : '';
  const sub = d.kind === 'climate' && d.cur != null ? `<span class="k" style="display:block;font-size:11px">jetzt ${fmt(d.cur, 1)} °C</span>` : '';
  return `<div class="rm-row"><span class="rm-rl" data-act="ent:${esc(d.id)}" style="cursor:pointer">${esc(d.name)}${sub}</span><span class="rm-step"><button class="nav3d" data-act="dv:value" data-id="${esc(d.id)}" data-dir="-1" aria-label="${esc(d.name)} senken" ${d.v <= d.min ? 'disabled' : ''}>−</button><b ${zNum(d.kind === 'climate' ? climateState(d.mode, d.cur, d.v) : null)}>${num(d.v, d.step)}<span class="rm-unit">${esc(unit)}</span></b><button class="nav3d" data-act="dv:value" data-id="${esc(d.id)}" data-dir="1" aria-label="${esc(d.name)} erhöhen" ${d.v >= d.max ? 'disabled' : ''}>+</button></span></div>`;
}

function runner(d) {
  return `<div class="rm-row"><span class="rm-rl" data-act="ent:${esc(d.id)}" style="cursor:pointer">${esc(d.name)}</span><button class="nav3d" data-act="dv:run" data-id="${esc(d.id)}" style="height:32px;border-radius:10px;padding:0 12px;gap:6px;font-size:12.5px">${ico('play', 14)}${d.kind === 'scene' ? 'Aktivieren' : 'Starten'}</button></div>`;
}

/** Karte „Geräte“. Leer, wenn der Raum keine Geräte hat. */
export function geraeteCard(D, room, ui, ctx = {}) {
  const list = (D.devices || []).filter((d) => d.room === room.slug)
    .sort((a, b) => (ORDER[a.kind] - ORDER[b.kind]) || (b.tv - a.tv) || a.name.localeCompare(b.name, 'de'));
  if (!list.length) return '';
  const err = ui?.dvErr && Date.now() - ui.dvErr.at < 8000 ? `<div class="rm-err" role="alert">${esc(ui.dvErr.text)}</div>` : '';
  const part = (f) => list.filter(f).map((d) => ({ media_player: media, switch: toggle, fan: toggle, select, number: stepper, climate: stepper, scene: runner, script: runner })[d.kind](d)).join('');
  const meds = part((d) => d.kind === 'media_player');
  const tiles = part((d) => d.kind === 'switch' || d.kind === 'fan');
  const rows = part((d) => ['select', 'number', 'climate', 'scene', 'script'].includes(d.kind));
  const parts = {
    kopf: head('tv', 'Geräte') + err,
    medien: meds ? `<div class="dv-body">${meds}</div>` : '',
    schalter: tiles ? `<div class="rm-list">${tiles}</div>` : '',
    regler: rows ? `<div class="dv-rows">${rows}</div>` : '',
  };
  const own = innerGrid(`raum-${room.slug}.geraete`, parts, ctx);
  return card('rm-card', own || `${parts.kopf}<div class="dv-body">${meds}${parts.schalter}${parts.regler}</div>`,
    'display:flex;flex-direction:column;gap:8px;padding:12px 16px;overflow-y:auto');
}

function applyLocal(d, op, value) {
  if (op === 'power') { d.on = value; if (d.kind === 'media_player') d.state = value ? 'on' : 'off'; }
  else if (op === 'mute') d.muted = value;
  else if (op === 'vol_step') d.vol = Math.max(0, Math.min(1, Math.round(((d.vol ?? 0) + 0.05 * value) * 100) / 100));
  else if (op === 'source') d.source = value;
  else if (op === 'play_pause') { d.playing = !d.playing; d.state = d.playing ? 'playing' : 'paused'; }
  else if (op === 'option') d.value = value;
  else if (op === 'value') d.v = value;
}

/** Bedienung eines Geräts: sofort in der Anzeige, dann an den Server. Mit Beispieldaten ändert sich nur die Vorschau. */
export function deviceAction(ui, D, op, ds, draw) {
  const d = (D.devices || []).find((x) => x.id === ds.id);
  if (!d) return;
  let value;
  if (['power', 'mute'].includes(op)) value = ds.val === '1';
  else if (op === 'vol_step') value = Number(ds.dir || ds.val);
  else if (op === 'value') value = Math.max(d.min, Math.min(d.max, Math.round((d.v + Number(ds.dir) * d.step) * 100) / 100));
  else if (['source', 'option'].includes(op)) value = ds.val;
  const before = JSON.parse(JSON.stringify(d));
  applyLocal(d, op, value);
  if (D.demo) return;
  ui.dvErr = null;
  fetch(ui.api('api/home/device'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: d.id, op, value: value ?? null }) })
    .then(async (r) => { if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`); } })
    .catch((e) => { Object.assign(d, before); ui.dvErr = { text: String(e.message || e), at: Date.now() }; setTimeout(draw, 8100); draw(); });
}
