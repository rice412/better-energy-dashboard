// Ansicht direkt bearbeiten: langes Drücken auf eine Seite zeigt oben rechts einen Stift. Damit wird die
// aktuelle Seite zum Editor: Karten ziehen, Größe ändern, über einer anderen Karte halten tauscht beide,
// ausblenden und über "+" wieder hinzufügen. Gespeichert wird erst mit "Fertig" (settings.yaml, display.layout).
// Es wird das Profil des Geräts bearbeitet, auf dem man gerade ist (Tablet oder Smartphone).
// Auf dem Tablet ordnet „Inhalt“ die Elemente einer Karte direkt auf der Karte an (display.inner),
// „Energiefluss“ ordnet Kästen und Leitungen direkt auf der Energiefluss-Karte an (display.flow, display.flow_start).
import { esc, render } from './util.js';
import { LAYOUT_PAGES, SUB, defaultFor, phoneFromTablet, isPhone, layoutFor, roomPages, setCardChrome, setCustomLayout, setEditDraft, cameraCards } from './layout.js';
import { INNER_COLS, INNER_ROWS, innerInfo, innerKeyFor, innerLayout, setCustomInner, setInnerEdit, setPartChrome } from './inner.js';
import { FLOW_DEFAULT, setCustomFlow, setFlowChrome, setFlowEdit } from './flow.js';
import { beginDrag, flowHidden, flowLineTools, flowOverlayHtml, layoutAction, roomsOf } from './layouteditor.js';
import { cardLabel, customCards, customPages, isCustom } from './eigene.js';
import { openCardEditor } from './karteneditor.js';

const PRESS_MS = 600;      // so lange drücken, bis der Stift erscheint
const PRESS_BTN_MS = 800;  // auf Knöpfen länger, sonst verschluckt ein fester, langsamer Tipp die Bedienung
const PEN_MS = 10000;      // so lange bleibt der Stift sichtbar
const SLOP = 16;           // so weit darf der Finger beim langen Drücken wandern
const UNDO_MAX = 50;
const CONFIRM_MS = 3000;   // "Verwerfen?" muss innerhalb dieser Zeit bestätigt werden

/** Zustand des Bearbeitens. le-kompatibel (drag, swapId), damit beginDrag aus dem Layout-Editor passt. */
export const EM = { on: false, page: '', profile: 'tablet', draft: null, saved: '', undo: [], redo: [], drag: null, swapId: null, tray: false, msg: null, busy: false, confirm: 0, pen: null,
  inner: null,      // Schlüssel der Karte, deren Inhalt gerade angeordnet wird (z. B. "uebersicht.preis")
  idrafts: {},      // Entwürfe der Kartenelemente je Schlüssel
  isaved: {},       // Stand der Kartenelemente beim Öffnen, um Änderungen zu erkennen
  flow: null,       // Energiefluss, der gerade angeordnet wird: {key, draft, saved, def} (draft legt flow.js an)
  flows: {},        // alle in dieser Sitzung geöffneten Energieflüsse je Schlüssel
};

let ui = null, draw = () => {}, host = null, view = null;
const clone = (v) => JSON.parse(JSON.stringify(v));
// Ein Schritt fürs Rückgängigmachen umfasst Karten und Kartenelemente
const snap = () => JSON.stringify({ d: EM.draft, i: EM.idrafts, f: Object.fromEntries(Object.entries(EM.flows).map(([k, f]) => [k, f.draft])) });
function restore(s) {
  const v = JSON.parse(s);
  EM.draft.splice(0, EM.draft.length, ...v.d);
  // Entwürfe an Ort und Stelle ersetzen, damit innerGrid weiter auf dieselbe Liste schaut
  Object.keys(EM.idrafts).forEach((k) => { if (!v.i[k]) delete EM.idrafts[k]; });
  Object.entries(v.i).forEach(([k, list]) => { if (EM.idrafts[k]) EM.idrafts[k].splice(0, EM.idrafts[k].length, ...list); else EM.idrafts[k] = list; });
  if (EM.inner) setInnerEdit({ key: EM.inner, draft: EM.idrafts[EM.inner] || [] });
  Object.entries(v.f || {}).forEach(([k, list]) => { const f = EM.flows[k]; if (f?.draft && list) f.draft.splice(0, f.draft.length, ...list); });
}
const cardsChanged = () => JSON.stringify(EM.draft) !== EM.saved;
const innerChanged = () => Object.keys(EM.idrafts).filter((k) => JSON.stringify(EM.idrafts[k]) !== EM.isaved[k]);
const flowChanged = () => Object.keys(EM.flows).filter((k) => EM.flows[k].draft && JSON.stringify(EM.flows[k].draft) !== EM.flows[k].saved);
const dirty = () => cardsChanged() || innerChanged().length > 0 || flowChanged().length > 0;

/** Namen der Karten einer Seite, wie im Layout-Editor. */
function pageInfo(page) {
  const rooms = ui ? roomsOf(ui) : [];
  if (page === 'kameras') {
    // Gespeicherte Karten von Kameras, die gerade nicht erreichbar sind, behalten einen lesbaren Namen
    const gone = (EM.draft || []).filter((c) => /^k-/.test(c.id)).map((c) => [c.id, 'Nicht erreichbar']);
    return [page, 'Kameras', { ...Object.fromEntries(gone), ...cameraCards() }];
  }
  const own = /^seite-/.test(page) ? customPages().find((p) => `seite-${p.slug}` === page) : null;
  const base = LAYOUT_PAGES.find((p) => p[0] === page) || roomPages(rooms).find((p) => p[0] === page) || [page, own ? own.name : page, {}];
  return base;
}
/** Feste Karten der Seite. Eigene Karten kommen getrennt (customEntries), weil sie auf jeder Seite einsetzbar sind. */
const customEntries = () => Object.keys(customCards()).map((id) => [id, cardLabel(id)]);
const labelOf = (id) => (isCustom(id) ? cardLabel(id) : pageInfo(EM.page)[2][id] || id);

// --- Bedienelemente über jeder Karte (in gridHtml eingesetzt, damit das Neuzeichnen sie nicht entfernt) ---
function cardChrome(c, half) {
  const drag = EM.drag?.id === c.id, swap = EM.swapId === c.id;
  return `<div class="em-card${drag ? ' drag' : ''}${swap ? ' swap' : ''}" data-emc="${esc(c.id)}" style="inset:${half}px" tabindex="0" role="group" aria-label="${esc(labelOf(c.id))}: ziehen zum Verschieben, Pfeiltasten verschieben, mit Umschalt die Größe ändern">
<span class="em-name">${EM.profile === 'phone' ? svg('M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01', 14) : ''}${swap ? '⇄ Tauschen' : esc(labelOf(c.id))}</span>
<button type="button" class="em-x" data-em="hide" data-v="${esc(c.id)}" aria-label="${esc(labelOf(c.id))} ausblenden">${svg('M6 6l12 12M18 6L6 18', 14)}</button>
${cardTools(c)}<span class="em-rz em-rz-r" data-emrz="r"></span><span class="em-rz em-rz-b" data-emrz="b"></span><span class="em-rz em-rz-c" data-emrz="c" aria-hidden="true"></span>
</div>`;
}

/** Knöpfe unten auf der Karte: Inhalt anordnen und (beim Energiefluss) Kästen und Leitungen. Nur Tablet, auf dem Smartphone stehen die Elemente untereinander. */
function cardTools(c) {
  if (isCustom(c.id)) return `<span class="em-tools-c"><button type="button" class="nav3d em-cb" data-em="cedit" data-v="${esc(c.id)}">${svg(I.pen, 15)}Bearbeiten</button></span>`;
  if (EM.profile !== 'tablet') return '';
  const key = innerKeyFor(EM.page, c.id);
  const flow = c.id === 'fluss' && (EM.page === 'start' || EM.page === 'uebersicht');
  if (!key && !flow) return '';
  return `<span class="em-tools-c">${key ? `<button type="button" class="nav3d em-cb" data-em="inner" data-v="${esc(key)}">${svg('M4 4h7v7H4zM13 4h7v4h-7zM13 12h7v8h-7zM4 15h7v5H4z', 15)}Inhalt</button>` : ''}${flow ? `<button type="button" class="nav3d em-cb" data-em="flow">${svg('M13 2L4 14h7l-1 8 9-12h-7z', 15)}Energiefluss</button>` : ''}</span>`;
}

/** Bedienelemente über jedem Element einer Karte, während ihr Inhalt angeordnet wird. */
function partChrome(p, key) {
  const name = innerInfo(key)?.parts?.[p.id] || p.id;
  const drag = EM.drag?.id === p.id, swap = EM.swapId === p.id;
  return `<div class="em-part${drag ? ' drag' : ''}${swap ? ' swap' : ''}" data-emp="${esc(p.id)}" tabindex="0" role="group" aria-label="${esc(name)}: ziehen zum Verschieben">
<span class="em-pname">${swap ? '⇄ Tauschen' : esc(name)}</span>
<button type="button" class="em-x em-px" data-em="phide" data-v="${esc(p.id)}" aria-label="${esc(name)} ausblenden">${svg('M6 6l12 12M18 6L6 18', 12)}</button>
<span class="em-rz em-rz-r" data-emrz="r"></span><span class="em-rz em-rz-b" data-emrz="b"></span><span class="em-rz em-rz-c em-prz" data-emrz="c" aria-hidden="true"></span>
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
  const inner = EM.inner ? innerInfo(EM.inner) : EM.flow ? { label: 'Energiefluss' } : null;
  const hidden = EM.flow ? flowHidden(ui) : inner ? hiddenParts() : hiddenCards();
  const msg = EM.msg ? `<span class="em-msg${EM.msg.ok ? ' ok' : ''}" role="status">${esc(EM.msg.text)}</span>` : '';
  const sure = EM.confirm && Date.now() < EM.confirm;
  const changed = dirty();
  const btn = (op, icon, label, extra = '', on = false) => `<button type="button" class="nav3d em-b${on ? ' on' : ''}" data-em="${op}" aria-label="${label}" title="${label}"${extra}>${svg(icon)}${phone ? '' : `<span>${label}</span>`}</button>`;
  const bar = `<div class="em-bar" role="toolbar" aria-label="Ansicht bearbeiten">
${inner ? `<button type="button" class="nav3d em-b" data-em="iback" aria-label="Zurück zu den Karten">${svg('M15 18l-6-6 6-6')}<span>Karten</span></button><span class="em-title"><b>Inhalt: ${esc(inner.label)}</b></span>`
    : `<span class="em-title">${svg(I.pen, 18)}<b>${esc(pageInfo(EM.page)[1])}</b>${phone ? '' : `<span class="k">${EM.profile === 'phone' ? 'Smartphone' : 'Tablet'}</span>`}</span>`}
${msg}
<span class="em-tools">
<button type="button" class="nav3d em-b em-i" data-em="undo" aria-label="Rückgängig" title="Rückgängig"${EM.undo.length ? '' : ' disabled'}>${svg(I.undo)}</button>
<button type="button" class="nav3d em-b em-i" data-em="redo" aria-label="Wiederholen" title="Wiederholen"${EM.redo.length ? '' : ' disabled'}>${svg(I.redo)}</button>
${btn('tray', I.plus, `${inner ? 'Element' : 'Karte'}${hidden.length ? ` (${hidden.length})` : ''}`, ` aria-expanded="${EM.tray}"`, EM.tray)}
${EM.profile === 'phone' && !inner ? btn('fromtablet', 'M5 4h14v12H5zM9 20h6M12 16v4', 'Vom Tablet') : ''}
${btn('reset', I.reset, 'Standard')}
<button type="button" class="nav3d em-b${sure ? ' warn' : ''}" data-em="cancel">${sure ? 'Verwerfen?' : 'Abbrechen'}</button>
<button type="button" class="nav3d em-b em-done" data-em="done"${EM.busy ? ' disabled' : ''}>${svg(I.check)}<span>${changed ? 'Fertig' : 'Schließen'}</span></button>
</span></div>`;
  const what = inner ? 'Element' : 'Karte';
  const tray = EM.tray ? `<div class="em-tray" role="dialog" aria-label="${what} hinzufügen">
<div class="em-tray-h"><b>${inner ? `${what} hinzufügen` : 'Karten dieser Seite'}</b><span class="k">${inner ? (hidden.length ? 'Antippen setzt es auf den ersten freien Platz' : 'Alle Elemente dieser Karte sind schon sichtbar') : 'Haken = sichtbar. Antippen blendet ein oder aus, neue Karten kommen auf den ersten freien Platz.'}</span></div>
${inner ? (hidden.length ? `<div class="em-tray-list">${hidden.map(([id, name]) => `<button type="button" class="nav3d em-add" ${EM.flow ? 'data-act="le:fnadd"' : 'data-em="padd"'} data-v="${esc(id)}">${svg(I.plus, 16)}${esc(name)}</button>`).join('')}</div>` : '')
    // Karten: alle zeigen, sichtbare mit Haken (antippen blendet aus), ausgeblendete mit Plus; darunter die eigenen Karten
    : `${(() => {
      const item = ([id, name]) => { const on = EM.draft.some((c) => c.id === id); return `<button type="button" class="nav3d em-add${on ? ' on' : ''}" data-em="${on ? 'hide' : 'add'}" data-v="${esc(id)}" aria-pressed="${on}">${svg(on ? I.check : I.plus, 16)}${esc(name)}</button>`; };
      const fixed = Object.entries(pageInfo(EM.page)[2]);
      const own = customEntries();
      return `${fixed.length ? `<div class="em-tray-list">${fixed.map(item).join('')}</div>` : ''}
<div class="em-tray-h" style="margin-top:4px"><b>Eigene Karten</b><span class="k">Auf jeder Seite einsetzbar</span></div>
<div class="em-tray-list"><button type="button" class="nav3d em-add em-new" data-em="cnew">${svg(I.plus, 16)}Neue Karte anlegen</button>${own.map(item).join('')}</div>`;
    })()}`}
</div>` : '';
  const lines = EM.flow ? `<div class="em-sub" role="toolbar" aria-label="Leitung">${flowLineTools(ui)}</div>` : '';
  return bar + lines + tray;
}

function hiddenParts() {
  const used = new Set((EM.idrafts[EM.inner] || []).map((c) => c.id));
  return Object.entries(innerInfo(EM.inner)?.parts || {}).filter(([id]) => !used.has(id));
}

/** Freier Platz für ein Element in der Karte (48 x 48), zuerst in Standardgröße. */
function freePart(id) {
  const list = EM.idrafts[EM.inner];
  const def = innerInfo(EM.inner)?.def?.find((c) => c.id === id) || { w: 12, h: 12 };
  const ok = (c) => c.x + c.w - 1 <= INNER_COLS && c.y + c.h - 1 <= INNER_ROWS && !list.some((o) => overlap(c, o));
  for (let w = def.w, h = def.h; w >= 2 && h >= 2;) {
    for (let y = 1; y + h - 1 <= INNER_ROWS; y += 1) for (let x = 1; x + w - 1 <= INNER_COLS; x += 1) if (ok({ x, y, w, h })) return { id, x, y, w, h };
    if (w >= h) w -= 2; else h -= 2;
  }
  return null;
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
function gridGeom(grid, fixedRows = false) {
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
  const ch = EM.profile === 'phone' && !fixedRows ? Number(grid.dataset.epy) : H / rows;
  return { cols, rows, cw: W / cols, ch, canvas };
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function fits(c, cols, rows, ignore) {
  if (c.x < 1 || c.y < 1 || c.x + c.w - 1 > cols || (rows && c.y + c.h - 1 > rows)) return false;
  return !EM.draft.some((o) => o.id !== ignore && overlap(c, o));
}

/** Startgröße neuer eigener Karten je Typ (grobe Zellen, Tablet). Zu groß ist kein Problem: freeSpot verkleinert schrittweise. */
const CUSTOM_SIZE = { liste: [4, 4], kacheln: [6, 3], wert: [3, 2], anzeige: [3, 3], verlauf: [6, 3], tasten: [6, 2], kamera: [5, 4], text: [4, 2], thermostat: [3, 4], licht: [4, 3], rollo: [5, 3], medien: [5, 3], wetter: [5, 3] };
function customSize(id) {
  const [w, h] = CUSTOM_SIZE[customCards()[id]?.type] || [4, 3];
  return { w: w * SUB, h: h * SUB };
}

/** Erster freier Platz für eine Karte, zuerst in Standardgröße, dann schrittweise kleiner. */
// Karten, die nicht zum Standard der Seite gehören und breiter als üblich sein müssen, damit ihre Zeilen hineinpassen
const ADD_SIZE = { 'ruhe:fenster': { w: 6 * SUB, h: 2 * SUB } };
function freeSpot(id) {
  const grid = gridEl();
  const cols = grid ? Number(grid.dataset.ecols) : 48;
  const phone = EM.profile === 'phone';
  const rows = phone ? 0 : (grid ? Number(grid.dataset.erows) : 32);
  const def = (defaultFor(EM.profile, EM.page) || []).find((c) => c.id === id) || (isCustom(id) ? customSize(id) : ADD_SIZE[`${EM.page}:${id}`] || { w: 3 * SUB, h: 3 * SUB });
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
  Object.assign(EM, { on: true, page, profile, draft, saved: JSON.stringify(draft), undo: [], redo: [], drag: null, swapId: null, tray: false, msg: null, busy: false, confirm: 0, pen: null, inner: null, idrafts: {}, isaved: {}, flow: null, flows: {} });
  setEditDraft(EM);
  document.documentElement.classList.add('em-on');
  draw();
}

function openInner(key) {
  if (!innerInfo(key)) return;
  if (!EM.idrafts[key]) {
    EM.idrafts[key] = clone(innerLayout(key));
    EM.isaved[key] = JSON.stringify(EM.idrafts[key]);
  }
  EM.inner = key; EM.tray = false; EM.msg = null;
  setInnerEdit({ key, draft: EM.idrafts[key] });
  document.documentElement.classList.add('em-inner');
  draw();
}

function closeInner() {
  EM.inner = null; EM.tray = false;
  setInnerEdit(null);
  closeFlow(false);
  document.documentElement.classList.remove('em-inner');
  draw();
}

/** Energiefluss der Startseite oder der Energie-Seite direkt auf der Karte anordnen. */
function openFlow() {
  const key = EM.page === 'start' ? 'start' : 'uebersicht';
  EM.flow = EM.flows[key] ||= { key, draft: null, saved: '', def: 'tall' };
  EM.tray = false; EM.msg = null;
  ui.le = { page: EM.page, msg: null, drag: null, sel: null, vsel: null, fdraft: null };
  setFlowEdit(EM.flow);
  document.documentElement.classList.add('em-inner');
  draw();
}
function closeFlow(redraw = true) {
  if (!EM.flow) return;
  EM.flow = null;
  setFlowEdit(null);
  if (ui.le) { ui.le.sel = null; ui.le.vsel = null; }
  if (redraw) draw();
}

/** Bedienelemente über dem Energiefluss; flow.js ruft das mit der Fläche der Karte auf. */
function flowChrome(W, H) {
  if (!EM.flow?.draft) return '';
  ui.le.fdraft = EM.flow.draft;   // dieselbe Liste: Änderungen des Editors landen direkt im Entwurf
  return flowOverlayHtml(ui, W, H);
}

/** Bearbeiten einer Seite direkt starten (z. B. Knopf „Anordnen“ auf der Vorschau des Ruhemodus). */
export function startEdit(page) { enter(page); }
/** Bearbeiten starten und gleich eine neue eigene Karte anlegen (leere eigene Ansicht). */
export function startEditNewCard(page) { enter(page); action('cnew'); }

export function exitEdit() {
  if (!EM.on) return;
  EM.on = false; EM.draft = null; EM.tray = false; EM.drag = null; EM.swapId = null; EM.inner = null; EM.idrafts = {}; EM.isaved = {}; EM.flow = null; EM.flows = {};
  setEditDraft(null);
  setInnerEdit(null);
  setFlowEdit(null);
  if (ui) ui.le = null;
  document.documentElement.classList.remove('em-on', 'em-inner');
  draw();
}

async function save() {
  if (!EM.draft.length) { EM.msg = { ok: false, text: 'Mindestens eine Karte muss sichtbar bleiben' }; draw(); return; }
  if (!dirty()) { exitEdit(); return; }
  if (innerChanged().some((k) => !EM.idrafts[k].length)) { EM.msg = { ok: false, text: 'Jede Karte braucht mindestens ein sichtbares Element' }; draw(); return; }
  // Entspricht ein Entwurf dem Standard, wird die eigene Anordnung gelöscht: so wirken spätere Verbesserungen am Standard weiter
  const plain = (l) => JSON.stringify((l || []).map(({ id, x, y, w, h }) => ({ id, x, y, w, h })));
  const display = {};
  if (cardsChanged()) {
    const same = plain(EM.draft) === plain(defaultFor(EM.profile, EM.page));
    display.layout = { [EM.profile]: { [EM.page]: same ? [] : EM.draft } };
  }
  const inner = innerChanged();
  if (inner.length) display.inner = Object.fromEntries(inner.map((k) => [k, plain(EM.idrafts[k]) === plain(innerInfo(k)?.def) ? [] : EM.idrafts[k]]));
  const flows = flowChanged();
  flows.forEach((k) => {
    const f = EM.flows[k];
    const list = plain(f.draft) === plain(FLOW_DEFAULT[f.def]) && k === 'uebersicht' ? [] : f.draft;
    if (k === 'start') display.flow_start = list; else { display.flow = list; display.flow_grid = 48; }
  });
  EM.busy = true; draw();
  try {
    const body = { display };
    const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
    if (display.layout) setCustomLayout(j.display?.layout);
    if (display.inner) setCustomInner(j.display?.inner);
    if (display.flow) setCustomFlow(j.display?.flow, j.display?.flow_grid);
    if (display.flow_start) setCustomFlow(j.display?.flow_start, 48, 'start');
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
  if (op === 'undo' && EM.undo.length) { EM.redo.push(snap()); restore(EM.undo.pop()); EM.msg = null; draw(); return; }
  if (op === 'redo' && EM.redo.length) { EM.undo.push(snap()); restore(EM.redo.pop()); EM.msg = null; draw(); return; }
  if (op === 'inner') { openInner(v); return; }
  if (op === 'cnew') {
    // Neue eigene Karte: anlegen, dann auf den ersten freien Platz dieser Seite
    openCardEditor(ui, draw, { onSaved: (id) => {
      const spot = freeSpot(id);
      if (spot) change(() => { EM.draft.push(spot); });
      else EM.msg = { ok: false, text: 'Karte angelegt, aber kein freier Platz: erst eine Karte verkleinern' };
      EM.tray = false; draw();
    } });
    return;
  }
  if (op === 'cedit') {
    openCardEditor(ui, draw, { id: v, onSaved: (id, fresh) => {
      if (!fresh) return;   // Duplikat: auf den nächsten freien Platz dieser Seite
      const spot = freeSpot(id);
      if (spot) change(() => { EM.draft.push(spot); });
      else EM.msg = { ok: false, text: 'Kopie angelegt, aber kein freier Platz: im Fach „+ Karte“ einblenden' };
      draw();
    }, onDeleted: (id) => {
      const i = EM.draft.findIndex((c) => c.id === id);
      if (i >= 0) { EM.draft.splice(i, 1); EM.saved = JSON.stringify(JSON.parse(EM.saved).filter((c) => c.id !== id)); }
      draw();
    } });
    return;
  }
  if (op === 'fromtablet') { change(() => { EM.draft.splice(0, EM.draft.length, ...fromTablet(EM.page)); }); EM.msg = { ok: true, text: 'Anordnung vom Tablet übernommen, mit Fertig speichern' }; draw(); return; }
  if (op === 'iback') { closeInner(); return; }
  if (op === 'flow') { openFlow(); return; }
  if (op === 'phide') { change(() => { const l = EM.idrafts[EM.inner]; const i = l.findIndex((c) => c.id === v); if (i >= 0) l.splice(i, 1); }); return; }
  if (op === 'padd') {
    const spot = freePart(v);
    if (!spot) { EM.msg = { ok: false, text: 'Kein freier Platz: erst ein Element verkleinern oder ausblenden' }; draw(); return; }
    change(() => { EM.idrafts[EM.inner].push(spot); });
    if (!hiddenParts().length) { EM.tray = false; draw(); }
    return;
  }
  if (op === 'tray') { EM.tray = !EM.tray; draw(); return; }
  if (op === 'hide') { change(() => { const i = EM.draft.findIndex((c) => c.id === v); if (i >= 0) EM.draft.splice(i, 1); }); return; }
  if (op === 'add') {
    const spot = freeSpot(v);
    if (!spot) { EM.msg = { ok: false, text: 'Kein freier Platz: erst eine Karte verkleinern oder ausblenden' }; draw(); return; }
    change(() => { EM.draft.push(spot); });
    return;
  }
  if (op === 'reset') {
    if (EM.flow) { if (EM.flow.draft) change(() => { EM.flow.draft.splice(0, EM.flow.draft.length, ...clone(FLOW_DEFAULT[EM.flow.def])); ui.le.sel = null; }); }
    else if (EM.inner) change(() => { EM.idrafts[EM.inner].splice(0, EM.idrafts[EM.inner].length, ...clone(innerInfo(EM.inner)?.def || [])); });
    else change(() => { EM.draft.splice(0, EM.draft.length, ...clone(defaultFor(EM.profile, EM.page) || [])); });
    EM.msg = { ok: true, text: 'Standard geladen, mit Fertig übernehmen' }; draw(); return;
  }
  if (op === 'cancel') {
    if (!dirty() || (EM.confirm && Date.now() < EM.confirm)) { exitEdit(); return; }
    EM.confirm = Date.now() + CONFIRM_MS; draw();
    setTimeout(() => { EM.confirm = 0; draw(); }, CONFIRM_MS + 50);
    return;
  }
  if (op === 'done') save();
}

/** Tablet-Anordnung der Seite als Ausgangspunkt fürs Handy (Umrechnung in layout.js). */
function fromTablet(page) {
  setEditDraft(null);
  const tab = (layoutFor('tablet', page) || []).map((c) => ({ ...c }));
  setEditDraft(EM);
  return phoneFromTablet(tab);
}

/** Aktion des Energiefluss-Editors, mit Rückgängig. */
async function flowAct(el) {
  const before = snap();
  await layoutAction(ui, el.dataset.act.slice(3), el.dataset, draw);
  remember(before);
  EM.msg = ui.le?.msg || null;
  if (el.dataset.act === 'le:fnadd' && !flowHidden(ui).length) EM.tray = false;
  draw();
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
  setPartChrome(partChrome);
  setFlowChrome(flowChrome);

  // Langes Drücken: Stift anbieten, wenn die Seite ein Raster hat
  let press = null, swallow = false;
  const cancelPress = () => { if (press) { clearTimeout(press.t); press = null; } };
  // Android schickt nach langem Drücken keinen Klick. Die nächste Berührung, egal wo (auch auf „Bearbeiten“), zählt deshalb wieder.
  window.addEventListener('pointerdown', () => { swallow = false; }, true);
  $view.addEventListener('pointerdown', (e) => {
    cancelPress();   // zweiter Finger: kein langes Drücken
    if (EM.on || e.button > 0 || !e.isPrimary) return;
    if (e.target.closest('input,select,textarea,[role="slider"],[contenteditable]')) return;
    const onButton = e.target.closest('button,a,[data-act],[role="button"]');
    const x = e.clientX, y = e.clientY;
    press = { x, y, at: Date.now(), el: onButton ? e.target : null, t: setTimeout(() => {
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
    }, onButton ? PRESS_BTN_MS : PRESS_MS) };
  });
  $view.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) cancelPress(); });
  // Wird gescrollt, meldet der Browser pointercancel. Auf „scroll“ selbst nicht hören: das kommt auch beim Neuzeichnen.
  window.addEventListener('pointerup', (e) => {
    // Ab etwa einer halben Sekunde macht Android aus einem Tipp keinen Klick mehr: dann selbst auslösen
    if (press?.el && e.pointerType === 'touch' && Date.now() - press.at > 350) {
      const el = press.el;
      let came = false;
      const seen = () => { came = true; };
      window.addEventListener('click', seen, { capture: true, once: true });
      setTimeout(() => { window.removeEventListener('click', seen, true); if (!came && el.isConnected) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }, 80);
    }
    cancelPress();
  }, true);
  window.addEventListener('pointercancel', cancelPress, true);
  // Android fängt bei langem Drücken auf Links und Bildern an zu ziehen und bricht die Berührung ab
  $view.addEventListener('dragstart', (e) => { if (press || EM.pen || EM.on) e.preventDefault(); });
  window.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
  $view.addEventListener('contextmenu', (e) => { if (press || EM.pen || EM.on) e.preventDefault(); });

  // Beim Bearbeiten: Klicks gehören dem Editor, nicht den Karten
  $view.addEventListener('click', (e) => {
    if (!EM.on) return;
    e.preventDefault(); e.stopPropagation();
    const le = e.target.closest('[data-act^="le:"]');
    if (le && EM.flow) { flowAct(le); return; }
    const b = e.target.closest('[data-em]');
    if (b) action(b.dataset.em, b.dataset.v);
  }, true);
  host.addEventListener('click', (e) => {
    const le = e.target.closest('[data-act^="le:"]');   // Leitungswerkzeuge und Fach des Energieflusses
    if (le && EM.flow) { flowAct(le); return; }
    const b = e.target.closest('[data-em]');
    if (b && !b.disabled) action(b.dataset.em, b.dataset.v);
  });

  // Ziehen und Größe ändern; über einer anderen Karte kurz halten tauscht beide
  $view.addEventListener('pointerdown', (e) => {
    if (!EM.on) return;
    if (EM.flow && e.target.closest('[data-lfcanvas]')) {
      const before = snap();
      const end = () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); setTimeout(() => { remember(before); draw(); }, 0); };
      window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
      return;   // Ziehen übernimmt layoutPointer (in app.js an die Ansicht gehängt)
    }
    e.stopPropagation();
    const part = e.target.closest('[data-emp]');
    if (part && EM.inner && !e.target.closest('[data-em]')) {
      const ig = part.closest('[data-igrid]');
      if (!ig) return;
      const g = gridGeom(ig, true);
      const before = snap();
      const rz = e.target.closest('[data-emrz]')?.dataset.emrz;
      beginDrag(e, { le: EM, draw, list: EM.idrafts[EM.inner], id: part.dataset.emp, canvas: g.canvas, cols: g.cols, rows: g.rows, cw: g.cw, ch: g.ch, rz, dirty: () => { EM.msg = null; } });
      const end = () => { window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); setTimeout(() => { remember(before); draw(); }, 0); };
      window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
      return;
    }
    if (EM.inner) return;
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
    if (e.key === 'Escape') {
      if (EM.tray) { EM.tray = false; draw(); } else if (EM.inner || EM.flow) closeInner(); else action('cancel');
      return;
    }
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
