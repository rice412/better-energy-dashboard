import { esc, fmt } from './util.js';
import { homeData, hasPopup } from './start.js';
import { gearButton, openLabels } from './labels.js';
import { openSensor } from './sensor.js';
import { openLicht } from './licht.js';
import { openRollo } from './rollo.js';

// Popup für jede Entität im Dashboard, angelehnt an den Dialog in Home Assistant:
// Zustand, passende Bedienung je Art, Verlauf, Aktivität (Logbuch), Attribute und das Zahnrad für die Labels.
// Lichter mit Helligkeit/Farbe, Rollläden und Sensoren haben eigene Popups; openEntity leitet dorthin weiter.

const REFRESH_MS = 3000;
const ARM_MS = 4000;
const STATES = {
  on: 'An', off: 'Aus', open: 'Offen', closed: 'Geschlossen', opening: 'Öffnet …', closing: 'Schließt …', locked: 'Abgeschlossen',
  unlocked: 'Aufgeschlossen', locking: 'Schließt ab …', unlocking: 'Schließt auf …', jammed: 'Blockiert', playing: 'Spielt', paused: 'Pause',
  idle: 'Bereit', standby: 'Standby', buffering: 'Lädt …', unavailable: 'Nicht verfügbar', unknown: 'Unbekannt', heat: 'Heizen', cool: 'Kühlen',
  auto: 'Automatik', heat_cool: 'Heizen/Kühlen', dry: 'Entfeuchten', fan_only: 'Lüften', home: 'Zuhause', not_home: 'Unterwegs',
  comfort: 'Komfort', eco: 'Eco', boost: 'Boost', away: 'Abwesend', sleep: 'Schlafen', activity: 'Aktivität', none: 'Keine',
  cleaning: 'Reinigt', docked: 'Angedockt', returning: 'Kehrt zurück', error: 'Fehler', above_horizon: 'Über dem Horizont', below_horizon: 'Unter dem Horizont',
};
const PRESS = new Set(['button', 'input_button', 'scene']);   // Zustand ist der Zeitpunkt des letzten Drückens

let ui = null, box = null, eid = '', info = null, log = null, err = '', timer = null, req = 0, armed = 0;

const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = { power: 'M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0', play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14', prev: 'M18 6L9 12l9 6zM6 6v12', next: 'M6 6l9 6-9 6zM18 6v12', mute: 'M11 5L6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6', vol: 'M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7' };

function ago(iso) {
  const t = typeof iso === 'number' ? iso : Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  const d = Math.floor(s / 86400);
  return d < 7 ? `vor ${d} Tag${d === 1 ? '' : 'en'}` : new Date(t).toLocaleDateString('de-DE');
}
const clock = (t) => new Date(typeof t === 'number' ? t : Date.parse(t)).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Zustand in Worten, mit Einheit. */
function stateText(x) {
  const s = x.state, a = x.attributes;
  if (PRESS.has(x.domain) && s && !STATES[s]) return Number.isFinite(Date.parse(s)) ? `Zuletzt ${ago(s)}` : s;
  if (x.domain === 'automation' && s !== 'unavailable') return `${s === 'on' ? 'Aktiv' : 'Deaktiviert'}${a.last_triggered ? ` · zuletzt ${ago(a.last_triggered)}` : ''}`;
  if (x.domain === 'script' && s === 'on') return 'Läuft';
  if (x.domain === 'script' && s === 'off') return a.last_triggered ? `Zuletzt ${ago(a.last_triggered)}` : 'Bereit';
  if (s != null && s !== '' && !Number.isNaN(Number(s))) return `${fmt(Number(s), Number(s) % 1 ? 1 : 0)}${a.unit_of_measurement ? ` ${a.unit_of_measurement}` : ''}`;
  return STATES[s] || s || '–';
}

/**
 * Öffnet das passende Popup. Lichter mit Helligkeit/Farbe, Rollläden und Sensoren haben eigene,
 * alles andere bekommt das allgemeine Popup.
 */
export function openEntity(appUi, id, title = '') {
  const d = id.split('.')[0];
  const D = homeData(appUi.S);
  const lt = d === 'light' && D.lights.find((l) => l.id === id);
  if (lt && hasPopup(lt)) { openLicht(appUi, id); return; }
  if (d === 'cover' && D.covers.some((c) => c.id === id)) { openRollo(appUi, id); return; }
  if (d === 'sensor' || d === 'binary_sensor') { openSensor(appUi, [id], title); return; }
  ui = appUi;
  closeEntity();
  eid = id;
  box = document.createElement('div');
  box.className = 'cv-back';
  box.innerHTML = '<div class="cv-pop card en-pop" role="dialog" aria-modal="true" aria-label="Entität"><div class="en-body"></div></div>';
  document.getElementById('stage').appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('change', onChange);
  load(true);
  timer = setInterval(() => load(false), REFRESH_MS);
}

export function closeEntity() {
  box?.remove();
  clearInterval(timer);
  box = null; info = null; log = null; err = ''; timer = null; armed = 0; req++;
}

async function load(withLog) {
  const my = ++req;
  if (!info) paint();
  if (ui.S?.home?.demo) { err = 'In der Vorschau mit Beispieldaten gibt es dieses Fenster nicht.'; paint(); clearInterval(timer); return; }
  try {
    const r = await fetch(ui.api(`api/entity?id=${encodeURIComponent(eid)}`));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `Fehler ${r.status}`);
    if (my !== req || !box) return;
    info = j;
    if (withLog) loadLog();
    paint();
  } catch (e) {
    if (my === req && box) { err = e.message || String(e); paint(); }
  }
}

async function loadLog() {
  const id = eid;
  try {
    const r = await fetch(ui.api(`api/entity/logbook?id=${encodeURIComponent(id)}`));
    const j = await r.json().catch(() => ({}));
    if (id === eid && box) { log = r.ok ? j.entries || [] : []; paint(); }
  } catch { if (id === eid && box) { log = []; paint(); } }
}

async function send(service, value) {
  err = '';
  try {
    const r = await fetch(ui.api('api/entity/action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: eid, service, value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `Fehler ${r.status}`);
  } catch (e) { err = `Nicht ausgeführt: ${e.message || e}`; }
  setTimeout(() => load(false), 400);
  setTimeout(() => { if (box) loadLog(); }, 1500);
  paint();
}

function onClick(e) {
  if (e.target === box) { closeEntity(); return; }
  const b = e.target.closest('[data-en]');
  if (!b || b.disabled) return;
  const op = b.dataset.en;
  if (op === 'exit') closeEntity();
  else if (op === 'labels') openLabels(ui, eid, info?.name || eid);
  else if (op === 'history') openSensor(ui, [eid], info?.name || eid);
  else if (op === 'trigger') {   // Ausführen braucht zwei Tipps
    if (armed && Date.now() - armed < ARM_MS) { armed = 0; send('trigger'); } else { armed = Date.now(); paint(); setTimeout(paint, ARM_MS + 50); }
  } else if (op === 'step') {
    const a = info.attributes, key = b.dataset.key, step = Number(a[b.dataset.stepkey] || b.dataset.def || 1);
    const cur = Number(a[key] ?? info.state);
    const lo = Number(a[b.dataset.min] ?? -Infinity), hi = Number(a[b.dataset.max] ?? Infinity);
    const v = Math.min(hi, Math.max(lo, Math.round((cur + Number(b.dataset.dir) * step) * 100) / 100));
    if (Number.isFinite(v)) send(b.dataset.svc, v);
  } else {
    const raw = b.dataset.val;
    send(op, raw === undefined ? undefined : raw === 'true' ? true : raw === 'false' ? false : b.dataset.num ? Number(raw) : raw);
  }
}

function onChange(e) {
  const el = e.target;
  if (!el.dataset.en) return;
  send(el.dataset.en, el.dataset.num ? Number(el.value) / Number(el.dataset.scale || 1) : el.value);
}

// --- Bedienung je Art -----------------------------------------------------------------------

const btn = (svc, label, extra = '', val) => `<button class="nav3d en-btn${extra.includes('on') ? ' on' : ''}" data-en="${svc}"${val !== undefined ? ` data-val="${esc(String(val))}"` : ''}>${label}</button>`;
const chips = (svc, list, cur, label) => `<div class="en-sec"><span class="k">${label}</span><div class="en-chips">${list.map((o) => `<button class="nav3d" data-en="${svc}" data-val="${esc(o)}" aria-pressed="${o === cur}">${esc(STATES[o] || o)}</button>`).join('')}</div></div>`;
const picker = (svc, list, cur, label) => (list.length <= 6 ? chips(svc, list, cur, label)
  : `<div class="en-sec"><span class="k">${label}</span><select class="en-sel" data-en="${svc}" aria-label="${label}">${list.map((o) => `<option${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`);
function stepper(svc, label, v, unit, keys) {
  return `<div class="rm-row"><span class="rm-rl">${label}</span><span class="rm-step"><button class="nav3d" data-en="step" data-svc="${svc}" data-dir="-1" ${keys} aria-label="${label} senken">−</button><b class="num">${v == null ? '–' : fmt(v, v % 1 ? 1 : 0)}<span class="rm-unit">${unit}</span></b><button class="nav3d" data-en="step" data-svc="${svc}" data-dir="1" ${keys} aria-label="${label} erhöhen">+</button></span></div>`;
}
const power = (on, offSvc = 'turn_off', onSvc = 'turn_on') => `<button class="nav3d lt-pw en-pw${on ? ' on' : ''}" data-en="${on ? offSvc : onSvc}" role="switch" aria-checked="${on}" aria-label="Ein oder aus">${svg(ICON.power, 28)}</button>`;

function controls(x) {
  const a = x.attributes, s = x.state, d = x.domain, can = new Set(x.services);
  const na = s === 'unavailable';
  if (na) return '';
  if (['switch', 'input_boolean', 'light', 'siren', 'humidifier'].includes(d)) return `<div class="en-main">${power(s === 'on')}</div>`;
  if (d === 'fan') {
    const pct = a.percentage;
    return `<div class="en-main">${power(s === 'on')}</div>${pct != null && can.has('set_percentage') ? `<div class="en-sec"><span class="k">Stufe ${fmt(pct, 0)} %</span><input type="range" class="en-range" min="0" max="100" step="${a.percentage_step || 1}" value="${pct}" data-en="set_percentage" data-num="1" aria-label="Stufe"></div>` : ''}`;
  }
  if (d === 'automation') {
    const sure = armed && Date.now() - armed < ARM_MS;
    return `<div class="en-main">${power(s === 'on')}<button class="nav3d en-btn${sure ? ' sure' : ''}" data-en="trigger">${sure ? 'Sicher? Nochmal tippen' : `${svg(ICON.play, 16)} Ausführen`}</button></div>`;
  }
  if (d === 'script') return `<div class="en-main">${s === 'on' ? btn('turn_off', 'Stoppen') : btn('turn_on', `${svg(ICON.play, 16)} Ausführen`)}</div>`;
  if (d === 'scene') return `<div class="en-main">${btn('turn_on', `${svg(ICON.play, 16)} Aktivieren`)}</div>`;
  if (d === 'button' || d === 'input_button') return `<div class="en-main">${btn('press', 'Drücken')}</div>`;
  if (d === 'lock') return `<div class="en-main">${btn('lock', 'Abschließen', s === 'locked' ? 'on' : '')}${btn('unlock', 'Aufschließen', s === 'unlocked' ? 'on' : '')}${x.features & 1 ? btn('open', 'Öffnen') : ''}</div>`;
  if (d === 'valve') return `<div class="en-main">${btn('open_valve', 'Öffnen', s === 'open' ? 'on' : '')}${btn('close_valve', 'Schließen', s === 'closed' ? 'on' : '')}</div>`;
  if (d === 'vacuum') return `<div class="en-main">${btn('start', `${svg(ICON.play, 16)} Start`)}${btn('pause', 'Pause')}${btn('return_to_base', 'Zur Station')}</div>`;
  if (d === 'select' || d === 'input_select') return picker('select_option', a.options || [], s, 'Auswahl');
  if (d === 'number' || d === 'input_number') {
    const v = Number(s), unit = a.unit_of_measurement ? ` ${a.unit_of_measurement}` : '';
    const range = Number.isFinite(v) && a.max - a.min <= 1000 ? `<input type="range" class="en-range" min="${a.min}" max="${a.max}" step="${a.step || 1}" value="${v}" data-en="set_value" data-num="1" aria-label="Wert">` : '';
    return `${stepper('set_value', 'Wert', Number.isFinite(v) ? v : null, unit, 'data-key="__state" data-stepkey="step" data-min="min" data-max="max"')}${range}`;
  }
  if (d === 'climate' || d === 'water_heater') {
    const t = a.temperature;
    return `${a.current_temperature != null ? `<div class="en-cur k">Aktuell ${fmt(a.current_temperature, 1)} °C</div>` : ''}${t != null ? stepper('set_temperature', 'Solltemperatur', t, ' °C', 'data-key="temperature" data-stepkey="target_temp_step" data-def="0.5" data-min="min_temp" data-max="max_temp"') : ''}
${(a.hvac_modes || []).length ? chips('set_hvac_mode', a.hvac_modes, s, 'Betriebsart') : ''}${(a.preset_modes || []).length ? picker('set_preset_mode', a.preset_modes, a.preset_mode, 'Voreinstellung') : ''}`;
  }
  if (d === 'media_player') {
    const on = !['off', 'standby'].includes(s), f = x.features;
    const play = on && (f & 16385) ? `<div class="en-main">${f & 16 ? btn('media_previous_track', svg(ICON.prev, 18)) : ''}${btn('media_play_pause', svg(s === 'playing' ? ICON.pause : ICON.play, 18))}${f & 32 ? btn('media_next_track', svg(ICON.next, 18)) : ''}</div>` : '';
    const vol = on && (f & 4) && a.volume_level != null ? `<div class="en-sec"><span class="k">Lautstärke ${Math.round(a.volume_level * 100)} %</span><div class="en-vol">${f & 8 ? `<button class="nav3d en-btn${a.is_volume_muted ? ' on' : ''}" data-en="volume_mute" data-val="${!a.is_volume_muted}" aria-label="Stumm">${svg(a.is_volume_muted ? ICON.mute : ICON.vol, 18)}</button>` : ''}<input type="range" class="en-range" min="0" max="100" value="${Math.round(a.volume_level * 100)}" data-en="volume_set" data-num="1" data-scale="100" aria-label="Lautstärke"></div></div>` : '';
    const src = on && (f & 2048) && (a.source_list || []).length ? picker('select_source', a.source_list, a.source, 'Quelle') : '';
    const title = a.media_title ? `<div class="en-cur"><b>${esc(a.media_title)}</b>${a.media_artist ? `<span class="k"> · ${esc(a.media_artist)}</span>` : ''}</div>` : '';
    return `${(f & 384) ? `<div class="en-main">${power(on)}</div>` : ''}${title}${play}${vol}${src}`;
  }
  return '';
}

// --- Darstellung ------------------------------------------------------------------------------

function paint() {
  if (!box) return;
  // Während ein Schieber oder eine Auswahl bedient wird, nicht neu zeichnen
  const act = document.activeElement;
  if (info && box.contains(act) && (act.matches('input[type=range]') || act.matches('select'))) return;
  let body = `<div class="cv-head"><button class="nav3d cv-x" data-en="exit" aria-label="Fenster schließen">${svg('M6 6l12 12M18 6L6 18')}</button><span class="cv-title"><span class="k">${esc(info?.area || eid)}</span><b>${esc(info?.name || 'Lädt …')}</b></span>${info ? gearButton('data-en="labels"') : ''}</div>`;
  if (info) {
    const attrs = Object.entries(info.attributes);
    const logHtml = log == null ? '<span class="k">Lädt …</span>' : log.length ? log.slice(0, 12).map((r) => `<div class="sn-ch"><b>${esc(r.message || STATES[r.state] || r.state || '')}</b>${r.by ? `<span class="k">durch ${esc(r.by)}</span>` : ''}<span class="k" style="margin-left:auto">${r.when ? `${clock(r.when)} · ${ago(r.when)}` : ''}</span></div>`).join('') : '<span class="k">Keine Einträge in den letzten 24 Stunden</span>';
    body += `<div class="cv-state"><b class="num">${esc(stateText(info))}</b><span class="k">${info.last_changed ? `Geändert ${ago(info.last_changed)}` : ''}</span></div>
${controls(info)}
<button class="nav3d en-hist" data-en="history">Verlauf anzeigen <span aria-hidden="true">›</span></button>
<div class="en-sec"><span class="k">Aktivität (24 Std.)</span><div class="sn-list">${logHtml}</div></div>
${attrs.length ? `<details class="en-attr"><summary>Attribute (${attrs.length})</summary>${attrs.map(([k, v]) => `<div class="en-kv"><span class="k">${esc(k)}</span><span>${esc(typeof v === 'object' ? JSON.stringify(v) : String(v))}</span></div>`).join('')}</details>` : ''}`;
  }
  if (err) body += `<div class="cv-err" role="alert">${esc(err)}</div>`;
  const open = box.querySelector('.en-attr')?.open;
  box.querySelector('.en-body').innerHTML = body;
  if (open) box.querySelector('.en-attr').open = true;
}

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeEntity(); });
window.addEventListener('hashchange', closeEntity);
