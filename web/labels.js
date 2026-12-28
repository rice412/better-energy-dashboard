import { esc } from './util.js';

// Einstellungen einer Entität (Zahnrad im Popup): Labels aus Home Assistant zuweisen.
// Liegt als eigenes Fenster über dem Popup, aus dem es geöffnet wurde; Schließen führt dorthin zurück.

// Farben der Labels wie in Home Assistant (Namen der Farbpalette), sonst wird der Wert direkt genommen
const COLORS = {
  primary: '#03a9f4', accent: '#ff9800', red: '#f44336', pink: '#e91e63', purple: '#926bc7', 'deep-purple': '#6e41ab', indigo: '#3f51b5',
  blue: '#2196f3', 'light-blue': '#03a9f4', cyan: '#00bcd4', teal: '#009688', green: '#4caf50', 'light-green': '#8bc34a', lime: '#cddc39',
  yellow: '#ffeb3b', amber: '#ffc107', orange: '#ff9800', 'deep-orange': '#ff6f22', brown: '#795548', 'light-grey': '#bdbdbd', grey: '#9e9e9e',
  'dark-grey': '#606060', 'blue-grey': '#607d8b', black: '#000000', white: '#ffffff',
};
const color = (c) => (!c ? '#8a94a6' : COLORS[c] || (/^(#|rgb|hsl)/.test(c) ? c : '#8a94a6'));
const GEAR = 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z';

/** Zahnrad für den Kopf eines Popups. attr ist das Daten-Attribut, an dem das jeweilige Popup den Klick erkennt. */
export const gearButton = (attr) => `<button class="nav3d cv-x cv-gear" ${attr} aria-label="Einstellungen der Entität" title="Einstellungen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${GEAR}"/></svg></button>`;

let ui = null, box = null, eid = '', name = '', data = null, err = '', busy = false, req = 0;

export function openLabels(appUi, id, title = '') {
  ui = appUi;
  closeLabels();
  eid = id; name = title;
  box = document.createElement('div');
  box.className = 'cv-back lb-back';
  box.innerHTML = '<div class="cv-pop card lb-pop" role="dialog" aria-modal="true" aria-label="Einstellungen"><div class="lb-body"></div></div>';
  document.getElementById('stage').appendChild(box);
  box.addEventListener('click', onClick);
  load();
}

export function closeLabels() {
  box?.remove();
  box = null; data = null; err = ''; busy = false; req++;
}

export const labelsOpen = () => !!box;

async function load() {
  const my = ++req;
  paint();
  if (ui.S?.home?.demo) { err = 'In der Vorschau mit Beispieldaten lassen sich keine Labels setzen.'; paint(); return; }
  try {
    const r = await fetch(ui.api(`api/labels?id=${encodeURIComponent(eid)}`));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `Fehler ${r.status}`);
    if (my === req) { data = j; paint(); }
  } catch (e) { if (my === req) { err = e.message || String(e); paint(); } }
}

async function toggle(id) {
  if (!data || busy) return;
  const before = data.selected;
  const next = before.includes(id) ? before.filter((x) => x !== id) : [...before, id];
  data = { ...data, selected: next };   // sofort zeigen, bei Fehler zurück
  busy = true; err = ''; paint();
  try {
    const r = await fetch(ui.api('api/labels'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: eid, labels: next }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `Fehler ${r.status}`);
    data = j;
  } catch (e) {
    data = { ...data, selected: before };
    err = `Nicht gespeichert: ${e.message || e}`;
  }
  busy = false; paint();
}

function onClick(e) {
  if (e.target === box) { closeLabels(); return; }
  const b = e.target.closest('[data-lb]');
  if (!b) return;
  if (b.dataset.lb === 'exit') closeLabels();
  else toggle(b.dataset.lb);
}

function paint() {
  if (!box) return;
  let body = '<div class="sn-msg">Lädt …</div>';
  if (data) {
    const chips = data.labels.map((l) => {
      const on = data.selected.includes(l.id), dev = data.device.includes(l.id);
      return `<button class="lb-chip${on ? ' on' : ''}" data-lb="${esc(l.id)}" aria-pressed="${on}" style="--lb:${color(l.color)}"${busy ? ' disabled' : ''}><i></i>${esc(l.name)}${dev ? '<span class="k"> · vom Gerät</span>' : ''}</button>`;
    }).join('');
    const hide = data.selected.includes(data.exclude) || data.device.includes(data.exclude);
    body = `<div class="lb-sec"><span class="k">Labels</span><div class="lb-chips">${chips || '<span class="k">In Home Assistant sind keine Labels angelegt.</span>'}</div></div>
${hide ? '<div class="lb-note">Mit diesem Label wird die Entität im Dashboard ausgeblendet. Wieder einblenden: das Label hier oder in Home Assistant entfernen.</div>' : ''}
${data.device.length ? '<div class="lb-note k">Labels „vom Gerät“ sind am Gerät gesetzt und gelten für alle seine Entitäten. Sie lassen sich nur in Home Assistant am Gerät ändern.</div>' : ''}`;
  }
  box.querySelector('.lb-body').innerHTML = `<div class="cv-head"><button class="nav3d cv-x" data-lb="exit" aria-label="Einstellungen schließen"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg></button><span class="cv-title"><span class="k">${esc(eid)}</span><b>${esc(name || 'Einstellungen')}</b></span></div>
${body}${err ? `<div class="cv-err" role="alert">${esc(err)}</div>` : ''}`;
}

// Escape schließt nur dieses Fenster, nicht das Popup darunter
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) { e.stopImmediatePropagation(); closeLabels(); } }, true);
window.addEventListener('hashchange', closeLabels);
