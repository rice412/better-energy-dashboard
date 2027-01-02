import { setPriceOpts } from './preisopts.js';
import { esc, render } from './util.js';
import { overviewHtml } from './overview.js';
import { isPhone, TABLET } from './layout.js';
import { devicePrefs } from './device.js';
import { wpHtml } from './wp.js';
import { controlAction } from './steuerung.js';
import { alarmAction, alarmHtml, askPin, pinKey, pinNeed } from './alarm.js';
import { autoAction } from './wwauto.js';
import { settingsHtml } from './einstellungen.js';
import { layoutAction, layoutPointer } from './layouteditor.js';
import { EM, initEditMode, syncEditMode } from './editmode.js';
import { haMenuBtn, initVollbild } from './vollbild.js';
import { initWandtablet, isIdle, syncWandtablet } from './wandtablet.js';
import { learnAction, loadBattery } from './batterie.js';
import { pvAdjust } from './planen.js';
import { loadStats } from './statistik.js';
import { ruhePageHtml } from './ruhe.js';
import { customCardHtml, customPageHtml, quickService, setCustom, setDrawHook } from './eigene.js';
import { initCustomUi } from './karteneditor.js';
import { initReminders } from './erinnerungen.js';
import { initPriceSettings, leavePriceSettings, priceDraftDirty } from './preiseinstellungen.js';
import { initBackup } from './sicherung.js';
import { startEditNewCard } from './editmode.js';
import { gridHtml, layoutFor, setCustomRender } from './layout.js';
import { setCustomLayout } from './layout.js';
import { setCustomInner } from './inner.js';
import { setCustomFlow } from './flow.js';
import { autoHtml, wbAction, carAction } from './auto.js';
import { helpAction, helpHtml } from './hilfe.js';
import { raumHtml, fireplaceAction, autoRun } from './raum.js';
import { sonneAction } from './sonne.js';
import { deviceAction } from './geraete.js';
import { gateAction } from './tor.js';
import { openRollo, syncRollo } from './rollo.js';
import { openLicht, syncLicht } from './licht.js';
import { openSensor, sensorKeys } from './sensor.js';
import { openEntity } from './entity.js';
import { kamerasHtml, syncCams, openCamera } from './kameras.js';
import { troubles, startHtml, listeHtml, listAction, schoolAck, kartePageHtml, homeData, syncRoomBars } from './start.js';
import { syncMaps, mapAction } from './maps.js';
import { wetterHtml, weatherAction } from './wetter.js';
import { kalenderHtml, calAction } from './kalender.js';

const DESIGN_W = 1280;
const DESIGN_H = 800;

// Relative Adressen, damit es auch hinter dem HA-Ingress (Unterpfad) funktioniert.
const base = location.pathname.endsWith('/') ? location.pathname : location.pathname + '/';
const api = (p) => base + p;

const NAV = [
  ['start', 'Start', 'M3 11l9-7 9 7M5 10v10h14V10'],
  ['uebersicht', 'Energie', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
  ['auto', 'Auto', 'M3 16v-3l2-5h14l2 5v3M3 16h18M7 19v-3M17 19v-3'],
  ['waermepumpe', 'Wärmepumpe', 'M12 3c3 4 6 6 6 10a6 6 0 0 1-12 0c0-4 3-6 6-10z'],
  ['einstellungen', 'Einstellungen', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'],
];

const SOON = {};

const ui = {
  S: null, H: null, wsOpen: false,
  sel: { pv: null, price: null, hp24: null, hpd: null },              // angetippter Zeitpunkt je Diagramm
  series: { pv: true, house: true, grid: false, battery: false, heatpump: false },
  priceDay: 'today',
  ovs: { price: true, pv: true, house: true },
  wpTab: 'live', hp24: null, hpd: null, hpPhoto: false,
  drafts: {}, confirm: null, ctlBusy: null, lastCtl: null, ctlErr: null,
  wwDraft: {}, wwBusy: false, wwErr: null,
  wbDraft: {}, carDraft: {},
  hpSeries: { power: true, flow: true, ret: false, outdoor: true, ww: false },
};
try {
  Object.assign(ui.series, JSON.parse(localStorage.getItem('bed.series') || '{}'));
  Object.assign(ui.hpSeries, JSON.parse(localStorage.getItem('bed.hpseries') || '{}'));
  Object.assign(ui.ovs, JSON.parse(localStorage.getItem('bed.ovs') || '{}'));
  ui.wpTab = localStorage.getItem('bed.wptab') || 'live';
  if (ui.wpTab === 'modi') ui.wpTab = 'ww';   // früherer Reiter „WW-Modi“
  ui.mehr = JSON.parse(localStorage.getItem('bed.mehr') || '{}');
  ui.setTab = localStorage.getItem('bed.settab') || 'themes';
  ui.eTab = localStorage.getItem('bed.etab') || 'jetzt';
} catch { /* ohne Speicher weiter */ }
const $top = document.getElementById('top');
const $view = document.getElementById('view');
const $stage = document.getElementById('stage');
const $bottom = document.getElementById('bottom');
let phone = false;
ui.api = api;
window.__bedApi = api;

const route = () => {
  const r = (location.hash || '').replace(/^#\/?/, '');
  if (r.startsWith('raum/')) return 'raum';
  if (r.startsWith('liste/')) return 'liste';
  if (r.startsWith('karte/')) return 'karte';
  if (r === 'kalender') return 'kalender';
  if (r === 'wetter') return 'wetter';
  if (r === 'kameras') return 'kameras';
  if (r === 'alarm') return 'alarm';
  if (r === 'ruhe') return 'ruhe';
  if (r.startsWith('seite/')) return 'seite';
  return NAV.some((n) => n[0] === r) ? r : 'start';
};
const listKind = () => (location.hash || '').replace(/^#\/?liste\//, '');
const karteId = () => decodeURIComponent((location.hash || '').replace(/^#\/?karte\//, ''));
const roomSlug = () => decodeURIComponent((location.hash || '').replace(/^#\/?raum\//, ''));


const isOn = (id, cur) => id === cur || (id === 'start' && (cur === 'raum' || cur === 'liste' || cur === 'karte' || cur === 'kalender' || cur === 'wetter' || cur === 'kameras' || cur === 'alarm'));

function topHtml(cur) {
  const tabs = NAV.map(([id, label, d]) => {
    const on = isOn(id, cur);
    return `<a class="tab nav3d" href="#/${id}" aria-current="${on ? 'page' : 'false'}" style="height:40px;padding:0 14px;border-radius:12px"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>${label}</a>`;
  }).join('');
  const colors = { ok: '#3DD68C', warn: '#F5B73B', bad: '#EF5350' };
  const conns = (ui.S?.conns || [{ n: 'Home Assistant', s: 'bad' }]).map((c) => {
    const s = c.n === 'Home Assistant' && !ui.wsOpen ? 'bad' : c.s;
    // Läuft alles, genügt ein Punkt (Name als Hinweistext). Bei Störung steht der Name daneben.
    return `<span title="${esc(c.n)}" style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mute2)"><span style="width:8px;height:8px;border-radius:50%;background:${colors[s]}"></span>${s === 'ok' ? '' : esc(c.n)}</span>`;
  }).join('');
  const back = ui.S?.system?.back_url;
  // Ziel liegt im selben Home Assistant: target=_top verlässt die eingebettete App und öffnet das Dashboard
  const backBtn = back ? `<a href="${esc(back)}" target="_top" aria-label="Zurück zum Home-Assistant-Dashboard" class="nav3d" style="gap:6px;height:40px;padding:0 12px 0 8px;margin-right:10px;border-radius:12px;color:var(--text)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Zurück</a>` : '';
  return `<div style="height:52px;display:flex;align-items:center;gap:6px;padding:0 14px;background:var(--bar);border-bottom:1px solid var(--line)">
${haMenuBtn('', 'height:40px;width:40px;padding:0;margin-right:6px;border-radius:12px;color:var(--text);justify-content:center;flex:none')}${backBtn}<div style="display:flex;align-items:center;gap:10px;margin-right:14px"><span style="width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#5AA9FF,#3DD68C);display:flex;align-items:center;justify-content:center"><svg width="18" height="18" viewBox="0 0 24 24" fill="#0A0E13" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg></span><span style="font-weight:700;font-size:15px;white-space:nowrap">Better Energy Dashboard</span></div>
<nav aria-label="Hauptmenü" style="display:flex;gap:4px">${tabs}</nav>
<div style="margin-left:auto;display:flex;align-items:center;gap:14px">${conns}<span class="k" title="Installierte Version">v${esc(ui.S?.system?.version || '?')}</span></div></div>`;
}

/** Kopfzeile ohne Hauptmenü: zurück zur Startseite, Titel, Störungen, Einstellungen. */
function topSlimHtml(cur) {
  const h = ui.head || { title: (NAV.find((n) => n[0] === cur) || [])[1] || '', info: '', end: '' };
  const i = (d) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const css = 'gap:8px;height:40px;padding:0 14px;border-radius:12px;color:var(--text)';
  const bad = troubles(ui).map((n) => `<span class="pill" style="background:rgba(239,83,80,.16);color:#EF5350">${esc(n)}</span>`).join('');
  return `<div style="height:52px;display:flex;align-items:center;gap:14px;padding:0 14px;background:var(--bar);border-bottom:1px solid var(--line)">
${haMenuBtn('', `${css};width:40px;padding:0;justify-content:center`)}<a href="#/start" class="nav3d" aria-label="Zurück zur Startseite" style="${css};padding-left:8px">${i('M15 18l-6-6 6-6')}Start</a><b style="font-size:18px;white-space:nowrap">${h.title}</b>${h.info}
<div class="st-lend">${h.end}${bad}<span class="k" title="Installierte Version">v${esc(ui.S?.system?.version || '?')}</span>${cur === 'einstellungen' ? '' : `<a href="#/einstellungen" class="nav3d" aria-label="Einstellungen" style="${css};width:40px;padding:0;justify-content:center">${i(NAV[4][2])}</a>`}</div></div>`;
}

/** Das Hauptmenü entfällt nur, wenn die Startseite Ersatz bietet: Raumleiste (Einstellungen) und Energiefluss (Seiten).
 */
function withoutMenu() {
  if (phone || !ui.S || devicePrefs().menu) return false;
  const ids = layoutFor('tablet', 'start').map((c) => c.id);
  return ids.includes('raeume') && ids.includes('fluss');
}

function topPhoneHtml(cur) {
  const bad = !ui.wsOpen || (ui.S?.conns || []).some((c) => c.s === 'bad');
  const warn = (ui.S?.conns || []).some((c) => c.s === 'warn');
  const dot = bad ? '#EF5350' : warn ? '#F5B73B' : '#3DD68C';
  const back = ui.S?.system?.back_url;
  const backBtn = back ? `<a href="${esc(back)}" target="_top" aria-label="Zurück zum Home-Assistant-Dashboard" class="nav3d" style="height:38px;width:38px;border-radius:12px;color:var(--text);justify-content:center"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>` : '';
  return `<div style="height:52px;display:flex;align-items:center;gap:10px;padding:0 12px;background:var(--bar);border-bottom:1px solid var(--line)">${haMenuBtn('', 'height:38px;width:38px;padding:0;border-radius:12px;color:var(--text);justify-content:center')}${backBtn}<b style="font-size:16px">Better Energy</b><span style="margin-left:auto;display:flex;align-items:center;gap:8px"><span class="k">v${esc(ui.S?.system?.version || '?')}</span><span style="width:10px;height:10px;border-radius:50%;background:${dot}" role="img" aria-label="Verbindungsstatus"></span></span></div>`;
}

function bottomHtml(cur) {
  return NAV.map(([id, label, d]) => `<a class="tab nav3d" href="#/${id}" aria-current="${isOn(id, cur) ? 'page' : 'false'}" style="border-radius:12px"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>${label}</a>`).join('');
}

// Seiten, die schon ein Smartphone-Layout haben. Für die anderen erscheint ein Hinweis.
const PHONE_PAGES = new Set(['start', 'raum', 'liste', 'karte', 'kalender', 'wetter', 'kameras', 'uebersicht', 'auto', 'waermepumpe', 'einstellungen', 'ruhe', 'seite', 'alarm']);

function viewHtml(cur) {
  if (!ui.S) {
    return `<main style="flex:1;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:15px">Verbinde mit Home Assistant …</main>`;
  }
  if (phone && !PHONE_PAGES.has(cur)) {
    const [, label] = NAV.find((n) => n[0] === cur);
    return `<main style="padding:14px"><section class="card" style="display:flex;flex-direction:column;gap:8px;text-align:center;padding:26px 16px"><span class="lbl">${label}</span><b style="font-size:17px">Noch nicht fürs Smartphone angepasst</b><span class="k">Diese Ansicht folgt in einem der nächsten Schritte. Auf dem Tablet funktioniert sie wie gewohnt.</span></section></main>`;
  }
  if (cur === 'start') return startHtml(ui.S, ui.H, ui, phone ? 'phone' : 'tablet');
  if (cur === 'raum') return raumHtml(roomSlug(), ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'liste') return listeHtml(listKind(), ui.S, phone ? 'phone' : 'tablet', ui);
  if (cur === 'karte') return kartePageHtml(karteId(), ui.S);
  if (cur === 'alarm') return alarmHtml(ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'kameras') return kamerasHtml(ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'wetter') return wetterHtml(ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'kalender') return kalenderHtml(homeData(ui.S), ui, phone ? 'phone' : 'tablet');
  if (cur === 'uebersicht') return overviewHtml(ui.S, ui.H, ui, phone ? 'phone' : 'tablet');
  if (cur === 'waermepumpe') return wpHtml(ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'auto') return autoHtml(ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'einstellungen') return settingsHtml(ui.S, ui, phone ? 'phone' : 'tablet');
  if (cur === 'ruhe') return ruhePageHtml(ui.S, phone ? 'phone' : 'tablet');
  if (cur === 'seite') return customPageHtml(decodeURIComponent((location.hash.split('/')[2] || '')), ui.S, ui, phone ? 'phone' : 'tablet', gridHtml, layoutFor);
  const [, label] = NAV.find((n) => n[0] === cur);
  return `<main style="flex:1;display:flex;align-items:center;justify-content:center"><section class="card" style="width:520px;display:flex;flex-direction:column;gap:8px;text-align:center;padding:28px"><span class="lbl">${label}</span><b style="font-size:20px">Kommt als Nächstes</b><span style="font-size:14px;color:var(--soft);line-height:1.5">${SOON[cur]}</span></section></main>`;
}

// Neue Daten zeichnen wir nicht, solange ein Finger auf dem Bildschirm liegt: verschiebt sich dabei etwas, geht der Tipp sonst verloren
let pressing = 0, late = false;
window.addEventListener('pointerdown', () => { clearTimeout(pressing); pressing = setTimeout(pressEnd, 1500); }, true);
const pressEnd = () => { clearTimeout(pressing); pressing = 0; if (late) { late = false; draw(); } };
['pointerup', 'pointercancel'].forEach((ev) => window.addEventListener(ev, () => setTimeout(pressEnd, 60), true));   // der Klick kommt kurz danach

let queued = false, drawnHash = null;
/** Sieht gerade niemand die Seite (Ruhemodus, Browser im Hintergrund)? Ein Seitenwechsel wird trotzdem gezeichnet, damit z. B. Kamerabilder enden. */
const unseen = () => (isIdle() || document.hidden) && drawnHash === location.hash;
document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });
function draw() {
  if (queued || unseen()) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    drawnHash = location.hash;
    const cur = route();
    // Auch beim Anordnen bleibt der Seitenkopf oben (verdeckt von der Bearbeitungsleiste), sonst verschieben sich die Karten
    ui.headUp = withoutMenu();
    ui.noMenu = ui.headUp && !EM.on;
    ui.head = null;
    // Ohne Kopfzeile bekommt die Startseite deren Höhe dazu, die Karten rechnen mit TABLET.h
    const bare = cur === 'start' && ui.noMenu;
    TABLET.h = bare ? DESIGN_H : DESIGN_H - 52;
    const view = viewHtml(cur) + helpHtml(ui);   // vor der Kopfleiste: legt Titel und Knöpfe dafür in ui.head ab
    // Vollbildkarte: ohne Kopf- und Fußleiste
    render($top, cur === 'karte' || bare ? '' : phone ? topPhoneHtml(cur) : ui.noMenu ? topSlimHtml(cur) : topHtml(cur));
    render($bottom, phone && cur !== 'karte' ? bottomHtml(cur) : '');
    render($view, view);
    if (ui.S) syncMaps(homeData(ui.S));
    syncRollo();
    syncCams();
    syncRoomBars($view);
    syncLicht();
    syncEditMode();
    if (cur === 'uebersicht' && ui.eTab === 'statistik') loadStats(ui, draw);
    if (cur === 'uebersicht' && (ui.eTab === 'batterie' || ui.eTab === 'steuerung')) loadBattery(ui, draw, 'bat');
    if (cur === 'uebersicht' && ui.eTab === 'laden') loadBattery(ui, draw, 'chg');
  });
}

// --- Wärmepumpe steuern ---------------------------------------------------------
async function sendCtl(id, value, text, given) {
  // Alarmanlage mit PIN: erst abfragen, dann mit der Eingabe noch einmal hierher
  const pin = given ?? pinNeed(ui, id, value);
  if (pin === true) { askPin(ui, text, (p) => sendCtl(id, value, text, p), draw); draw(); return null; }
  let refused = null;
  ui.ctlBusy = id; ui.ctlErr = null; draw();
  try {
    const r = await fetch(api('api/control'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pin ? { entity_id: id, value, pin } : { entity_id: id, value }) });
    if (r.status === 423) refused = (await r.json().catch(() => ({}))).detail || 'Falsche PIN';
    else if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
    const d = new Date();
    if (!refused) ui.lastCtl = { text: `${text} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, at: Date.now() };
  } catch (e) {
    ui.ctlErr = { text: String(e.message || e), at: Date.now() };
  }
  ui.ctlBusy = null;
  // Abgelehnt ohne Eingabefeld (z. B. gemerkte PIN gilt nicht mehr): Feld mit der Meldung öffnen
  if (refused && given == null) askPin(ui, text, (p) => sendCtl(id, value, text, p), draw, refused);
  draw();
  return refused;
}

// --- Warmwasser-Automatik (Einstellungen ww_auto) ---------------------------------
async function sendWw(patch) {
  ui.wwBusy = true; ui.wwErr = null; draw();
  try {
    const r = await fetch(api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ww_auto: patch }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    ui.wwErr = { text: String(e.message || e), at: Date.now() };
  }
  ui.wwBusy = false;
  setTimeout(() => { ui.wwDraft = {}; draw(); }, 1500); // bis dahin ist der neue Stand per Live-Verbindung da
  draw();
}

// --- Wallbox: Ladeeinstellungen (Helfer in Home Assistant) und Ladeziel (Einstellungen car) ----------
async function sendWb(id, value, text) {
  ui.wbDraft[id] = value; ui.ctlErr = null; draw();
  try {
    const r = await fetch(api('api/control'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entity_id: id, value }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    ui.ctlErr = { text: String(e.message || e), at: Date.now() };
    delete ui.wbDraft[id];
  }
  setTimeout(() => { delete ui.wbDraft[id]; draw(); }, 2500); // bis dahin ist der neue Stand per Live-Verbindung da
  draw();
}

async function sendCar(patch) {
  ui.ctlErr = null; draw();
  try {
    // Werte mit Helfer in Home Assistant gehen dorthin, weil die Lade-Automatik dort rechnet; der Rest steht in settings.yaml
    const ctl = ui.S?.car?.ctl || {};
    const rest = {};
    for (const [key, value] of Object.entries(patch)) {
      if (!ctl[key]) { rest[key] = value; continue; }
      const r = await fetch(api('api/control'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entity_id: ctl[key], value }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
    }
    if (Object.keys(rest).length) {
      const r = await fetch(api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ car: rest }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
    }
  } catch (e) {
    ui.ctlErr = { text: String(e.message || e), at: Date.now() };
    ui.carDraft = {};
  }
  setTimeout(() => { ui.carDraft = {}; draw(); }, 1500);
  draw();
}

// --- Bedienung der Diagramme ----------------------------------------------------
let held = null, moved = false, startI = null, prevI = null, clearTimer = null;
function pick(el, e) {
  const r = el.getBoundingClientRect();
  const n = Number(el.dataset.n) || 96;
  const i = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)));
  ui.sel[el.dataset.chart] = i;
  clearTimeout(clearTimer);
  clearTimer = setTimeout(() => { ui.sel = { pv: null, price: null, hp24: null, hpd: null }; draw(); }, 45 * 1000); // Kiosk: Auswahl verschwindet von selbst
  draw();
  return i;
}
$view.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-chart]');
  if (!el) return;
  held = el; moved = false;
  prevI = ui.sel[el.dataset.chart];
  el.setPointerCapture?.(e.pointerId);
  startI = pick(el, e);
});
$view.addEventListener('pointermove', (e) => {
  if (!held) return;
  const before = ui.sel[held.dataset.chart];
  if (pick(held, e) !== before) moved = true;
});
const release = () => {
  if (held && !moved && prevI === startI) { ui.sel[held.dataset.chart] = null; draw(); } // zweites Antippen schließt
  held = null;
};
$view.addEventListener('pointerup', release);
$view.addEventListener('pointercancel', () => { held = null; });
$view.addEventListener('change', (e) => {
  const dv = e.target.closest?.('[data-dvsel]');
  if (dv) { deviceAction(ui, homeData(ui.S), 'option', { id: dv.dataset.dvsel, val: dv.value }, draw); draw(); return; }
  const ws = e.target.closest?.('[data-wxsensor]');
  if (ws) { weatherAction(ui, { entities: { weather_temp: ws.value } }, draw); return; }
  const st = e.target.closest?.('[data-suntime]');
  if (st && /^(\d\d:\d\d)?$/.test(st.value)) { sonneAction(ui, homeData(ui.S), st.dataset.suntime, { val: st.value, day: st.dataset.day }, draw); draw(); return; }
  const t = e.target.closest?.('[data-fptime]');
  if (!t || !/^\d\d:\d\d$/.test(t.value)) return;
  fireplaceAction(ui, ui.S, t.dataset.fptime, { val: t.value }, draw);
  draw();
});
// Energiefluss der Startseite: Tipp öffnet die passende Seite [Seite, Reiter bei Energie]
const FLOW_PAGES = { pv: ['uebersicht', 'jetzt'], netz: ['uebersicht', 'jetzt'], haus: ['uebersicht', 'jetzt'], rest: ['uebersicht', 'jetzt'], bat: ['uebersicht', 'batterie'], wp: ['waermepumpe'], auto: ['auto'] };
// Auf der Seite Energie: Tipp öffnet den Verlauf der Sensoren dahinter (nicht im Layout-Editor)
const FLOW_KEYS = {
  pv: [['pv_power'], 'Photovoltaik'], netz: [['grid_import_power', 'grid_export_power'], 'Netz'],
  bat: [['battery_soc', 'battery_charge_power', 'battery_discharge_power'], 'Batterie'], wp: [['heatpump_power'], 'Wärmepumpe'],
  auto: [['wallbox_power', 'car_soc'], 'Wallbox'], haus: [['house_power'], 'Haus'],
};
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.help) { ui.help = null; draw(); } });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ui.fpPop) { ui.fpPop = false; draw(); } });
window.addEventListener('keydown', (e) => { if (ui.pin && pinKey(ui, e.key, draw)) { e.preventDefault(); draw(); } });
$view.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-act][role="button"], [data-fn][role="button"]')) { e.preventDefault(); e.target.click(); }
});
// Auch in der Kopfleiste: dort stehen die Knöpfe der Seite, z. B. „Alle ausschalten“
[$view, $top].forEach((el) => el.addEventListener('click', (e) => {
  const fn = !e.target.closest('[data-act]') && route() !== 'einstellungen' && e.target.closest('[data-fn]');
  if (fn && route() === 'start' && FLOW_PAGES[fn.dataset.fn]) {
    const [page, tab] = FLOW_PAGES[fn.dataset.fn];
    if (tab) ui.eTab = tab;
    location.hash = `#/${page}`;
    return;
  }
  if (fn && FLOW_KEYS[fn.dataset.fn]) {
    const [keys, t] = FLOW_KEYS[fn.dataset.fn];
    const ids = sensorKeys(ui.S, ...keys);
    if (ids.length) openSensor(ui, ids, t);
    return;
  }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  const [kind, id] = a.dataset.act.split(':');
  if (kind === 'series') {
    ui.series[id] = !ui.series[id];
    try { localStorage.setItem('bed.series', JSON.stringify(ui.series)); } catch { /* egal */ }
  }
  if (kind === 'al') { alarmAction(ui, ui.S, id, a.dataset, sendCtl, draw); draw(); return; }
  if (kind === 'hilfe') { const was = ui.help; helpAction(ui, id, a, e.target); draw(); if (!was && ui.help) requestAnimationFrame(() => $view.querySelector("[data-act='hilfe:zu']")?.focus({ preventScroll: true })); return; }
  if (kind === 'ctl') { controlAction(ui, ui.S, id, a.dataset, sendCtl, draw); draw(); return; }
  if (kind === 'wb') { wbAction(ui, ui.S, id, a.dataset, sendWb); draw(); return; }
  if (kind === 'car') { carAction(ui, ui.S, id, a.dataset, sendCar); draw(); return; }
  if (kind === 'cv') { openRollo(ui, id); return; }
  if (kind === 'lt') { openLicht(ui, id); return; }
  if (kind === 'ent') { openEntity(ui, id); return; }
  if (kind === 'ctog') {
    // Schalter und Tasten eigener Karten: passender Dienst je Art, über die geprüfte Aktion des Servers
    const service = quickService(ui.S, id);
    if (!service) { openEntity(ui, id); return; }
    entityAction(id, service);
    return;
  }
  if (kind === 'cact') {
    // Bedienelemente eigener Karten (Thermostat, Rollo, Medien): Dienst und Wert stehen am Knopf, der Server prüft beides
    const raw = a.dataset.val;
    const value = raw == null ? undefined : raw === 'true' ? true : raw === 'false' ? false : Number.isFinite(Number(raw)) && raw !== '' ? Number(raw) : raw;
    entityAction(id, a.dataset.svc, value);
    return;
  }
  if (kind === 'ccam') {
    const cam = (homeData(ui.S).cameras || []).find((c) => (c.cams || []).includes(id));
    if (cam) openCamera(ui, cam.id); else openEntity(ui, id);
    return;
  }
  if (kind === 'cam') { openCamera(ui, id); return; }
  if (kind === 'sn') { openSensor(ui, id.split(','), a.dataset.title || ''); return; }
  if (kind === 'map') { mapAction(id); return; }
  if (kind === 'cal') { calAction(ui, id); draw(); return; }
  if (kind === 'sch') { schoolAck(ui, ui.S).then(draw); return; }
  if (kind === 'dv') { deviceAction(ui, homeData(ui.S), id, a.dataset, draw); draw(); return; }
  if (kind === 'gt') { gateAction(ui, homeData(ui.S), id, a.dataset, draw); draw(); return; }
  if (kind === 'sun') { sonneAction(ui, homeData(ui.S), id, a.dataset, draw); draw(); return; }
  if (kind === 'fpo') {   // Popup der Kaminsteuerung: öffnen, schließen, Tipp auf den dunklen Rand schließt
    if (id === 'bg' && e.target !== a) return;
    ui.fpPop = id === 'open';
    draw();
    return;
  }
  if (kind === 'fp') { fireplaceAction(ui, ui.S, id, a.dataset, draw); draw(); return; }
  if (kind === 'lst') { listAction(ui, ui.S, id, a.dataset, draw); draw(); return; }
  if (kind === 'au') { autoRun(ui, ui.S, id); draw(); setTimeout(draw, 4100); return; }
  if (kind === 'ww') { autoAction(ui, ui.S, id, a.dataset, sendWw); draw(); return; }
  if (kind === 'wx') { weatherAction(ui, { weather: { online: id === '1' } }, draw); return; }
  if (kind === 'pvadj') { pvAdjust(ui, id === '1', draw); return; }
  if (kind === 'bplearn') { learnAction(ui, id === '1', draw); return; }
  if (kind === 'ovs') {
    ui.ovs[id] = !ui.ovs[id];
    try { localStorage.setItem('bed.ovs', JSON.stringify(ui.ovs)); } catch { /* egal */ }
  }
  if (kind === 'hpser') {
    ui.hpSeries[id] = !ui.hpSeries[id];
    try { localStorage.setItem('bed.hpseries', JSON.stringify(ui.hpSeries)); } catch { /* egal */ }
  }
  if (kind === 'mehr') {
    ui.mehr = { ...(ui.mehr || {}), [id]: !ui.mehr?.[id] };
    try { localStorage.setItem('bed.mehr', JSON.stringify(ui.mehr)); } catch { /* egal */ }
  }
  if (kind === 'wptab') {
    ui.wpTab = id;
    try { localStorage.setItem('bed.wptab', id); } catch { /* egal */ }
    loadHp();
  }
  if (kind === 'etab') {
    ui.eTab = id;
    try { localStorage.setItem('bed.etab', id); } catch { /* egal */ }
  }
  if (kind === 'estm') ui.estatMetric = id;
  if (kind === 'esty') ui.estatYear = Number(id);
  if (kind === 'settab') { if (id !== 'preis') leavePriceSettings(); ui.setTab = id; try { localStorage.setItem('bed.settab', id); } catch { /* egal */ } }
  if (kind === 'theme') { setTheme(id); return; }
  if (kind === 'le') { layoutAction(ui, id, a.dataset, draw); return; }
  if (kind === 'day') { ui.priceDay = id; ui.sel.price = null; }
  draw();
}));

// --- Einpassen auf das Display ----------------------------------------------
function fit() {
  const now = isPhone();
  if (now !== phone) { phone = now; ui.phoneView = phone; document.documentElement.classList.toggle('phone', phone); }
  if (phone) { $stage.style.left = ''; $stage.style.top = ''; $stage.style.transform = ''; draw(); return; }
  const s = Math.min(window.innerWidth / DESIGN_W, window.innerHeight / DESIGN_H);
  $stage.style.transform = `scale(${s})`;
  $stage.style.left = `${(window.innerWidth - DESIGN_W * s) / 2}px`;
  $stage.style.top = `${(window.innerHeight - DESIGN_H * s) / 2}px`;
}
layoutPointer(ui, $view, draw);
initEditMode(ui, $view, $stage, draw);
initWandtablet(ui, $view, $stage, draw);
initVollbild(draw);
initCustomUi(ui, $view, draw);
initReminders(ui, $view, draw);
initPriceSettings(ui, $view, draw);
initBackup(ui, $view, draw);
setDrawHook(draw);
setCustomRender((id, ctx) => customCardHtml(id, ui.S, ctx, ui));
// Schieber eigener Karten (Helligkeit, Rollo-Position, Lautstärke): beim Loslassen senden
$view.addEventListener('change', (e) => {
  const r = e.target.closest('[data-cset]');
  if (!r) return;
  entityAction(r.dataset.cset, r.dataset.svc, Number(r.value) * Number(r.dataset.scale || 1));
});
$view.addEventListener('input', (e) => { const r = e.target.closest('.ec-range'); if (r) r.style.setProperty('--p', `${r.value}%`); });
// Leere eigene Ansicht: Knopf „Karte hinzufügen“
$view.addEventListener('click', (e) => { const b = e.target.closest('[data-ep]'); if (b) startEditNewCard(b.dataset.ep); });
window.addEventListener('resize', () => { fit(); draw(); });
window.addEventListener('hashchange', () => { if (ui.confirm) { delete ui.drafts[ui.confirm.id]; ui.confirm = null; } ui.help = null; ui.fpPop = false; ui.pin = null; ui.pinMem = null; ui.alSet = false; if (!location.hash.startsWith('#/einstellungen')) leavePriceSettings(); draw(); });
fit();

/** Aktion an einer Entität über den Server (prüft Freigabe, Dienst und Wert). Fehler als kurze Meldung. */
function entityAction(id, service, value) {
  fetch(api('api/entity/action'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, service, value }) })
    .then((r) => { if (!r.ok) r.json().then((j) => toast(typeof j.detail === 'string' ? j.detail : 'Nicht ausgeführt')).catch(() => toast('Nicht ausgeführt')); })
    .catch(() => toast('Keine Verbindung'));
}

/** Kurze Meldung unten auf dem Bildschirm (z. B. wenn Home Assistant eine Aktion ablehnt). */
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'alert');
  t.textContent = msg;
  $stage.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// --- Einstellungen (Theme, Akzent, Animationen) --------------------------------
async function loadSettings() {
  try {
    const cfg = await (await fetch(api('api/settings'))).json();
    const d = cfg.display || {};
    ui.theme = d.theme || 'nachtblau';
    setCustomLayout(d.layout);
    setCustomFlow(d.flow, d.flow_grid);
    setCustomFlow(d.flow_start, 48, 'start');
    setCustomInner(d.inner);
    if (!priceDraftDirty()) setPriceOpts(d.price);
    setCustom(d);
    document.documentElement.dataset.theme = ui.theme;
    document.documentElement.style.setProperty('--accent', d.accent || '');
    if (!d.accent) document.documentElement.style.removeProperty('--accent');
    document.body.classList.toggle('no-anim', d.animations === false);
  } catch { /* Standardwerte bleiben */ }
}

async function setTheme(id) {
  ui.theme = id; ui.themeErr = null;
  document.documentElement.dataset.theme = id;
  draw();
  try {
    const r = await fetch(api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display: { theme: id } }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    ui.themeErr = String(e.message || e);
    setTimeout(() => { ui.themeErr = null; draw(); }, 5000);
  }
  draw();
}

// --- Live-Daten ----------------------------------------------------------------
/** Geänderte Teile in den Stand übernehmen (Format siehe app/main.py: delta_message). "home.x" sind Unterschlüssel
 *  der Startseite; ist die Startseite gerade leer, kommt "home": null als ganzer Teil. */
function applyDelta(S, m) {
  for (const k of m.removed || []) {
    if (k.startsWith('home.')) { if (S.home) delete S.home[k.slice(5)]; } else delete S[k];
  }
  for (const [k, v] of Object.entries(m.delta)) {
    if (!k.startsWith('home.')) { S[k] = v; continue; }
    if (!S.home || typeof S.home !== 'object') S.home = {};
    S.home[k.slice(5)] = v;
  }
  if (m.ts != null) S.ts = m.ts;
}

function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}${base}ws`);
  ws.onopen = () => { ui.wsOpen = true; draw(); };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.delta) {
      // Nur geänderte Teile (siehe app/main.py): ohne vollen Stand davor nichts tun, der kommt beim Verbinden
      if (!ui.S) return;
      applyDelta(ui.S, m);
    } else ui.S = m;
    if (pressing) late = true; else draw();
    syncWandtablet();
  };
  ws.onclose = () => { ui.wsOpen = false; draw(); setTimeout(connect, 2000); };
  ws.onerror = () => ws.close();
}

async function loadHistory() {
  try {
    const r = await fetch(api('api/history'));
    if (r.ok) { ui.H = await r.json(); draw(); }
  } catch { /* beim nächsten Durchlauf erneut */ }
}

async function loadHp() {
  if (route() !== 'waermepumpe') return;
  const get = async (p) => { const r = await fetch(api(p)); return r.ok ? r.json() : null; };
  try {
    ui.hp24 = (await get('api/hp/day')) || ui.hp24;
    if (ui.wpTab === 'stat') ui.hpd = (await get('api/hp/days')) || ui.hpd;
    if (!ui.hpPhotoChecked) { ui.hpPhotoChecked = true; ui.hpPhoto = !!(await get('api/hp/has-image'))?.photo; }
    draw();
  } catch { /* beim nächsten Durchlauf erneut */ }
}
window.addEventListener('hashchange', loadHp);

loadSettings();
connect();
loadHistory();
setInterval(loadHistory, 5 * 60 * 1000);
setInterval(loadHp, 5 * 60 * 1000);
loadHp();
setInterval(loadSettings, 60 * 1000);
setInterval(draw, 30 * 1000); // Uhrzeit-Markierung und aktuelle Stunde
draw();
