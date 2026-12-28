import { esc } from './util.js';
import { homeData, hasPopup } from './start.js';
import { gearButton, openLabels } from './labels.js';

// Popup je Licht, angelehnt an den Dialog in Home Assistant: großer Helligkeitsschieber, Ein/Aus,
// je nach Licht Farbtemperatur, Farbe (Farbton, Sättigung, Schnellfarben) und Effekte.
// Wie beim Rollo-Popup hängt es neben der Seite und wird nur in seinen Werten nachgeführt,
// damit ein laufendes Ziehen nicht durch neue Live-Daten abbricht.

const HOLD_MS = 4000;   // so lange bleibt ein geschickter Wert stehen, falls Home Assistant noch den alten meldet
const SWATCHES = [[35, 45], [0, 100], [28, 100], [52, 100], [120, 90], [180, 90], [220, 100], [275, 90], [320, 80], [0, 0]];
const NAMES = ['Warmweiß', 'Rot', 'Orange', 'Gelb', 'Grün', 'Cyan', 'Blau', 'Lila', 'Pink', 'Weiß'];
const DEMO_FX = ['Solid', 'Blink', 'Breathe', 'Rainbow', 'Fire 2012', 'Colorloop'];

let ui = null, box = null, id = null;
let drag = null;        // { key, v } während des Ziehens
const pending = {};     // key -> { v, at }
let effects = null;     // Effektliste, kommt beim Öffnen vom Server
let err = '';

const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const POWER = 'M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0';
const find = (D, eid) => D.lights.find((l) => l.id === eid);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Ungefähre Lichtfarbe einer Farbtemperatur, nur für die Anzeige. */
function kelvinCss(k) {
  const t = clamp((k - 2000) / 4500, 0, 1);
  const mix = (a, b) => Math.round(a + (b - a) * t);
  return `rgb(${mix(255, 205)},${mix(160, 225)},${mix(70, 255)})`;
}

function since(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  const d = Math.floor(s / 86400);
  return `vor ${d} Tag${d === 1 ? '' : 'en'}`;
}

/** Bereiche der Schieber: Helligkeit senkrecht, die übrigen waagerecht. */
function range(key, l) {
  if (key === 'bri') return [1, 100];
  if (key === 'ct') return [l.ct.min, l.ct.max];
  if (key === 'hue') return [0, 360];
  return [0, 100];   // sat
}

/** Aktueller Wert eines Schiebers: erst Ziehen, dann der gerade geschickte Wert, dann Home Assistant. */
function cur(key, l) {
  if (drag && drag.key === key) return drag.v;
  const p = pending[key];
  const ha = key === 'bri' ? (l.on ? l.bri : 0) : key === 'ct' ? l.ct?.v : key === 'hue' ? l.hs?.[0] : l.hs?.[1];
  const tol = key === 'ct' ? 30 : 2;
  if (p && Date.now() - p.at < HOLD_MS && !(ha != null && Math.abs(ha - p.v) <= tol)) return p.v;
  delete pending[key];
  return ha;
}

export function openLicht(appUi, eid) {
  ui = appUi;
  closeLicht();
  const D = homeData(ui.S);
  const l = find(D, eid);
  if (!l || !hasPopup(l)) return;
  id = eid;
  const room = D.rooms.find((r) => r.slug === l.room)?.name || l.room;
  const c = l.can;
  const hslider = (key, label) => `<div class="lt-h lt-${key}" data-key="${key}" role="slider" tabindex="0" aria-label="${label}"><i></i></div>`;
  box = document.createElement('div');
  box.className = 'cv-back';
  box.innerHTML = `<div class="cv-pop card lt-pop" role="dialog" aria-modal="true" aria-label="${esc(l.name)}">
<div class="cv-head"><button class="nav3d cv-x" data-lt="exit" aria-label="Fenster schließen">${svg('M6 6l12 12M18 6L6 18')}</button><span class="cv-title"><span class="k">${esc(room)}</span><b>${esc(l.name)}</b></span>${gearButton('data-lt="labels"')}</div>
<div class="cv-state"><b class="num"></b><span class="k"></span></div>
<div class="cv-main">${c.bri ? `<div class="lt-v${c.color || c.ct ? ' short' : ''}" data-key="bri" role="slider" tabindex="0" aria-label="Helligkeit" aria-valuemin="1" aria-valuemax="100"><i></i><b class="num"></b></div>` : ''}
<button class="nav3d lt-pw" data-lt="toggle" role="switch" aria-label="Ein oder aus">${svg(POWER, 28)}</button></div>
${c.ct ? `<div class="lt-sec"><span class="k">Farbtemperatur</span>${hslider('ct', 'Farbtemperatur')}<div class="lt-ends k"><span>warm</span><span class="lt-val"></span><span>kalt</span></div></div>` : ''}
${c.color ? `<div class="lt-sec"><span class="k">Farbe</span><div class="lt-sw">${SWATCHES.map(([h, s], i) => `<button data-lt="sw" data-h="${h}" data-s="${s}" aria-label="${NAMES[i]}" title="${NAMES[i]}" style="background:hsl(${h},${s}%,${s ? 55 : 96}%)"></button>`).join('')}</div>${hslider('hue', 'Farbton')}${hslider('sat', 'Sättigung')}</div>` : ''}
${c.fx ? '<div class="lt-sec"><label class="k" for="lt-fx">Effekt</label><select id="lt-fx" class="lt-fx" aria-label="Effekt"><option>Lädt …</option></select></div>' : ''}
<div class="cv-err" role="alert"></div></div>`;
  document.getElementById('stage').appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('change', (e) => { if (e.target.matches('.lt-fx') && e.target.value) send('effect', e.target.value); });
  box.querySelectorAll('[data-key]').forEach(bindSlider);
  if (c.fx) loadEffects(eid, D.demo);
  paint();
}

export function closeLicht() {
  box?.remove();
  box = null; id = null; drag = null; effects = null; err = '';
  Object.keys(pending).forEach((k) => delete pending[k]);
}

export function syncLicht() { if (box) paint(); }

async function loadEffects(eid, demo) {
  if (demo) { effects = DEMO_FX; paint(); return; }
  try {
    const r = await fetch(ui.api(`api/home/light_effects?id=${encodeURIComponent(eid)}`));
    if (!r.ok) throw new Error(r.status);
    if (id === eid) { effects = (await r.json()).effects || []; paint(); }
  } catch { if (id === eid) { effects = []; paint(); } }
}

function bindSlider(el) {
  const key = el.dataset.key;
  const vertical = key === 'bri';
  const at = (e) => {
    const l = find(homeData(ui.S), id);
    const [lo, hi] = range(key, l);
    const r = el.getBoundingClientRect();
    const t = vertical ? 1 - (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    return Math.round(lo + clamp(t, 0, 1) * (hi - lo));
  };
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture?.(e.pointerId); drag = { key, v: at(e) }; paint(); });
  el.addEventListener('pointermove', (e) => { if (drag?.key === key) { drag.v = at(e); paint(); } });
  el.addEventListener('pointerup', () => { if (drag?.key === key) { const v = drag.v; drag = null; commit(key, v); } });
  el.addEventListener('pointercancel', () => { drag = null; paint(); });
  el.addEventListener('keydown', (e) => {
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    const l = find(homeData(ui.S), id);
    const [lo, hi] = range(key, l);
    const step = key === 'ct' ? 100 : key === 'hue' ? 10 : 5;
    commit(key, clamp((cur(key, l) ?? lo) + dir * step, lo, hi));
  });
}

/** Wert eines Schiebers abschicken. Farbton und Sättigung gehen zusammen als eine Farbe raus. */
function commit(key, v) {
  const l = find(homeData(ui.S), id);
  if (!l) return;
  pending[key] = { v, at: Date.now() };
  if (key === 'bri') send('brightness', v);
  else if (key === 'ct') send('color_temp', v);
  else {
    const h = key === 'hue' ? v : cur('hue', l) ?? 0;
    const s = key === 'sat' ? v : cur('sat', l) ?? 100;
    pending.hue = { v: h, at: Date.now() }; pending.sat = { v: s, at: Date.now() };
    send('color', [h, s]);
  }
  setTimeout(syncLicht, HOLD_MS + 100);
}

function paint() {
  const D = homeData(ui.S);
  const l = find(D, id);
  if (!l) { closeLicht(); return; }
  const bri = cur('bri', l);
  const ct = l.can.ct ? cur('ct', l) : null;
  const hue = l.can.color ? cur('hue', l) : null;
  const sat = l.can.color ? cur('sat', l) : null;
  const on = bri != null ? bri > 0 : l.on;
  // Anzeigefarbe: Farbe, wenn das Licht im Farbmodus ist, sonst Farbtemperatur, sonst warmes Gelb
  const colorMode = l.can.color && hue != null && (!l.can.ct || pending.hue || (l.mode && l.mode !== 'color_temp'));
  const tint = colorMode ? `hsl(${hue},${sat}%,${60 - sat * 0.1}%)` : ct ? kelvinCss(ct) : '#F5B73B';
  box.querySelector('.cv-state b').textContent = on ? (l.can.bri && bri ? `An · ${bri} %` : 'An') : 'Aus';
  box.querySelector('.cv-state .k').textContent = l.changed ? since(l.changed) : '';
  box.querySelector('.lt-pop').style.setProperty('--tint', tint);
  const pw = box.querySelector('.lt-pw');
  pw.classList.toggle('on', on);
  pw.setAttribute('aria-checked', String(on));
  const v = box.querySelector('.lt-v');
  if (v) {
    v.style.setProperty('--p', `${bri || 0}%`);
    v.querySelector('b').textContent = on && bri ? `${bri} %` : '';
    v.setAttribute('aria-valuenow', bri || 0);
    v.setAttribute('aria-valuetext', on ? `${bri} %` : 'aus');
    v.classList.toggle('drag', drag?.key === 'bri');
    v.classList.toggle('low', (bri || 0) < 18);   // Zahl steht dann auf dem dunklen Grund
  }
  const setH = (key, val) => {
    const el = box.querySelector(`.lt-h[data-key="${key}"]`);
    if (!el) return;
    const [lo, hi] = range(key, l);
    el.style.setProperty('--p', `${val == null ? 50 : ((val - lo) / (hi - lo)) * 100}%`);
    el.setAttribute('aria-valuemin', lo); el.setAttribute('aria-valuemax', hi);
    el.setAttribute('aria-valuenow', val ?? lo);
    el.classList.toggle('drag', drag?.key === key);
    el.classList.toggle('unset', val == null);
  };
  setH('ct', ct);
  setH('hue', hue);
  setH('sat', sat);
  const sl = box.querySelector('.lt-sat');
  if (sl) sl.style.setProperty('--hue', hue ?? 0);
  if (sl) sl.classList.toggle('unset', hue == null);
  const cv = box.querySelector('.lt-val');
  if (cv) cv.textContent = ct ? `${ct} K` : '';
  box.querySelectorAll('[data-lt="sw"]').forEach((b) => b.setAttribute('aria-pressed', String(colorMode && Number(b.dataset.h) === hue && Number(b.dataset.s) === sat)));
  const fx = box.querySelector('.lt-fx');
  if (fx && effects) {
    const want = pending.effect && Date.now() - pending.effect.at < HOLD_MS && pending.effect.v !== l.effect ? pending.effect.v : l.effect;
    const html = `<option value="">${effects.length ? 'Kein Effekt gewählt' : 'Keine Effekte'}</option>${effects.map((f) => `<option${f === want ? ' selected' : ''}>${esc(f)}</option>`).join('')}`;
    if (fx.dataset.html !== html && document.activeElement !== fx) { fx.dataset.html = html; fx.innerHTML = html; }
  }
  box.querySelector('.cv-err').textContent = err;
}

function onClick(e) {
  if (e.target === box) { closeLicht(); return; }
  const b = e.target.closest('[data-lt]');
  if (!b) return;
  const op = b.dataset.lt;
  if (op === 'exit') closeLicht();
  else if (op === 'labels') { const l = find(homeData(ui.S), id); openLabels(ui, id, l?.name || id); }
  else if (op === 'toggle') { delete pending.bri; send('toggle'); }
  else if (op === 'sw') {
    const h = Number(b.dataset.h), s = Number(b.dataset.s);
    pending.hue = { v: h, at: Date.now() }; pending.sat = { v: s, at: Date.now() };
    send('color', [h, s]);
  }
}

async function send(op, value) {
  const eid = id;
  const D = homeData(ui.S);
  err = '';
  if (op === 'effect') pending.effect = { v: value, at: Date.now() };
  if (D.demo) {   // Beispieldaten: nur die Vorschau ändert sich
    const l = find(D, eid);
    if (op === 'toggle') { l.on = !l.on; l.bri = l.on ? (l.bri || 100) : null; }
    if (op === 'brightness') { l.on = true; l.bri = value; }
    if (op === 'color_temp') { l.on = true; l.ct.v = value; l.mode = 'color_temp'; }
    if (op === 'color') { l.on = true; l.hs = value; l.mode = 'hs'; }
    if (op === 'effect') l.effect = value;
    if (l.on && l.can.bri && !l.bri) l.bri = 100;
    paint();
    return;
  }
  paint();
  try {
    const r = await fetch(ui.api('api/home/action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ do: op, ids: [eid], value }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    if (id !== eid) return;
    err = `Nicht geschaltet: ${e.message || e}`;
    Object.keys(pending).forEach((k) => delete pending[k]);
    paint();
  }
}

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLicht(); });
window.addEventListener('hashchange', closeLicht);
