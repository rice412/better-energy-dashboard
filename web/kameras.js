import { esc, fmt } from './util.js';
import { homeData, ico } from './start.js';
import { gearButton, openLabels } from './labels.js';
import { openEntity } from './entity.js';
import { camCard, gridHtml, layoutFor, setCameras } from './layout.js';

// Seite „Kameras“: eine Karte je Kamera mit Livebild, ein Tipp öffnet das Popup mit allen Funktionen des Geräts.
// Livebild per WebRTC über das in Home Assistant eingebaute go2rtc; geht das nicht, Einzelbilder über die App (api/camera/stream).

const REFRESH_MS = 3000;
const SNAP_MS = 2000;
const ARM_MS = 4000;
const PTZ = /_ptz_(left|right|up|down|stop|zoom_in|zoom_out)$/;
const svg = (d, w = 22) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

let api = (p) => p;
const streamUrl = (e) => api(`api/camera/stream?entity=${encodeURIComponent(e)}`);
const snapUrl = (e) => api(`api/camera/snapshot?entity=${encodeURIComponent(e)}&t=${Date.now()}`);

/** Livebild-Element. Sofort ein Standbild als Platzhalter, darüber das Video per WebRTC.
 *  Kann die Kamera kein WebRTC oder kommt nach RTC_WAIT_MS kein Bild, folgt ein Strom aus Einzelbildern. */
export function videoHtml(entity, cls = '') {
  return `<div class="cam-pair" data-ent="${esc(entity)}"><img class="cam-img cam-snap ${cls}" src="${esc(snapUrl(entity))}" alt="" aria-hidden="true" draggable="false">`
    + `<video class="cam-img cam-live wait ${cls}" muted autoplay playsinline disablepictureinpicture aria-label="Livebild"></video></div>`;
}

const RTC_WAIT_MS = 8000;
const sessions = new Set();   // laufende WebRTC-Verbindungen, werden beendet, sobald ihr Bild verschwindet

export function watch(root) {
  root.querySelectorAll('.cam-pair[data-ent]').forEach((pair) => {
    if (pair.dataset.watch) return;
    pair.dataset.watch = '1';
    const entity = pair.dataset.ent;
    const snap = pair.querySelector('.cam-snap');
    const st = { live: false };
    // Standbild erneuern, solange kein Livebild läuft; erst laden, dann tauschen,
    // damit ein fehlgeschlagener Abruf das letzte gute Bild nicht löscht
    const tick = () => {
      if (!pair.isConnected || st.live) return;
      const next = new Image();
      next.onload = () => { if (pair.isConnected) snap.src = next.src; setTimeout(tick, SNAP_MS); };
      next.onerror = () => setTimeout(tick, SNAP_MS);
      next.src = snapUrl(entity);
    };
    setTimeout(tick, SNAP_MS);
    startRtc(pair, entity, st).catch(() => mjpeg(pair, entity, st));
  });
}

/** Ersatz: Strom aus Einzelbildern über die App */
function mjpeg(pair, entity, st) {
  if (!pair.isConnected || st.live || st.mjpeg) return;
  st.mjpeg = true;
  pair.querySelector('video')?.remove();
  const img = document.createElement('img');
  img.className = 'cam-img cam-live wait';
  img.alt = 'Livebild';
  img.draggable = false;
  img.src = streamUrl(entity);
  pair.appendChild(img);
  // Bei MJPEG meldet der Browser das erste Bild nicht zuverlässig per load, daher nachsehen
  const check = () => {
    if (!img.isConnected || st.dead) return;
    if (img.naturalWidth > 0) { st.live = true; img.classList.remove('wait'); return; }
    setTimeout(check, 250);
  };
  check();
  img.addEventListener('error', () => { st.dead = true; img.classList.add('wait'); });
}

function rtcUrl(entity) {
  const u = new URL(api(`ws/webrtc?entity=${encodeURIComponent(entity)}`), location.href);
  u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return u.href;
}

function startRtc(pair, entity, st) {
  return new Promise((resolve, reject) => {
    const video = pair.querySelector('video');
    if (!video || typeof RTCPeerConnection === 'undefined') { reject(new Error('kein WebRTC')); return; }
    // Das Attribut muted aus innerHTML reicht Chrome für Autoplay nicht, die Eigenschaft muss gesetzt sein
    video.muted = true;
    const ws = new WebSocket(rtcUrl(entity));
    let pc = null, sid = null, done = false;
    const pending = [];
    const s = { pair, close: () => { try { ws.close(); } catch { /* schon zu */ } try { pc?.close(); } catch { /* schon zu */ } } };
    sessions.add(s);
    const fail = (why) => {
      if (done) return;
      done = true; s.close(); sessions.delete(s); clearTimeout(timer);
      reject(new Error(why));
    };
    const timer = setTimeout(() => fail('Zeitüberschreitung'), RTC_WAIT_MS);
    const sendCand = (c) => ws.readyState === 1 && ws.send(JSON.stringify({ type: 'candidate', candidate: c }));

    ws.onerror = () => fail('Verbindung');
    ws.onclose = () => { if (!st.live) fail('geschlossen'); };
    ws.onmessage = async (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      try {
        if (m.type === 'error') { fail(m.message || 'Fehler'); return; }
        if (m.type === 'config') {
          pc = new RTCPeerConnection(m.config?.configuration || {});
          pc.addTransceiver('video', { direction: 'recvonly' });
          pc.addTransceiver('audio', { direction: 'recvonly' });
          if (m.config?.dataChannel) pc.createDataChannel('dataSendChannel');
          const stream = new MediaStream();
          pc.ontrack = (e) => {
            stream.addTrack(e.track);
            if (video.srcObject !== stream) video.srcObject = stream;
            video.play().catch(() => {});
            if (e.track.kind === 'audio') pair.dataset.audio = '1';
          };
          pc.onicecandidate = (e) => {
            if (!e.candidate) return;
            const c = e.candidate.toJSON();
            if (sid) sendCand(c); else pending.push(c);
          };
          pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState) && !st.live) fail('ICE'); };
          await pc.setLocalDescription(await pc.createOffer());
          ws.send(JSON.stringify({ type: 'offer', sdp: pc.localDescription.sdp }));
        } else if (m.type === 'session') {
          sid = m.session_id;
          pending.splice(0).forEach(sendCand);
        } else if (m.type === 'answer') {
          await pc.setRemoteDescription({ type: 'answer', sdp: m.answer });
        } else if (m.type === 'candidate' && m.candidate) {
          await pc.addIceCandidate(m.candidate).catch(() => {});
        }
      } catch (e) { fail(e.message || String(e)); }
    };
    // Sichtbar machen, sobald das erste Bild tatsächlich läuft
    const shown = () => {
      if (done || !video.videoWidth) return;
      done = true; clearTimeout(timer);
      st.live = true;
      video.classList.remove('wait');
      resolve();
    };
    video.addEventListener('playing', shown);
    video.addEventListener('loadeddata', shown);
  });
}

// Verbindungen aufräumen, deren Bild nicht mehr im Dokument ist (Seite gewechselt, Popup zu, HD umgeschaltet)
setInterval(() => {
  sessions.forEach((s) => { if (!s.pair.isConnected) { s.close(); sessions.delete(s); } });
}, 2000);

// --- Seite --------------------------------------------------------------------------------------

export function kamerasHtml(S, ui, profile = 'tablet') {
  api = ui.api;
  const D = homeData(S);
  const phone = profile === 'phone';
  const cams = D.cameras || [];
  const roomName = (slug) => D.rooms.find((r) => r.slug === slug)?.name || '';
  setCameras(cams);
  const layout = layoutFor(profile, 'kameras'), byCard = new Map(cams.map((c) => [camCard(c), c]));
  const shown = layout.filter((x) => byCard.has(x.id)).length, off = cams.length - shown;
  const head = `<div class="st-lhead" style="display:flex;align-items:center;gap:12px;flex:none;min-height:36px"><a class="nav3d" href="#/start" style="height:36px;padding:0 12px 0 8px;border-radius:12px">${svg('M15 18l-6-6 6-6', 16)}Start</a><b style="font-size:20px">Kameras</b><span class="k">${shown} ${shown === 1 ? 'Kamera' : 'Kameras'}${off > 0 ? ` · ${off} ausgeblendet` : ''}</span></div>`;
  const card = (id) => {
    const c = byCard.get(id);
    if (!c) return '';
    const alarm = c.alarm.length ? `<span class="cam-alarm">${ico('motion', 13)} Erkannt</span>` : '';
    return `<section class="card cam-card" data-act="cam:${esc(c.id)}" role="button" tabindex="0" aria-label="${esc(c.name)} öffnen">
<div class="cam-h">${ico('camera', 16)}<b>${esc(c.name)}</b><span class="k">${esc(roomName(c.room))}</span>${alarm}</div>
<div class="cam-view" data-keep="${esc(c.stream)}">${videoHtml(c.stream)}</div></section>`;
  };
  const body = cams.length ? gridHtml(profile, layout, card, { inner: true }) : '<section class="card" style="padding:24px"><span class="k">Keine Kameras gefunden.</span></section>';
  return `<main class="st-lmain cam-main" style="flex:${phone ? '0 0 auto' : '1'};display:flex;flex-direction:column;gap:14px;padding:${phone ? 12 : 14}px;min-height:0">${head}${body}</main>`;
}

/** Nach jedem Zeichnen: neue Livebilder überwachen. */
export function syncCams() {
  const v = document.getElementById('view');
  if (v) watch(v);
}

// --- Popup --------------------------------------------------------------------------------------

let ui = null, box = null, camId = '', info = null, err = '', timer = null, req = 0, hd = true, muted = true;
let ring = false, closeTimer = null;   // Popup nach Klingeln: Hinweis zeigen, ohne Bedienung wieder schließen
const armed = new Map();

/** opts.ring: geöffnet, weil es geklingelt hat (Hinweis, Ton an, schließt nach opts.closeAfter Sekunden ohne Bedienung). */
export function openCamera(appUi, id, opts = {}) {
  ui = appUi; api = ui.api;
  if (opts.ring && box && camId === id) return;   // schon offen: nicht neu aufbauen
  closeCamera();
  const c = (homeData(ui.S).cameras || []).find((x) => x.id === id);
  if (!c) return;
  camId = id;
  ring = !!opts.ring;
  hd = !!c.hd;
  box = document.createElement('div');
  box.className = 'cv-back';
  box.innerHTML = `<div class="cv-pop card cam-pop" role="dialog" aria-modal="true" aria-label="${esc(c.name)}">
<div class="cam-ph"></div>
<div class="cam-big"><div class="cam-vid">${videoHtml(hd ? c.hd : c.stream, 'big')}</div><div class="cam-ptz"></div></div>
<div class="cam-body"></div></div>`;
  document.getElementById('stage').appendChild(box);
  watch(box);
  muted = true;
  if (ring) {
    // Ton versuchen, sobald das Video läuft. Ohne vorherige Berührung erlaubt der Browser das nicht: dann stumm weiter.
    box.querySelector('.cam-vid video')?.addEventListener('playing', tryUnmute, { once: true });
    closeTimer = setTimeout(closeCamera, (opts.closeAfter || 60) * 1000);
    // Wer das Fenster bedient, will es behalten
    box.addEventListener('pointerdown', () => { clearTimeout(closeTimer); closeTimer = null; ring = false; paint(); }, { once: true });
  }
  box.addEventListener('click', onClick);
  box.addEventListener('change', onChange);
  box.addEventListener('pointerdown', onPtzDown);
  box.addEventListener('pointerup', onPtzUp);
  box.addEventListener('pointercancel', onPtzUp);
  load();
  timer = setInterval(load, REFRESH_MS);
}

function tryUnmute() {
  const v = box?.querySelector('.cam-vid video');
  if (!v) return;
  muted = false;
  v.muted = false;
  setTimeout(() => {
    if (v.paused) { muted = true; v.muted = true; v.play().catch(() => {}); }
    paint();
  }, 200);
}

export function closeCamera() {
  box?.remove();   // entfernt das Livebild, damit endet auch der Strom
  clearInterval(timer);
  clearTimeout(closeTimer); closeTimer = null; ring = false;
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
  applyMute();
}

/** Ton gibt es nur im Popup; Browser spielen Video mit Ton erst nach einer Berührung ab, daher startet es stumm */
function applyMute() {
  const v = box?.querySelector('.cam-vid video');
  if (!v) return;
  v.muted = muted;
  if (!muted) v.play().catch(() => {});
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
  else if (op === 'mute') { muted = !muted; applyMute(); paint(); }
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
  box.querySelector('.cam-ph').innerHTML = `<div class="cv-head"><button class="nav3d cv-x" data-cm="exit" aria-label="Fenster schließen">${svg('M6 6l12 12M18 6L6 18')}</button><span class="cv-title"><span class="k">${esc(room || 'Kamera')}</span><b>${esc(c.name)}</b></span>${ring ? `<span class="cam-ring" role="status">${svg('M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0', 16)}Es klingelt</span>` : ''}
<span class="cam-tools"><button class="nav3d cam-b" data-cm="mute" aria-pressed="${!muted}" aria-label="${muted ? 'Ton einschalten' : 'Ton ausschalten'}" title="Ton">${svg(muted ? 'M11 5L6 9H2v6h4l5 4zM23 9l-6 6M17 9l6 6' : 'M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14', 18)}</button>${c.hd ? `<button class="nav3d cam-b" data-cm="hd" aria-pressed="${hd}" title="Auflösung">${hd ? 'HD' : 'SD'}</button>` : ''}<a class="nav3d cam-b" href="${esc(snapUrl(hd && c.hd ? c.hd : c.stream))}" download="${esc(c.name)}.jpg" aria-label="Standbild speichern" title="Standbild speichern">${svg('M12 4v11M7 10l5 5 5-5M5 20h14', 18)}</a>${info ? gearButton('data-cm="labels"') : ''}</span></div>`;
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
