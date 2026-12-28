import { esc, fmt } from './util.js';
import { homeData, ico } from './start.js';
import { gearButton, openLabels } from './labels.js';
import { openEntity } from './entity.js';

// Seite „Kameras“: eine Karte je Kamera mit Livebild, ein Tipp öffnet das Popup mit allen Funktionen des Geräts.
// Livebild als MJPEG über die App (api/camera/stream). Kommt kein Strom an, zeigt die Karte stattdessen alle 2 s ein Standbild.

const REFRESH_MS = 3000;
const SNAP_MS = 2000;
const ARM_MS = 4000;
const PTZ = /_ptz_(left|right|up|down|stop|zoom_in|zoom_out)$/;
const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

let api = (p) => p;
const streamUrl = (e) => api(`api/camera/stream?entity=${encodeURIComponent(e)}`);
const snapUrl = (e) => api(`api/camera/snapshot?entity=${encodeURIComponent(e)}&t=${Date.now()}`);

/** Livebild-Element. Darunter liegt sofort ein Standbild, damit nicht schwarz bleibt, bis das erste Bild des Stroms da ist.
 *  Fällt der Strom aus, wird das Standbild weiter alle 2 s erneuert. */
function videoHtml(entity, cls = '') {
  return `<div class="cam-pair"><img class="cam-img cam-snap ${cls}" data-snap="${esc(entity)}" src="${esc(snapUrl(entity))}" alt="" aria-hidden="true" draggable="false">`
    + `<img class="cam-img cam-live wait ${cls}" data-cam="${esc(entity)}" src="${esc(streamUrl(entity))}" alt="Livebild" draggable="false"></div>`;
}
function watch(root) {
  root.querySelectorAll('img[data-cam]').forEach((img) => {
    if (img.dataset.watch) return;
    img.dataset.watch = '1';
    const snap = img.parentElement?.querySelector('img[data-snap]');
    let live = false, dead = false;
    // Standbild erneuern, solange kein Livebild läuft
    const tick = () => {
      if (!img.isConnected || live) return;
      // Erst laden, dann tauschen: ein fehlgeschlagener Abruf soll das letzte gute Bild nicht löschen
      const next = new Image();
      next.onload = () => { if (snap && img.isConnected) snap.src = next.src; setTimeout(tick, SNAP_MS); };
      next.onerror = () => setTimeout(tick, SNAP_MS);
      next.src = snapUrl(img.dataset.cam);
    };
    setTimeout(tick, SNAP_MS);
    // Bei MJPEG meldet der Browser das erste Bild nicht zuverlässig per load, daher nachsehen
    const check = () => {
      if (!img.isConnected || dead || live) return;
      if (img.naturalWidth > 0) { live = true; img.classList.remove('wait'); return; }
      setTimeout(check, 250);
    };
    check();
    img.addEventListener('error', () => { dead = true; img.classList.add('wait'); });
  });
}

// --- Seite --------------------------------------------------------------------------------------

export function kamerasHtml(S, ui, profile = 'tablet') {
  api = ui.api;
  const D = homeData(S);
  const phone = profile === 'phone';
  const cams = D.cameras || [];
  const roomName = (slug) => D.rooms.find((r) => r.slug === slug)?.name || '';
  const head = `<div class="st-lhead" style="display:flex;align-items:center;gap:12px;flex:none;min-height:36px"><a class="nav3d" href="#/start" style="height:36px;padding:0 12px 0 8px;border-radius:12px">${svg('M15 18l-6-6 6-6', 16)}Start</a><b style="font-size:20px">Kameras</b><span class="k">${cams.length} ${cams.length === 1 ? 'Kamera' : 'Kameras'}</span></div>`;
  const cards = cams.map((c) => {
    const alarm = c.alarm.length ? `<span class="cam-alarm">${ico('motion', 13)} Erkannt</span>` : '';
    return `<section class="card cam-card" data-act="cam:${esc(c.id)}" role="button" tabindex="0" aria-label="${esc(c.name)} öffnen">
<div class="cam-h">${ico('camera', 16)}<b>${esc(c.name)}</b><span class="k">${esc(roomName(c.room))}</span>${alarm}</div>
<div class="cam-view" data-keep>${videoHtml(c.stream)}</div></section>`;
  }).join('');
  const body = cams.length ? `<div class="cam-grid${phone ? ' phone' : ''}${cams.length > 4 ? ' many' : ''}">${cards}</div>` : '<section class="card" style="padding:24px"><span class="k">Keine Kameras gefunden.</span></section>';
  return `<main class="st-lmain cam-main" style="flex:${phone ? '0 0 auto' : '1'};display:flex;flex-direction:column;gap:14px;padding:${phone ? 12 : 14}px;min-height:0">${head}${body}</main>`;
}

/** Nach jedem Zeichnen: neue Livebilder überwachen. */
export function syncCams() {
  const v = document.getElementById('view');
  if (v) watch(v);
}

// --- Popup --------------------------------------------------------------------------------------

let ui = null, box = null, camId = '', info = null, err = '', timer = null, req = 0, hd = true;
const armed = new Map();

export function openCamera(appUi, id) {
  ui = appUi; api = ui.api;
  closeCamera();
  const c = (homeData(ui.S).cameras || []).find((x) => x.id === id);
  if (!c) return;
  camId = id;
  hd = !!c.hd;
  box = document.createElement('div');
  box.className = 'cv-back';
  box.innerHTML = `<div class="cv-pop card cam-pop" role="dialog" aria-modal="true" aria-label="${esc(c.name)}">
<div class="cam-ph"></div>
<div class="cam-big"><div class="cam-vid">${videoHtml(hd ? c.hd : c.stream, 'big')}</div><div class="cam-ptz"></div></div>
<div class="cam-body"></div></div>`;
  document.getElementById('stage').appendChild(box);
  watch(box);
  box.addEventListener('click', onClick);
  box.addEventListener('change', onChange);
  box.addEventListener('pointerdown', onPtzDown);
  box.addEventListener('pointerup', onPtzUp);
  box.addEventListener('pointercancel', onPtzUp);
  load();
  timer = setInterval(load, REFRESH_MS);
}

export function closeCamera() {
  box?.remove();   // entfernt das Livebild, damit endet auch der Strom
  clearInterval(timer);
  box = null; info = null; err = ''; timer = null; req++; armed.clear();
}

async function load() {
  const my = ++req;
  if (ui.S?.home?.demo) { err = 'In der Vorschau mit Beispieldaten gibt es keine Kameras.'; paint(); clearInterval(timer); return; }
  try {
    const r = await fetch(api(`api/camera?id=${encodeURIComponent(camId)}`));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `Fehler ${r.status}`);
    if (my === req && box) { info = j; err = ''; paint(); }
  } catch (e) { if (my === req && box) { err = e.message || String(e); paint(); } }
}

async function send(id, service, value) {
  try {
    const r = await fetch(api('api/entity/action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, service, value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `Fehler ${r.status}`);
  } catch (e) { err = `Nicht ausgeführt: ${e.message || e}`; paint(); }
  setTimeout(load, 500);
}

function setVideo() {
  const c = info || (homeData(ui.S).cameras || []).find((x) => x.id === camId);
  const vid = box.querySelector('.cam-vid');
  vid.innerHTML = videoHtml(hd && c.hd ? c.hd : c.stream, 'big');
  watch(vid);
}

// Schwenken/Neigen/Zoom: gedrückt halten bewegt, loslassen stoppt
let ptzActive = null;
function onPtzDown(e) {
  const b = e.target.closest('[data-ptz]');
  if (!b || !info) return;
  e.preventDefault();
  b.setPointerCapture?.(e.pointerId);
  ptzActive = b;
  b.classList.add('down');
  send(b.dataset.ptz, 'press');
}
function onPtzUp() {
  if (!ptzActive) return;
  ptzActive.classList.remove('down');
  ptzActive = null;
  const stop = info?.entities.find((x) => /_ptz_stop$/.test(x.id));
  if (stop) send(stop.id, 'press');
}

function onClick(e) {
  if (e.target === box) { closeCamera(); return; }
  const b = e.target.closest('[data-cm]');
  if (!b || b.disabled) return;
  const op = b.dataset.cm, id = b.dataset.id;
  if (op === 'exit') closeCamera();
  else if (op === 'hd') { hd = !hd; setVideo(); paint(); }
  else if (op === 'labels') openLabels(ui, info.hd && hd ? info.hd : info.stream, info.name);
  else if (op === 'detail') openEntity(ui, id);
  else if (op === 'confirm') {   // Sirene & Co.: zweiter Tipp innerhalb von 4 s
    const t = armed.get(id);
    if (t && Date.now() - t < ARM_MS) { armed.delete(id); send(id, b.dataset.svc); } else { armed.set(id, Date.now()); paint(); setTimeout(paint, ARM_MS + 50); }
  } else send(id, op, b.dataset.val === undefined ? undefined : b.dataset.num ? Number(b.dataset.val) : b.dataset.val);
}

function onChange(e) {
  const el = e.target;
  if (!el.dataset.cm) return;
  send(el.dataset.id, el.dataset.cm, el.dataset.num ? Number(el.value) : el.value);
}

// --- Inhalt -------------------------------------------------------------------------------------

const BIN = { motion: 'Bewegung', occupancy: 'Belegt', presence: 'Anwesend', sound: 'Geräusch', connectivity: 'Verbindung' };
const name = (x) => `<button class="cam-n" data-cm="detail" data-id="${esc(x.id)}" title="Details">${esc(x.name)}</button>`;
const sw = (x) => `<button class="st-sw${x.state === 'on' ? ' on' : ''}" role="switch" aria-checked="${x.state === 'on'}" aria-label="${esc(x.name)}" data-cm="${x.state === 'on' ? 'turn_off' : 'turn_on'}" data-id="${esc(x.id)}"${x.state === 'unavailable' ? ' disabled' : ''}></button>`;

function row(x) {
  const na = x.state === 'unavailable';
  let ctl = '';
  if (x.domain === 'switch' || x.domain === 'light') ctl = sw(x);
  else if (x.domain === 'siren') {
    const sure = armed.has(x.id) && Date.now() - armed.get(x.id) < ARM_MS;
    ctl = x.state === 'on' ? `<button class="nav3d cam-b on" data-cm="turn_off" data-id="${esc(x.id)}">Stopp</button>`
      : `<button class="nav3d cam-b${sure ? ' sure' : ''}" data-cm="confirm" data-svc="turn_on" data-id="${esc(x.id)}"${na ? ' disabled' : ''}>${sure ? 'Sicher?' : 'Auslösen'}</button>`;
  } else if (x.domain === 'button') ctl = `<button class="nav3d cam-b" data-cm="press" data-id="${esc(x.id)}"${na ? ' disabled' : ''}>Drücken</button>`;
  else if (x.domain === 'select') ctl = `<select class="en-sel cam-sel" data-cm="select_option" data-id="${esc(x.id)}" aria-label="${esc(x.name)}"${na ? ' disabled' : ''}>${(x.options || []).map((o) => `<option${o === x.state ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (x.domain === 'number') {
    const v = Number(x.state);
    ctl = `<span class="cam-num"><input type="range" min="${x.min}" max="${x.max}" step="${x.step || 1}" value="${Number.isFinite(v) ? v : x.min}" data-cm="set_value" data-num="1" data-id="${esc(x.id)}" aria-label="${esc(x.name)}"${na ? ' disabled' : ''}><b class="num">${Number.isFinite(v) ? fmt(v, v % 1 ? 1 : 0) : '–'}${x.unit ? ` ${esc(x.unit)}` : ''}</b></span>`;
  } else {
    const v = Number(x.state);
    ctl = `<b class="num cam-val">${na ? 'Nicht verfügbar' : Number.isFinite(v) && x.state !== '' ? `${fmt(v, v % 1 ? 1 : 0)}${x.unit ? ` ${esc(x.unit)}` : ''}` : esc(x.state)}</b>`;
  }
  return `<div class="cam-row${na ? ' na' : ''}">${name(x)}${ctl}</div>`;
}

function section(title, list) {
  return list.length ? `<div class="cam-sec"><span class="k">${title}</span><div class="cam-rows">${list.map(row).join('')}</div></div>` : '';
}

function paint() {
  if (!box) return;
  const c = info || (homeData(ui.S).cameras || []).find((x) => x.id === camId) || { name: '', room: '' };
  const room = homeData(ui.S).rooms.find((r) => r.slug === c.room)?.name || '';
  box.querySelector('.cam-ph').innerHTML = `<div class="cv-head"><button class="nav3d cv-x" data-cm="exit" aria-label="Fenster schließen">${svg('M6 6l12 12M18 6L6 18')}</button><span class="cv-title"><span class="k">${esc(room || 'Kamera')}</span><b>${esc(c.name)}</b></span>
<span class="cam-tools">${c.hd ? `<button class="nav3d cam-b" data-cm="hd" aria-pressed="${hd}" title="Auflösung">${hd ? 'HD' : 'SD'}</button>` : ''}<a class="nav3d cam-b" href="${esc(snapUrl(hd && c.hd ? c.hd : c.stream))}" download="${esc(c.name)}.jpg" aria-label="Standbild speichern" title="Standbild speichern">${svg('M12 4v11M7 10l5 5 5-5M5 20h14', 18)}</a>${info ? gearButton('data-cm="labels"') : ''}</span></div>`;
  // Vor dem Neuzeichnen: keine Bedienung ersetzen, während ein Schieber oder eine Auswahl benutzt wird
  const act = document.activeElement;
  if (info && box.contains(act) && (act.matches('input[type=range]') || act.matches('select'))) return;
  if (!info) { box.querySelector('.cam-body').innerHTML = err ? `<div class="cv-err" role="alert">${esc(err)}</div>` : '<div class="sn-msg">Lädt …</div>'; return; }
  const E = info.entities;
  const ptz = Object.fromEntries(E.filter((x) => PTZ.test(x.id)).map((x) => [x.id.match(PTZ)[1], x.id]));
  const pad = (dir, d, label) => (ptz[dir] ? `<button class="nav3d cam-pz p-${dir}" data-ptz="${esc(ptz[dir])}" aria-label="${label}">${svg(d, 20)}</button>` : '');
  box.querySelector('.cam-ptz').innerHTML = ptz.left || ptz.up || ptz.zoom_in ? `<div class="cam-pad">${pad('up', 'M6 15l6-6 6 6', 'Nach oben')}${pad('left', 'M15 6l-6 6 6 6', 'Nach links')}${pad('right', 'M9 6l6 6-6 6', 'Nach rechts')}${pad('down', 'M6 9l6 6 6-6', 'Nach unten')}</div>${ptz.zoom_in ? `<div class="cam-zoom">${pad('zoom_in', 'M12 5v14M5 12h14', 'Heranzoomen')}${pad('zoom_out', 'M5 12h14', 'Herauszoomen')}</div>` : ''}` : '';
  const rest = E.filter((x) => !PTZ.test(x.id));
  const det = rest.filter((x) => x.domain === 'binary_sensor');
  const chips = det.length ? `<div class="cam-sec"><span class="k">Erkennung</span><div class="cam-chips">${det.map((x) => `<button class="cam-chip${x.state === 'on' ? ' on' : ''}" data-cm="detail" data-id="${esc(x.id)}">${ico('motion', 13)}${esc(x.name || BIN[x.device_class] || x.id)}</button>`).join('')}</div></div>` : '';
  const main = rest.filter((x) => !x.category && ['light', 'switch', 'siren'].includes(x.domain));
  const buttons = rest.filter((x) => x.domain === 'button' && x.category !== 'diagnostic');
  const settings = rest.filter((x) => x.category === 'config' && !['button', 'binary_sensor', 'sensor'].includes(x.domain)
    || (!x.category && ['select', 'number'].includes(x.domain)));
  const diag = rest.filter((x) => (x.domain === 'sensor') || (x.category === 'diagnostic' && x.domain !== 'button'));
  box.querySelector('.cam-body').innerHTML = `${chips}${section('Steuerung', main)}${section('Aktionen', buttons)}${section('Einstellungen', settings)}${section('Diagnose', diag)}${err ? `<div class="cv-err" role="alert">${esc(err)}</div>` : ''}`;
}

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCamera(); });
window.addEventListener('hashchange', closeCamera);
