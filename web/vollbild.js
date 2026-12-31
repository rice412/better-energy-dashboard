// Vollbild: blendet die Kopfzeile und die Seitenleiste von Home Assistant aus, solange die App dort eingebettet ist.
// Home Assistant bietet dafür Nachrichten an das umgebende Fenster an („Kiosk-Modus“); ohne Antwort bleibt alles wie bisher.
// Bewusst ohne requestFullscreen: Chrome zeigt bei jedem Start einen Hinweis, der sich nicht unterdrücken lässt.
import { devicePrefs } from './device.js';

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

/** Einstellung an Home Assistant weitergeben, beim Start und nach jedem Umschalten. */
export function syncFull() {
  if (!embedded()) return;
  if (devicePrefs().full) send('subscribe-properties', { kioskMode: true });
  else send('unsubscribe-properties');
}

export function initVollbild(draw) {
  if (!embedded()) return;
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.origin !== location.origin || e.data?.type !== 'home-assistant/properties' || answered) return;
    answered = true;
    draw();
  });
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-hamenu]')) send('toggle-menu'); });
  syncFull();
}
