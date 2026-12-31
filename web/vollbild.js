// Vollbild: blendet die Kopfzeile und die Seitenleiste von Home Assistant aus, solange die App dort eingebettet ist.
// Home Assistant bietet dafür Nachrichten an das umgebende Fenster an („Kiosk-Modus“); ohne Antwort bleibt alles wie bisher.
import { devicePrefs } from './device.js';
import { isPhone } from './layout.js';

export const embedded = () => window.parent !== window;
const send = (type, data = {}) => window.parent.postMessage({ type: `home-assistant/${type}`, ...data }, location.origin);

let answered = false;   // Hat Home Assistant geantwortet? Erst dann funktioniert auch das Öffnen der Seitenleiste.

/** Ist die Kopfzeile von Home Assistant weg, braucht die App selbst einen Weg zur Seitenleiste. */
export const isFull = () => answered && !!devicePrefs().full;

/** Knopf, der die Seitenleiste von Home Assistant öffnet; leer, solange die Kopfzeile noch da ist. */
export function haMenuBtn(cls = '', style = '') {
  if (!isFull()) return '';
  return `<button type="button" class="nav3d ${cls}" data-hamenu aria-label="Menü von Home Assistant öffnen" title="Menü von Home Assistant" style="${style}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>`;
}

/** Einstellung an Home Assistant weitergeben, beim Start und nach jedem Umschalten.
 *  handleSafeArea: Manche Tablets (z. B. von Lenovo) melden auch im Vollbild noch den Platz der Statusleiste, Home Assistant
 *  ließe ihn dann leer. Am Handy bleibt er frei, dort kann eine Kamera im Bild sitzen. */
export function syncFull() {
  if (!embedded()) return;
  syncColor();
  if (devicePrefs().full) send('subscribe-properties', { kioskMode: true, handleSafeArea: !!outerDoc().fullscreenElement && !isPhone() });
  else { send('unsubscribe-properties'); leaveScreen(); }
}

// Die Home-Assistant-App und Fully Kiosk haben einen eigenen, dauerhaften Vollbildmodus, dort nicht dazwischenfunken
const ownApp = () => !!(window.externalApp || window.externalAppV2 || window.fully) || /Home Assistant\//.test(navigator.userAgent);
const outerDoc = () => { try { return window.parent.document; } catch { return document; } };

/** Einen Streifen, den das Tablet selbst freihält, füllt der Browser mit der theme-color der Seite: an den Hintergrund
 *  der App angleichen, damit er nicht auffällt. Beim Ausschalten und Verlassen gilt wieder die Farbe von Home Assistant. */
let haColor = null;
function syncColor(on = !!devicePrefs().full) {
  const meta = outerDoc().querySelector('meta[name="theme-color"]');
  if (!meta || !embedded()) return;
  if (!on) { if (haColor != null) meta.content = haColor; haColor = null; return; }
  const el = document.documentElement;
  const c = el.classList.contains('idle-on') ? '#000000' : getComputedStyle(el).getPropertyValue('--bg').trim();
  if (haColor == null) haColor = meta.content;
  if (c && meta.content !== c) meta.content = c;
}

/** Leiste mit Uhrzeit und Akku im Browser ausblenden. Browser erlauben das nur direkt nach einer Berührung und beenden es
 *  beim Neuladen, deshalb versucht es jede Berührung, solange es aus ist. Die ganze Seite von Home Assistant geht ins
 *  Vollbild, nicht nur die App, sonst wäre die Seitenleiste unsichtbar. */
let asking = false;
async function enterScreen() {
  const d = outerDoc();
  if (asking || !devicePrefs().full || ownApp() || d.fullscreenElement || !d.documentElement.requestFullscreen) return;
  asking = true;
  try { await d.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* nicht erlaubt: nächste Berührung */ }
  asking = false;
  if (!devicePrefs().full) leaveScreen();   // derselbe Tipp hat das Vollbild ausgeschaltet
}
function leaveScreen() {
  const d = outerDoc();
  if (d.fullscreenElement) d.exitFullscreen().catch(() => {});
}

export function initVollbild(draw) {
  if (!embedded()) return;
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== location.origin || e.data?.type !== 'home-assistant/properties' || answered) return;
    answered = true;
    draw();
  });
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-hamenu]')) send('toggle-menu'); });
  // Am Fenster und in der Einfangphase: auch die Berührung, die den Ruhemodus weckt, soll zählen
  ['pointerup', 'click'].forEach((ev) => window.addEventListener(ev, enterScreen, true));
  outerDoc().addEventListener('fullscreenchange', syncOnChange);
  window.addEventListener('pagehide', () => { outerDoc().removeEventListener('fullscreenchange', syncOnChange); syncColor(false); });
  window.addEventListener('pageshow', (e) => { if (e.persisted) syncFull(); });
  // Theme gewechselt oder Ruhemodus an/aus: Farbe nachziehen
  new MutationObserver(() => syncColor()).observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
  syncFull();
}
const syncOnChange = () => { if (devicePrefs().full) syncFull(); };
