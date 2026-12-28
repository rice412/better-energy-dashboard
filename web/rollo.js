import { esc } from './util.js';
import { homeData } from './start.js';
import { gearButton, openLabels } from './labels.js';

// Popup je Rollo, angelehnt an den Dialog in Home Assistant: Stand, großer Schieber für die Position,
// Öffnen / Stopp / Schließen und Schnellwerte. Es hängt neben der Seite und wird nur in seinen Werten
// aktualisiert, damit ein laufendes Ziehen nicht durch neue Live-Daten abbricht.

const PRESETS = [0, 25, 75, 100];
const HOLD_MS = 4000;   // so lange bleibt der gewählte Wert stehen, falls Home Assistant noch den alten meldet

let ui = null, box = null, id = null;
let drag = null;        // Wert während des Ziehens
let sent = null;        // { v, from, at } zuletzt geschickte Position
let err = '';

const svg = (d) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
const find = (D, eid) => D.covers.find((c) => c.id === eid);
const title = (D, c) => {
  if (c.group) return { name: c.name, room: c.members ? `${c.members} Rollos` : 'Gruppe' };
  return { name: c.name, room: D.rooms.find((r) => r.slug === c.room)?.name || c.room };
};

function since(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.floor(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.floor(s / 3600)} Std.`;
  const d = Math.floor(s / 86400);
  return `vor ${d} Tag${d === 1 ? '' : 'en'}`;
}

export function openRollo(appUi, eid) {
  ui = appUi;
  closeRollo();
  const D = homeData(ui.S);
  const c = find(D, eid);
  if (!c) return;
  id = eid;
  const can = { pos: true, stop: true, ...(c.can || {}) };
  const t = title(D, c);
  box = document.createElement('div');
  box.className = 'cv-back';
  box.innerHTML = `<div class="cv-pop card" role="dialog" aria-modal="true" aria-label="${esc(t.name)}">
<div class="cv-head"><button class="nav3d cv-x" data-cv="exit" aria-label="Fenster schließen">${svg('M6 6l12 12M18 6L6 18')}</button><span class="cv-title"><span class="k">${esc(t.room)}</span><b>${esc(t.name)}</b></span>${gearButton('data-cv="labels"')}</div>
<div class="cv-state"><b class="num"></b><span class="k"></span></div>
<div class="cv-main">${can.pos ? '<div class="cv-slider" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="100"><i class="cv-blind"><em></em></i></div>' : ''}
<div class="cv-side"><button class="nav3d" data-cv="open" aria-label="Öffnen">${svg('M6 15l6-6 6 6')}</button>${can.stop ? `<button class="nav3d" data-cv="stop" aria-label="Stopp">${svg('M7 7h10v10H7z')}</button>` : ''}<button class="nav3d" data-cv="close" aria-label="Schließen">${svg('M6 9l6 6 6-6')}</button></div></div>
${can.pos ? `<div class="cv-pre">${PRESETS.map((v) => `<button class="nav3d" data-cv="pos" data-val="${v}">${v} %</button>`).join('')}</div>` : ''}
<div class="cv-members"></div><div class="cv-err" role="alert"></div></div>`;
  document.getElementById('stage').appendChild(box);
  box.addEventListener('click', onClick);
  const sl = box.querySelector('.cv-slider');
  if (sl) {
    sl.addEventListener('pointerdown', (e) => { sl.setPointerCapture?.(e.pointerId); drag = valueAt(sl, e); paint(); });
    sl.addEventListener('pointermove', (e) => { if (drag != null) { drag = valueAt(sl, e); paint(); } });
    sl.addEventListener('pointerup', () => { if (drag != null) { const v = drag; drag = null; setPos(v); } });
    sl.addEventListener('pointercancel', () => { drag = null; paint(); });
    sl.addEventListener('keydown', (e) => {
      const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key];
      if (!step) return;
      e.preventDefault();
      setPos(clamp(Number(sl.getAttribute('aria-valuenow')) + step));
    });
  }
  paint();
}

export function closeRollo() {
  box?.remove();
  box = null; id = null; drag = null; sent = null; err = '';
}

/** Nach jedem Neuzeichnen der Seite: Werte im offenen Popup nachführen. */
export function syncRollo() { if (box) paint(); }

/** Oben im Schieber = 100 % offen. Rechnet über das Rechteck, passt damit auch zur skalierten Anzeige. */
function valueAt(el, e) {
  const r = el.getBoundingClientRect();
  return clamp((1 - (e.clientY - r.top) / r.height) * 100);
}

function paint() {
  const D = homeData(ui.S);
  const c = find(D, id);
  if (!c) { closeRollo(); return; }
  if (sent && (c.pos !== sent.from || c.moving || Date.now() - sent.at > HOLD_MS)) sent = null;
  const v = drag ?? sent?.v ?? c.pos;
  const state = c.moving === 'opening' ? 'Öffnet …' : c.moving === 'closing' ? 'Schließt …' : v <= 0 ? 'Geschlossen' : 'Offen';
  box.querySelector('.cv-state b').textContent = v > 0 && v < 100 ? `${state} · ${v} %` : state;
  box.querySelector('.cv-state .k').textContent = c.changed ? since(c.changed) : '';
  const sl = box.querySelector('.cv-slider');
  if (sl) {
    sl.style.setProperty('--shut', `${100 - v}%`);
    sl.setAttribute('aria-valuenow', v);
    sl.setAttribute('aria-valuetext', `${v} % offen`);
    sl.classList.toggle('drag', drag != null);
  }
  box.querySelectorAll('[data-cv="pos"]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.val) === v)));
  const mem = (c.member_ids || []).map((m) => find(D, m)).filter(Boolean);
  const html = mem.map((m) => { const t = title(D, m); return `<button class="cv-m" data-cv="member" data-id="${esc(m.id)}"><span>${esc(t.room)} · ${esc(t.name)}</span><b class="num">${m.pos} %</b></button>`; }).join('');
  const list = box.querySelector('.cv-members');
  if (list.dataset.html !== html) { list.dataset.html = html; list.innerHTML = html; }
  box.querySelector('.cv-err').textContent = err;
}

function onClick(e) {
  if (e.target === box) { closeRollo(); return; }
  const b = e.target.closest('[data-cv]');
  if (!b) return;
  const op = b.dataset.cv;
  if (op === 'exit') closeRollo();
  else if (op === 'member') openRollo(ui, b.dataset.id);
  else if (op === 'labels') { const c = find(homeData(ui.S), id); openLabels(ui, id, c?.name || id); }
  else if (op === 'pos') setPos(Number(b.dataset.val));
  else { sent = null; send(op); }
}

function setPos(v) {
  const c = find(homeData(ui.S), id);
  if (!c) return;
  sent = { v, from: c.pos, at: Date.now() };
  send('position', v);
  setTimeout(syncRollo, HOLD_MS + 100);
}

async function send(op, value) {
  const eid = id;
  const D = homeData(ui.S);
  err = '';
  if (D.demo) {   // Beispieldaten: nur die Vorschau ändert sich
    const c = find(D, eid);
    if (op === 'open') c.pos = 100;
    if (op === 'close') c.pos = 0;
    if (op === 'position') c.pos = value;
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
    sent = null;
    paint();
  }
}

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeRollo(); });
window.addEventListener('hashchange', closeRollo);
