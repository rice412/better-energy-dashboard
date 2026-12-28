// Ansicht direkt bearbeiten: langes Drücken auf eine Seite zeigt oben rechts einen Stift. Damit wird die
// aktuelle Seite zum Editor: Karten ziehen, Größe ändern, über einer anderen Karte halten tauscht beide,
// ausblenden und über "+" wieder hinzufügen. Gespeichert wird erst mit "Fertig" (settings.yaml, display.layout).
// Es wird das Profil des Geräts bearbeitet, auf dem man gerade ist (Tablet oder Smartphone).
import { esc, render } from './util.js';
import { LAYOUT_PAGES, SUB, defaultFor, isPhone, layoutFor, roomPages, setCardChrome, setCustomLayout, setEditDraft } from './layout.js';
import { beginDrag, roomsOf } from './layouteditor.js';

const PRESS_MS = 600;      // so lange drücken, bis der Stift erscheint
const PEN_MS = 6000;       // so lange bleibt der Stift sichtbar
const SLOP = 10;           // so weit darf der Finger beim langen Drücken wandern
const UNDO_MAX = 50;
const CONFIRM_MS = 3000;   // "Verwerfen?" muss innerhalb dieser Zeit bestätigt werden

/** Zustand des Bearbeitens. le-kompatibel (drag, swapId), damit beginDrag aus dem Layout-Editor passt. */
export const EM = { on: false, page: '', profile: 'tablet', draft: null, saved: '', undo: [], redo: [], drag: null, swapId: null, tray: false, msg: null, busy: false, confirm: 0, pen: null };

let ui = null, draw = () => {}, host = null, view = null;
const clone = (v) => JSON.parse(JSON.stringify(v));
const snap = () => JSON.stringify(EM.draft);

/** Namen der Karten einer Seite, wie im Layout-Editor. */
function pageInfo(page) {
  const rooms = ui ? roomsOf(ui) : [];
  return LAYOUT_PAGES.find((p) => p[0] === page) || roomPages(rooms).find((p) => p[0] === page) || [page, page, {}];
}
const labelOf = (id) => pageInfo(EM.page)[2][id] || id;

// --- Bedienelemente über jeder Karte (in gridHtml eingesetzt, damit das Neuzeichnen sie nicht entfernt) ---
function cardChrome(c, half) {
  const drag = EM.drag?.id === c.id, swap = EM.swapId === c.id;
  return `<div class="em-card${drag ? ' drag' : ''}${swap ? ' swap' : ''}" data-emc="${esc(c.id)}" style="inset:${half}px" tabindex="0" role="group" aria-label="${esc(labelOf(c.id))}: ziehen zum Verschieben, Pfeiltasten verschieben, mit Umschalt die Größe ändern">
<span class="em-name">${EM.profile === 'phone' ? svg('M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01', 14) : ''}${swap ? '⇄ Tauschen' : esc(labelOf(c.id))}</span>
<button type="button" class="em-x" data-em="hide" data-v="${esc(c.id)}" aria-label="${esc(labelOf(c.id))} ausblenden">${svg('M6 6l12 12M18 6L6 18', 14)}</button>
<span class="em-rz em-rz-r" data-emrz="r"></span><span class="em-rz em-rz-b" data-emrz="b"></span><span class="em-rz em-rz-c" data-emrz="c" aria-hidden="true"></span>
</div>`;
}

const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  plus: 'M12 5v14M5 12h14',
  reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  check: 'M5 12l5 5 9-11',
};

// --- Leiste, Fach und Stift (eigener Bereich in #stage, außerhalb der Seite) ---------------------
function hostHtml() {
  if (!EM.on) {
    if (!EM.pen || Date.now() > EM.pen.until) return '';
    return `<button type="button" class="em-pen nav3d" data-em="enter" aria-label="Diese Ansicht bearbeiten" title="Ansicht bearbeiten">${svg(I.pen, 20)}<span>Bearbeiten</span></button>`;
  }
  const phone = EM.profile === 'phone';
  const hidden = hiddenCards();
  const msg = EM.msg ? `<span class="em-msg${EM.msg.ok ? ' ok' : ''}" role="status">${esc(EM.msg.text)}</span>` : '';
  const sure = EM.confirm && Date.now() < EM.confirm;
  const dirty = snap() !== EM.saved;
  const btn = (op, icon, label, extra = '', on = false) => `<button type="button" class="nav3d em-b${on ? ' on' : ''}" data-em="${op}" aria-label="${label}" title="${label}"${extra}>${svg(icon)}${phone ? '' : `<span>${label}</span>`}</button>`;
  const bar = `<div class="em-bar" role="toolbar" aria-label="Ansicht bearbeiten">
<span class="em-title">${svg(I.pen, 18)}<b>${esc(pageInfo(EM.page)[1])}</b>${phone ? '' : `<span class="k">${EM.profile === 'phone' ? 'Smartphone' : 'Tablet'}</span>`}</span>
${msg}
<span class="em-tools">
<button type="button" class="nav3d em-b em-i" data-em="undo" aria-label="Rückgängig" title="Rückgängig"${EM.undo.length ? '' : ' disabled'}>${svg(I.undo)}</button>
<button type="button" class="nav3d em-b em-i" data-em="redo" aria-label="Wiederholen" title="Wiederholen"${EM.redo.length ? '' : ' disabled'}>${svg(I.redo)}</button>
${btn('tray', I.plus, `Karte${hidden.length ? ` (${hidden.length})` : ''}`, ` aria-expanded="${EM.tray}"`, EM.tray)}
${btn('reset', I.reset, 'Standard')}
<button type="button" class="nav3d em-b${sure ? ' warn' : ''}" data-em="cancel">${sure ? 'Verwerfen?' : 'Abbrechen'}</button>
<button type="button" class="nav3d em-b em-done" data-em="done"${EM.busy ? ' disabled' : ''}>${svg(I.check)}<span>${dirty ? 'Fertig' : 'Schließen'}</span></button>
</span></div>`;
  const tray = EM.tray ? `<div class="em-tray" role="dialog" aria-label="Karte hinzufügen">
<div class="em-tray-h"><b>Karte hinzufügen</b><span class="k">${hidden.length ? 'Antippen setzt sie auf den ersten freien Platz' : 'Alle Karten dieser Seite sind schon sichtbar'}</span></div>
${hidden.length ? `<div class="em-tray-list">${hidden.map(([id, name]) => `<button type="button" class="nav3d em-add" data-em="add" data-v="${esc(id)}">${svg(I.plus, 16)}${esc(name)}</button>`).join('')}</div>` : ''}
</div>` : '';
  return bar + tray;
}

function hiddenCards() {
  const used = new Set(EM.draft.map((c) => c.id));
  return Object.entries(pageInfo(EM.page)[2]).filter(([id]) => !used.has(id));
}

// --- Raster der Seite -------------------------------------------------------------------------
function gridEl() {
  return view?.querySelector(`[data-egrid="${CSS.escape(EM.page)}"]`) || null;
}

/** Rastermaße in ungedrehten px und ein Ersatz-"canvas" für beginDrag, der genau die Inhaltsfläche des Rasters beschreibt. */
function gridGeom(grid) {
  const cs = getComputedStyle(grid);
  const pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
  const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
  const cols = Number(grid.dataset.ecols), rows = Number(grid.dataset.erows);
  const W = grid.offsetWidth - pl - pr, H = grid.offsetHeight - pt - pb;
  const canvas = {
    offsetWidth: W,
    getBoundingClientRect() {
      const r = grid.getBoundingClientRect();
      const s = r.width / grid.offsetWidth || 1;
      return { left: r.left + pl * s, top: r.top + pt * s, width: W * s, height: H * s };
    },
  };
  const ch = EM.profile === 'phone' ? Number(grid.dataset.epy) : H / rows;
  return { cols, rows, cw: W / cols, ch, canvas };
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function fits(c, cols, rows, ignore) {
  if (c.x < 1 || c.y < 1 || c.x + c.w - 1 > cols || (rows && c.y + c.h - 1 > rows)) return false;
  return !EM.draft.some((o) => o.id !== ignore && overlap(c, o));
}

/** Erster freier Platz für eine Karte, zuerst in Standardgröße, dann schrittweise kleiner. */
function freeSpot(id) {
  const grid = gridEl();
  const cols = grid ? Number(grid.dataset.ecols) : 48;
  const phone = EM.profile === 'phone';
  const rows = phone ? 0 : (grid ? Number(grid.dataset.erows) : 32);
  const def = (defaultFor(EM.profile, EM.page) || []).find((c) => c.id === id) || { w: 3 * SUB, h: 3 * SUB };
  if (phone) {   // Smartphone: einfach unten anhängen, die Seite scrollt
    const y = Math.max(0, ...EM.draft.map((c) => c.y + c.h - 1)) + 1;
    return { id, x: 1, y, w: cols, h: def.h };
  }
  for (let w = Math.min(def.w, cols), h = def.h; w >= SUB && h >= SUB;) {
    for (let y = 1; y + h - 1 <= rows; y += 1) {
      for (let x = 1; x + w - 1 <= cols; x += 1) if (fits({ x, y, w, h }, cols, rows, id)) return { id, x, y, w, h };
    }
    if (w >= h) w -= SUB; else h -= SUB;
  }
  return null;
}

// --- Ablauf -------------------------------------------------------------------------------------
function remember(before) {
  if (before === snap()) return;
  EM.undo.push(before);
  if (EM.undo.length > UNDO_MAX) EM.undo.shift();
  EM.redo = [];
}

function change(fn) {
  const before = snap();
  fn();
  remember(before);
  EM.msg = null;
  draw();
}

function enter(page) {
  roomsOf(ui);   // Kamin-, Geräte- und Torräume kennen, bevor das Standardlayout gewählt wird
  const profile = isPhone() ? 'phone' : 'tablet';
  setEditDraft(null);
  const draft = clone(layoutFor(profile, page) || []);
  Object.assign(EM, { on: true, page, profile, draft, saved: JSON.stringify(draft), undo: [], redo: [], drag: null, swapId: null, tray: false, msg: null, busy: false, confirm: 0, pen: null });
  setEditDraft(EM);
  document.documentElement.classList.add('em-on');
  draw();
}

export function exitEdit() {
  if (!EM.on) return;
  EM.on = false; EM.draft = null; EM.tray = false; EM.drag = null; EM.swapId = null;
  setEditDraft(null);
  document.documentElement.classList.remove('em-on');
  draw();
}

async function save() {
  if (!EM.draft.length) { EM.msg = { ok: false, text: 'Mindestens eine Karte muss sichtbar bleiben' }; draw(); return; }
  if (snap() === EM.saved) { exitEdit(); return; }
  // Entspricht der Entwurf dem Standard, wird das eigene Layout gelöscht: so wirken spätere Verbesserungen am Standard weiter
  const def = defaultFor(EM.profile, EM.page) || [];
  const same = JSON.stringify(EM.draft.map(({ id, x, y, w, h }) => ({ id, x, y, w, h }))) === JSON.stringify(def.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })));
  EM.busy = true; draw();
  try {
    const body = { display: { layout: { [EM.profile]: { [EM.page]: same ? [] : EM.draft } } } };
    const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
    setCustomLayout(j.display?.layout);
    EM.busy = false;
    exitEdit();
  } catch (e) {
    EM.busy = false;
    EM.msg = { ok: false, text: `Nicht gespeichert: ${e.message || e}` };
    draw();
  }
}

function action(op, v) {
  if (op === 'enter') { if (EM.pen) enter(EM.pen.page); return; }
  if (!EM.on) return;
  if (op === 'undo' && EM.undo.length) { EM.redo.push(snap()); EM.draft.splice(0, EM.draft.length, ...JSON.parse(EM.undo.pop())); EM.msg = null; draw(); return; }
  if (op === 'redo' && EM.redo.length) { EM.undo.push(snap()); EM.draft.splice(0, EM.draft.length, ...JSON.parse(EM.redo.pop())); EM.msg = null; draw(); return; }
  if (op === 'tray') { EM.tray = !EM.tray; draw(); return; }
  if (op === 'hide') { change(() => { const i = EM.draft.findIndex((c) => c.id === v); if (i >= 0) EM.draft.splice(i, 1); }); return; }
  if (op === 'add') {
    const spot = freeSpot(v);
    if (!spot) { EM.msg = { ok: false, text: 'Kein freier Platz: erst eine Karte verkleinern oder ausblenden' }; draw(); return; }
    change(() => { EM.draft.push(spot); });
    if (!hiddenCards().length) { EM.tray = false; draw(); }
    return;
  }
  if (op === 'reset') { change(() => { EM.draft.splice(0, EM.draft.length, ...clone(defaultFor(EM.profile, EM.page) || [])); }); EM.msg = { ok: true, text: 'Standard geladen, mit Fertig übernehmen' }; draw(); return; }
  if (op === 'cancel') {
    if (snap() === EM.saved || (EM.confirm && Date.now() < EM.confirm)) { exitEdit(); return; }
    EM.confirm = Date.now() + CONFIRM_MS; draw();
    setTimeout(() => { EM.confirm = 0; draw(); }, CONFIRM_MS + 50);
    return;
  }
  if (op === 'done') save();
}

/** Karte mit der Tastatur: Pfeile verschieben um eine feine Zelle, mit Umschalt ändert sich die Größe. */
function keyMove(id, key, size) {
  const grid = gridEl();
  if (!grid) return;
  const g = gridGeom(grid);
  const c = EM.draft.find((x) => x.id === id);
  if (!c) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  const want = size ? { ...c, w: Math.max(1, c.w + d[0]), h: Math.max(1, c.h + d[1]) } : { ...c, x: c.x + d[0], y: c.y + d[1] };
  if (fits(want, g.cols, g.rows, id)) change(() => Object.assign(c, want));
}

// --- Einbinden ----------------------------------------------------------------------------------
/** Einmal von app.js aufgerufen. */
export function initEditMode(appUi, $view, $stage, drawFn) {
  ui = appUi; view = $view; draw = drawFn;
  host = document.createElement('div');
  host.id = 'em-host';
  $stage.appendChild(host);
  setCardChrome(cardChrome);

  // Langes Drücken: Stift anbieten, wenn die Seite ein Raster hat
  let press = null, swallow = false;
  const cancelPress = () => { if (press) { clearTimeout(press.t); press = null; } };
  $view.addEventListener('pointerdown', (e) => {
    swallow = false;
    if (EM.on || e.button > 0) return;
    if (e.target.closest('input,select,textarea,[data-chart],.leaflet-container,[contenteditable]')) return;
    const x = e.clientX, y = e.clientY;
    press = { x, y, t: setTimeout(() => {
      press = null;
      const grids = [...$view.querySelectorAll('[data-egrid]')];
      if (!grids.length) return;
      // mehrere Raster (selten): das größte ist die Seite
      const g = grids.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight)[0];
      EM.pen = { page: g.dataset.egrid, until: Date.now() + PEN_MS };
      swallow = true;   // das Loslassen soll keinen Knopf unter dem Finger auslösen
      navigator.vibrate?.(15);
      draw();
      setTimeout(draw, PEN_MS + 50);
    }, PRESS_MS) };
  });
  $view.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) cancelPress(); });
  ['pointerup', 'pointercancel', 'scroll'].forEach((ev) => $view.addEventListener(ev, cancelPress, true));
  window.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
  $view.addEventListener('contextmenu', (e) => { if (press || EM.pen || EM.on) e.preventDefault(); });

  // Beim Bearbeiten: Klicks gehören dem Editor, nicht den Karten
  $view.addEventListener('click', (e) => {
    if (!EM.on) return;
    e.preventDefault(); e.stopPropagation();
    const b = e.target.closest('[data-em]');
    if (b) action(b.dataset.em, b.dataset.v);
  }, true);
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-em]');
    if (b && !b.disabled) action(b.dataset.em, b.dataset.v);
  });

  // Ziehen und Größe ändern; über einer anderen Karte kurz halten tauscht beide
  $view.addEventListener('pointerdown', (e) => {
    if (!EM.on) return;
    e.stopPropagation();
    const card = e.target.closest('[data-emc]');
    if (!card || e.target.closest('[data-em]')) return;
    // Smartphone: die Seite muss scrollen können, gezogen wird nur am Namen, die Größe an den Anfassern
    if (EM.profile === 'phone' && !e.target.closest('.em-name,[data-emrz]')) return;
    const grid = card.closest('[data-egrid]');
    if (!grid) return;
    const g = gridGeom(grid);
    const before = snap();
    const rz = e.target.closest('[data-emrz]')?.dataset.emrz;
    beginDrag(e, { le: EM, draw, list: EM.draft, id: card.dataset.emc, canvas: g.canvas, cols: g.cols, rows: g.rows, cw: g.cw, ch: g.ch, rz, dirty: () => { EM.msg = null; } });
    const end = () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); setTimeout(() => { remember(before); draw(); }, 0); };
    window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
  }, true);

  window.addEventListener('keydown', (e) => {
    if (!EM.on) return;
    if (e.key === 'Escape') { if (EM.tray) { EM.tray = false; draw(); } else action('cancel'); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); action(e.shiftKey ? 'redo' : 'undo'); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); action('redo'); return; }
    const card = e.target.closest?.('[data-emc]');
    if (card && e.key.startsWith('Arrow')) { e.preventDefault(); keyMove(card.dataset.emc, e.key, e.shiftKey); }
    if (card && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); action('hide', card.dataset.emc); }
  });
  // Seitenwechsel beendet das Bearbeiten ohne zu speichern
  window.addEventListener('hashchange', () => { EM.pen = null; exitEdit(); });
}

/** Nach jedem Zeichnen: Leiste, Fach und Stift aktualisieren. Verschwindet die Seite (z. B. anderer Reiter), endet das Bearbeiten. */
export function syncEditMode() {
  if (!host) return;
  if (EM.on && !gridEl() && view?.querySelector('[data-egrid]')) { exitEdit(); return; }
  render(host, hostHtml());
}
