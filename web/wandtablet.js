// Für das Wandtablet: Ruhemodus nach Leerlauf, Bildschirm wach halten, Klingel-Popup und Wischen zwischen Seiten.
// Einstellungen je Gerät: web/device.js (Reiter „Dieses Gerät“ in den Einstellungen).
import { esc, render } from './util.js';
import { isPhone } from './layout.js';
import { ruheGridHtml } from './ruhe.js';
import { devicePrefs, setDevicePref, WAKE_VIDEO } from './device.js';
import { embedded, syncFull } from './vollbild.js';
import { homeData } from './start.js';
import { openCamera } from './kameras.js';
import { EM, startEdit } from './editmode.js';
import { priceDraftDirty } from './preiseinstellungen.js';

let ui = null, view = null, layer = null, redraw = () => {};
let lastAct = Date.now(), lastTouch = Date.now(), idle = false, swallow = false;

// --- Ruhemodus --------------------------------------------------------------------------------
const mins = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

/** Liegt die Uhrzeit im Nachtfenster? Fenster über Mitternacht (22:00–06:00) werden richtig behandelt. */
export function isNight(d = new Date(), from = devicePrefs().nightFrom, to = devicePrefs().nightTo) {
  const t = d.getHours() * 60 + d.getMinutes(), a = mins(from), b = mins(to);
  return a === b ? false : a < b ? t >= a && t < b : t >= a || t < b;
}

/** Inhalt des Ruhemodus: das Raster der Seite „ruhe“ (gestaltbar unter #/ruhe). */
function idleHtml() {
  // Gegen Einbrennen: Inhalt wandert jede Minute ein paar Pixel
  const m = new Date().getMinutes();
  const dx = ((m * 7) % 25) - 12, dy = ((m * 11) % 17) - 8;
  return `<div class="idl-in" style="--dx:${dx}px;--dy:${dy}px">${ruheGridHtml(ui?.S || {}, isPhone() ? 'phone' : 'tablet')}</div>
<div class="idl-hint">Zum Wecken antippen</div>`;
}

function showIdle() {
  if (idle) return;
  idle = true;
  layer.hidden = false;
  document.documentElement.classList.add('idle-on');   // auch die Ränder neben der Bühne schwarz
  paintIdle();
}

/** Liegt gerade der Ruhemodus über der Seite? Dann muss sie nicht gezeichnet werden (app.js). */
export const isIdle = () => idle;

export function wake() {
  lastAct = Date.now();
  if (!idle) return;
  idle = false;
  layer.hidden = true;
  document.documentElement.classList.remove('idle-on');
  layer.innerHTML = '';
  redraw();   // die Seite darunter stand still
}

function paintIdle() {
  if (!idle) return;
  layer.classList.toggle('night', isNight());
  render(layer, idleHtml());
}

/** Nach längerer Pause zurück zur Startseite, auch unter dem Ruhemodus: nach dem Wecken ist dann die Startseite da. */
function tickHome(p) {
  // Laufendes Kamerabild, Anordnen und nicht gespeicherte Preisdarstellung nicht unterbrechen
  if (EM.on || document.querySelector('.cv-back .cam-vid, .cv-back .cam-img') || priceDraftDirty()) { lastTouch = Date.now(); return; }
  if (!p.home || curPage() === 'start' || Date.now() - lastTouch < p.home * 60000) return;
  location.replace('#/start');   // ohne Eintrag im Verlauf; offene Fenster schließen sich beim Seitenwechsel
}

function tickIdle() {
  const p = devicePrefs();
  tickHome(p);
  if (idle) { paintIdle(); return; }
  if (!p.idle || EM.on || document.querySelector('.cv-back')) { if (EM.on || document.querySelector('.cv-back')) lastAct = Date.now(); return; }
  if (Date.now() - lastAct > p.idle * 60000) showIdle();
}

// --- Bildschirm wach halten -------------------------------------------------------------------
let lock = null, video = null;
async function keepAwake() {
  if (!devicePrefs().wake) { release(); return; }
  if (document.visibilityState !== 'visible') return;
  if ('wakeLock' in navigator && window.isSecureContext) {
    if (lock && !lock.released) return;
    try { lock = await navigator.wakeLock.request('screen'); return; } catch { /* abgelehnt: Video versuchen */ }
  }
  // Ohne HTTPS gibt es keine Wake-Lock-API; ein stummes, unsichtbares Video in Schleife hält den Bildschirm ebenso wach
  if (!video) {
    video = document.createElement('video');
    Object.assign(video, { muted: true, loop: true, playsInline: true, src: WAKE_VIDEO });
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0';
    document.body.appendChild(video);
  }
  if (video.paused) video.play().catch(() => {});
}
function release() {
  try { lock?.release(); } catch { /* egal */ }
  lock = null;
  video?.pause();
}
export function syncWake() { keepAwake(); }

// --- Klingel ------------------------------------------------------------------------------------
let ringing = null;   // Kameras, die beim letzten Stand klingelten; null = noch kein Stand gesehen
function checkBell() {
  const cams = ui?.S ? homeData(ui.S)?.cameras || [] : [];
  const now = new Set(cams.filter((c) => c.ringing).map((c) => c.id));
  // Beim ersten Stand nicht auslösen: ein Klingeln, das schon lief, als die Seite geladen wurde, ist alt
  if (ringing && devicePrefs().bell) {
    const id = [...now].find((x) => !ringing.has(x));
    if (id) {
      wake();
      openCamera(ui, id, { ring: true, closeAfter: Number(devicePrefs().bellClose) || 60 });
    }
  }
  ringing = now;
}

// --- Wischen zwischen Seiten --------------------------------------------------------------------
const PAGES = ['start', 'uebersicht', 'auto', 'waermepumpe'];
const MIN_DX = 90, MAX_MS = 700;
const curPage = () => location.hash.replace(/^#\/?/, '').split('/')[0] || 'start';

/** Liegt der Startpunkt in etwas, das selbst waagerecht bedient wird (Leiste, Diagramm, Karte, Regler)? */
function ownsSwipe(el) {
  if (el.closest('input,select,textarea,[data-chart],[data-rowbar],.leaflet-container,[data-lvp],[data-ptz],.cam-vid,[draggable="true"]')) return true;
  for (let n = el; n && n !== view; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX;
    if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 2) return true;
  }
  return false;
}

let sw = null;
function swipeStart(e) {
  sw = null;
  if (e.pointerType !== 'touch' || !devicePrefs().swipe || EM.on || idle || document.querySelector('.cv-back')) return;
  if (!PAGES.includes(curPage()) || ownsSwipe(e.target)) return;
  sw = { x: e.clientX, y: e.clientY, t: Date.now() };
}
function swipeMove(e) { if (sw && e.pointerType === 'touch') { sw.lx = e.clientX; sw.ly = e.clientY; } }
function swipeEnd(e) {
  if (!sw || e.pointerType !== 'touch') return;
  // Bricht der Browser die Berührung ab (eigene Geste), zählt die letzte bekannte Position
  const ex = e.type === 'pointercancel' ? sw.lx ?? sw.x : e.clientX, ey = e.type === 'pointercancel' ? sw.ly ?? sw.y : e.clientY;
  const dx = ex - sw.x, dy = ey - sw.y, dt = Date.now() - sw.t;
  sw = null;
  if (dt > MAX_MS || Math.abs(dx) < MIN_DX || Math.abs(dx) < Math.abs(dy) * 2.2) return;
  const i = PAGES.indexOf(curPage());
  const j = i + (dx < 0 ? 1 : -1);
  if (j < 0 || j >= PAGES.length) return;
  swallow = true;   // der Finger soll beim Loslassen nichts antippen
  setTimeout(() => { swallow = false; }, 350);
  view.dataset.swipe = dx < 0 ? 'l' : 'r';
  setTimeout(() => { delete view.dataset.swipe; }, 320);
  location.hash = `#/${PAGES[j]}`;
}

// --- Einbinden ----------------------------------------------------------------------------------
export function initWandtablet(appUi, $view, $stage, draw) {
  ui = appUi; view = $view; redraw = draw;
  layer = document.createElement('div');
  layer.className = 'idl';
  layer.hidden = true;
  layer.setAttribute('role', 'button');
  layer.setAttribute('aria-label', 'Ruhemodus, antippen zum Wecken');
  $stage.appendChild(layer);

  // Jede Bedienung zählt als Aktivität. Weckt eine Berührung den Ruhemodus, löst sie sonst nichts aus.
  const act = (e) => {
    if (idle) { wake(); swallow = true; e.preventDefault(); e.stopPropagation(); setTimeout(() => { swallow = false; }, 400); }
    lastAct = lastTouch = Date.now();
    keepAwake();   // Video und Wake Lock brauchen eine Bedienung, um starten zu dürfen
  };
  ['pointerdown', 'keydown', 'wheel'].forEach((ev) => window.addEventListener(ev, act, { capture: true, passive: false }));
  window.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

  $view.addEventListener('pointerdown', swipeStart, { passive: true });
  $view.addEventListener('pointermove', swipeMove, { passive: true });
  $view.addEventListener('pointerup', swipeEnd, { passive: true });
  $view.addEventListener('pointercancel', swipeEnd, { passive: true });

  // Reiter „Dieses Gerät“ in den Einstellungen
  $view.addEventListener('click', (e) => {
    const t = e.target.closest('[data-devt]');
    if (t) { setDevicePref(t.dataset.devt, !devicePrefs()[t.dataset.devt]); if (t.dataset.devt === 'wake') keepAwake(); if (t.dataset.devt === 'full') syncFull(); draw(); return; }
    if (e.target.closest('[data-devidle]')) { showIdle(); }
    const rh = e.target.closest('[data-rh]');   // Vorschauseite des Ruhemodus
    if (rh?.dataset.rh === 'edit') startEdit('ruhe');
    if (rh?.dataset.rh === 'show') showIdle();
  });
  $view.addEventListener('change', (e) => {
    const f = e.target.closest('[data-dev]');
    if (!f) return;
    const k = f.dataset.dev;
    setDevicePref(k, f.type === 'time' ? f.value : Number(f.value));
    lastAct = lastTouch = Date.now();
    draw();
  });

  setInterval(tickIdle, 5000);
}

/** Reiter „Dieses Gerät“: gilt nur für den Browser, in dem er eingestellt wird. */
export function deviceSettingsHtml(phone) {
  const p = devicePrefs();
  const sw = (k, label) => `<button type="button" data-devt="${k}" role="switch" aria-checked="${!!p[k]}" aria-label="${esc(label)}" class="dv-sw${p[k] ? ' on' : ''}"><i></i></button>`;
  const sel = (k, opts, label) => `<select data-dev="${k}" aria-label="${esc(label)}" class="dv-sel">${opts.map(([v, t]) => `<option value="${v}"${Number(p[k]) === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const time = (k, label) => `<input type="time" data-dev="${k}" value="${esc(p[k])}" aria-label="${esc(label)}" class="dv-sel" style="width:110px">`;
  const row = (title, hint, ctl) => `<div class="dv-row"><div class="dv-t"><b>${esc(title)}</b><span class="k">${esc(hint)}</span></div><div class="dv-c">${ctl}</div></div>`;
  return `<section class="card" style="flex:${phone ? '0 0 auto' : '1'};min-height:0;display:flex;flex-direction:column;gap:6px;overflow-y:auto">
<div style="display:flex;align-items:center;gap:12px"><span class="lbl">Dieses Gerät</span><span class="k" style="margin-left:auto">Gilt nur für diesen Browser, andere Displays behalten ihre Einstellung</span></div>
${row('Zurück zur Startseite', 'Nach dieser Zeit ohne Berührung erscheint wieder die Startseite.', sel('home', [[0, 'Aus'], [1, '1 Minute'], [2, '2 Minuten'], [3, '3 Minuten'], [5, '5 Minuten'], [10, '10 Minuten'], [15, '15 Minuten'], [30, '30 Minuten']], 'Zurück zur Startseite nach'))}
${row('Ruhemodus', 'Nach dieser Zeit ohne Berührung: dunkel, nur Uhr, Strompreis und Verbrauch. Antippen weckt.', `${sel('idle', [[0, 'Aus'], [1, '1 Minute'], [3, '3 Minuten'], [5, '5 Minuten'], [10, '10 Minuten'], [15, '15 Minuten'], [30, '30 Minuten']], 'Ruhemodus nach')}<button type="button" class="nav3d" data-devidle style="height:38px;padding:0 14px;border-radius:11px">Jetzt zeigen</button>`)}
${row('Ruhemodus gestalten', 'Welche Elemente er zeigt und wo: Uhr, Strompreis, Verbrauch, Solar, Batterie, Auto, Termine und mehr.', '<a class="nav3d" href="#/ruhe" style="height:38px;padding:0 14px;border-radius:11px;display:inline-flex;align-items:center">Gestalten</a>')}
${row('Nachts dunkler', 'In dieser Zeit ist der Ruhemodus noch dunkler.', `${time('nightFrom', 'Nachts ab')}<span class="k">bis</span>${time('nightTo', 'Nachts bis')}`)}
${row('Bildschirm wach halten', 'Das Tablet geht nicht in den Standby, solange die Seite offen ist.', sw('wake', 'Bildschirm wach halten'))}
${row('Klingel-Popup', 'Klingelt es, öffnet sich das Livebild der Klingel mit Ton, egal auf welcher Seite.', sw('bell', 'Klingel-Popup'))}
${row('Popup schließt nach', 'Ohne Berührung schließt sich das Klingel-Popup wieder.', sel('bellClose', [[30, '30 Sekunden'], [60, '1 Minute'], [120, '2 Minuten'], [300, '5 Minuten']], 'Popup schließt nach'))}
${embedded() ? row('Vollbild', 'Blendet die Kopfzeile und die Seitenleiste von Home Assistant aus. Du öffnest sie über das Menüsymbol oben links.', sw('full', 'Vollbild')) : ''}
${phone ? '' : row('Räume auf der Startseite', 'In einer Zeile zum Wischen oder in zwei Reihen. Ist es zu eng, zieh die Karte „Räume“ unter Bearbeiten höher.', sel('rows', [[1, 'Eine Zeile'], [2, 'Zwei Reihen']], 'Räume auf der Startseite'))}
${phone ? '' : row('Hauptmenü oben', 'Zeigt Start, Energie, Auto, Wärmepumpe und Einstellungen als Leiste. Ohne sie öffnest du die Seiten über den Energiefluss der Startseite.', sw('menu', 'Hauptmenü oben'))}
${row('Wischen zwischen Seiten', 'Links oder rechts wischen wechselt zwischen Start, Energie, Auto und Wärmepumpe.', sw('swipe', 'Wischen zwischen Seiten'))}
</section>`;
}

/** Nach jedem neuen Stand vom Server: Klingel prüfen, Ruhemodus mit neuen Werten zeichnen. */
export function syncWandtablet() {
  checkBell();
  if (idle) paintIdle();
}

/** Ruhemodus sofort zeigen (Knopf in den Einstellungen). */
export function previewIdle() { showIdle(); }
