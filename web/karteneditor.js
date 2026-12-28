// Fenster zum Anlegen und Bearbeiten eigener Karten: Kartentyp wählen, Titel, Entitäten suchen und auswählen, Optionen.
// Gespeichert wird sofort (display.cards); ins Layout kommt die Karte über den Bearbeitungsmodus.
// Dazu die Verwaltung eigener Ansichten (Reiter „Layout“ in den Einstellungen).
import { esc } from './util.js';
import { savedLayouts, setCustomLayout } from './layout.js';
import { CARD_TYPES, COND_OPS, PAGE_ICONS, cardType, customCards, customPages, newCardId, setCustom } from './eigene.js';
import { ico } from './start.js';

let ui = null, draw = () => {}, box = null, st = null;
let all = null, allAt = 0;   // alle Entitäten für die Auswahl, eine Minute zwischengespeichert

const DOMAINS = [
  ['', 'Alle'], ['light', 'Licht'], ['switch', 'Schalter'], ['sensor', 'Sensor'], ['binary_sensor', 'Binärsensor'],
  ['climate', 'Klima'], ['cover', 'Rollo'], ['media_player', 'Medien'], ['scene', 'Szene'], ['script', 'Skript'],
  ['automation', 'Automation'], ['camera', 'Kamera'], ['lock', 'Schloss'], ['button', 'Taste'], ['input_boolean', 'Helfer'],
  ['number', 'Zahl'], ['select', 'Auswahl'], ['fan', 'Lüfter'], ['person', 'Person'], ['vacuum', 'Sauger'],
];
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const X = 'M6 6l12 12M18 6L6 18';

async function put(display) {
  const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
  setCustom(j.display || {});
  if (display.layout) setCustomLayout(j.display?.layout);
  return j;
}

async function loadAll() {
  if (all && Date.now() - allAt < 60e3) return;
  try {
    const r = await fetch(ui.api('api/entities'));
    const j = await r.json();
    if (r.ok) { all = j.entities || []; allAt = Date.now(); }
    else st.err = j.detail || 'Entitäten nicht lesbar';
  } catch (e) { st.err = String(e.message || e); }
  paint();
}

/** Optionen zum Speichern: leere Namen raus, Bedingungen vollständig (sonst null). */
function cleanOpts(c) {
  const names = Object.fromEntries(Object.entries(c.opts.names || {}).filter(([k, n]) => n && c.entities.includes(k)));
  const opts = { ...c.opts, names };
  if (!Object.keys(names).length) delete opts.names;
  if (opts.cond) {
    if (opts.cond.some((q) => !q.e || q.v === '' || !/^[a-z_]+\.[a-z0-9_]+$/.test(q.e))) return null;
    if (!opts.cond.length) delete opts.cond;
  }
  return opts;
}

// --- Fenster ----------------------------------------------------------------------------------
/** opts: {id} zum Bearbeiten, ohne id neu; onSaved(id, neu), onDeleted(id). */
export function openCardEditor(appUi, appDraw, opts = {}) {
  ui = appUi; draw = appDraw;
  closeCardEditor();
  const c = opts.id ? customCards()[opts.id] : null;
  st = {
    id: opts.id || null, onSaved: opts.onSaved, onDeleted: opts.onDeleted,
    step: c ? 'edit' : 'type',
    card: c ? JSON.parse(JSON.stringify({ opts: {}, entities: [], ...c })) : { type: '', title: '', entities: [], opts: {} },
    q: '', dom: '', busy: false, err: '', sure: false,
  };
  box = document.createElement('div');
  box.className = 'cv-back ce-back';
  box.innerHTML = '<div class="cv-pop card ce-pop" role="dialog" aria-modal="true" aria-label="Eigene Karte"></div>';
  document.getElementById('stage').appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('input', onInput);
  box.addEventListener('change', onInput);
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCardEditor(); });
  paint();
  loadAll();
}

export function closeCardEditor() { box?.remove(); box = null; }
export const cardEditorOpen = () => !!box;

function typeStep() {
  return `<div class="ce-types">${CARD_TYPES.map(([id, name, hint, icon]) => `<button type="button" class="nav3d ce-type" data-ce="type" data-v="${id}"><span class="ce-ti">${svg(icon, 26)}</span><b>${esc(name)}</b><span class="k">${esc(hint)}</span></button>`).join('')}</div>`;
}

function optionsHtml(c) {
  const o = c.opts || {};
  const num = (k, label, ph) => `<label class="ce-f"><span class="k">${label}</span><input type="number" step="any" data-co="${k}" value="${o[k] ?? ''}" placeholder="${ph}" class="dv-sel" style="width:110px"></label>`;
  if (c.type === 'anzeige') return `<div class="ce-opts">${num('min', 'Minimum', '0')}${num('max', 'Maximum', '100')}</div>`;
  if (c.type === 'verlauf') return `<div class="ce-opts"><label class="ce-f"><span class="k">Zeitraum</span><select data-co="range" class="dv-sel">${[['24h', '24 Stunden'], ['7d', '7 Tage'], ['30d', '30 Tage']].map(([v, t]) => `<option value="${v}"${(o.range || '24h') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>`;
  if (c.type === 'kacheln' || c.type === 'tasten') return `<div class="ce-opts"><label class="ce-f"><span class="k">Spalten</span><select data-co="cols" class="dv-sel"><option value="">automatisch</option>${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${o.cols === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>`;
  if (c.type === 'wetter') return `<div class="ce-opts"><label class="ce-f"><span class="k">Vorhersage</span><select data-co="fc" class="dv-sel">${[['daily', 'nächste Tage'], ['hourly', 'nächste Stunden']].map(([v, t]) => `<option value="${v}"${(o.fc || 'daily') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>`;
  if (c.type === 'text') return `<label class="ce-f" style="flex:1;display:flex;flex-direction:column"><span class="k">Text (Zeilen mit # werden Überschrift, **fett**)</span><textarea data-co="text" rows="8" maxlength="2000" class="ce-ta">${esc(o.text || '')}</textarea></label>`;
  return '';
}

function selectedHtml(c, max) {
  if (!c.entities.length) return `<span class="k">${max ? 'Noch nichts gewählt. Unten suchen und antippen.' : ''}</span>`;
  const byId = Object.fromEntries((all || []).map((e) => [e.id, e]));
  return c.entities.map((eid, i) => `<div class="ce-sel"><span class="ce-sn"><b>${esc(byId[eid]?.name || eid)}</b><span class="k">${esc(eid)}</span></span>
<input class="dv-sel ce-alias" data-cn="${esc(eid)}" value="${esc(c.opts?.names?.[eid] || '')}" placeholder="eigener Name" maxlength="40" aria-label="Eigener Name für ${esc(eid)}">
<button type="button" class="nav3d ce-mini" data-ce="up" data-v="${i}" aria-label="Nach oben"${i ? '' : ' disabled'}>${svg('M6 15l6-6 6 6', 16)}</button>
<button type="button" class="nav3d ce-mini" data-ce="down" data-v="${i}" aria-label="Nach unten"${i < c.entities.length - 1 ? '' : ' disabled'}>${svg('M6 9l6 6 6-6', 16)}</button>
<button type="button" class="nav3d ce-mini" data-ce="rm" data-v="${esc(eid)}" aria-label="Entfernen">${svg(X, 16)}</button></div>`).join('');
}

function pickerHtml(c, max, kinds) {
  if (!max) return '';
  if (!all) return `<div class="sn-msg">${st.err ? esc(st.err) : 'Entitäten werden geladen …'}</div>`;
  const q = st.q.trim().toLowerCase();
  const chosen = new Set(c.entities);
  const list = all.filter((e) => (!kinds.length || kinds.includes(e.domain)) && (!st.dom || e.domain === st.dom)
    && (!q || e.name.toLowerCase().includes(q) || e.id.includes(q) || e.area.toLowerCase().includes(q)));
  const shown = list.slice(0, 150);
  const full = c.entities.length >= max;
  const rows = shown.map((e) => {
    const on = chosen.has(e.id);
    return `<button type="button" class="ce-pick${on ? ' on' : ''}" data-ce="pick" data-v="${esc(e.id)}" aria-pressed="${on}"${!on && full && max > 1 ? ' disabled' : ''}><span class="ce-ck">${on ? svg('M5 12l5 5 9-11', 14) : ''}</span><span class="ce-pn"><b>${esc(e.name)}</b><span class="k">${esc(e.id)}${e.area ? ` · ${esc(e.area)}` : ''}</span></span><span class="ce-ps">${esc(e.state)}${e.unit ? ` ${esc(e.unit)}` : ''}</span></button>`;
  }).join('');
  const doms = DOMAINS.filter(([d]) => !kinds.length || !d || kinds.includes(d));
  return `<div class="ce-search"><input type="search" data-ce-q value="${esc(st.q)}" placeholder="Suchen nach Name, Bereich oder ID" class="dv-sel" style="flex:1" aria-label="Entitäten suchen">
<select data-ce-dom class="dv-sel" aria-label="Art">${doms.map(([d, n]) => `<option value="${d}"${st.dom === d ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
<div class="ce-list" role="listbox" aria-multiselectable="${max > 1}">${rows || '<span class="k">Nichts gefunden</span>'}</div>
<span class="k">${list.length > shown.length ? `${shown.length} von ${list.length} gezeigt, Suche eingrenzen` : `${list.length} Entitäten`}${max > 1 ? ` · ${c.entities.length}/${max} gewählt` : ''}</span>`;
}

/** Bedingungen: Karte nur zeigen, wenn alle zutreffen (wie die Conditional Card in HA). */
function condHtml(c) {
  const list = c.opts.cond || [];
  const byId = Object.fromEntries((all || []).map((e) => [e.id, e]));
  const rows = list.map((q, i) => `<div class="ce-cond"><input class="dv-sel" list="ce-ents" data-cq="${i}" data-k="e" value="${esc(q.e)}" placeholder="Entität, z. B. switch.waschmaschine" aria-label="Entität der Bedingung" style="flex:1;min-width:0">
<select class="dv-sel" data-cq="${i}" data-k="op" aria-label="Vergleich" style="min-width:110px">${COND_OPS.map(([v, t]) => `<option value="${v}"${q.op === v ? ' selected' : ''}>${t}</option>`).join('')}</select>
<input class="dv-sel" data-cq="${i}" data-k="v" value="${esc(q.v)}" placeholder="${q.op === 'above' || q.op === 'below' ? 'Zahl' : 'on, off, …'}" aria-label="Wert" maxlength="60" style="width:100px">
<button type="button" class="nav3d ce-mini" data-ce="crm" data-v="${i}" aria-label="Bedingung entfernen">${svg(X, 16)}</button>
${byId[q.e] ? `<span class="k ce-cnow">jetzt: ${esc(byId[q.e].state)}${byId[q.e].unit ? ` ${esc(byId[q.e].unit)}` : ''}</span>` : ''}</div>`).join('');
  return `<span class="lbl" style="margin-top:10px">Nur zeigen, wenn …</span>
<div class="ce-conds">${rows || '<span class="k">Immer zeigen. Mit einer Bedingung erscheint die Karte nur, wenn sie zutrifft, z. B. „switch.waschmaschine ist on“ oder „sensor.leistung über 100“.</span>'}</div>
${list.length < 5 ? '<button type="button" class="nav3d ce-mini" data-ce="cadd" style="width:auto;padding:0 12px;align-self:flex-start">+ Bedingung</button>' : ''}
<datalist id="ce-ents">${(all || []).map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</datalist>`;
}

function editStep() {
  const c = st.card;
  const [, tname, , ticon, , max, kinds] = cardType(c.type);
  return `<div class="ce-grid">
<div class="ce-left">
<div class="ce-typeline"><span class="ce-ti">${svg(ticon, 22)}</span><b>${esc(tname)}</b>${st.id ? '' : '<button type="button" class="nav3d ce-mini" data-ce="back" style="width:auto;padding:0 10px">Typ ändern</button>'}</div>
<label class="ce-f"><span class="k">Titel (optional)</span><input data-ce-title value="${esc(c.title || '')}" maxlength="60" class="dv-sel" placeholder="${esc(tname)}"></label>
${optionsHtml(c)}
${max ? `<span class="lbl" style="margin-top:6px">Gewählt</span><div class="ce-sels">${selectedHtml(c, max)}</div>` : ''}
${condHtml(c)}
</div>
${max ? `<div class="ce-right">${pickerHtml(c, max, kinds)}</div>` : ''}
</div>`;
}

function paint() {
  if (!box) return;
  const pop = box.querySelector('.ce-pop');
  const keep = document.activeElement && pop.contains(document.activeElement) ? document.activeElement : null;
  const focusKey = keep?.matches('[data-ce-q]') ? 'q' : null;
  const caret = focusKey ? keep.selectionStart : null;
  const [, , , , min] = st.card.type ? cardType(st.card.type) : [];
  const can = st.card.type && st.card.entities.length >= (min || 0);
  pop.innerHTML = `<div class="cv-head"><button class="nav3d cv-x" data-ce="close" aria-label="Schließen">${svg(X)}</button><span class="cv-title"><span class="k">Eigene Karte</span><b>${st.id ? 'Karte bearbeiten' : st.step === 'type' ? 'Kartentyp wählen' : 'Neue Karte'}</b></span>
${st.err ? `<span class="em-msg">${esc(st.err)}</span>` : ''}
<span class="cam-tools">${st.id ? `<button type="button" class="nav3d em-b" data-ce="dup"${st.busy ? ' disabled' : ''}>${svg('M8 8h12v12H8zM4 16V4h12', 18)}<span>Duplizieren</span></button><button type="button" class="nav3d em-b${st.sure ? ' warn' : ''}" data-ce="del">${st.sure ? 'Wirklich löschen?' : 'Löschen'}</button>` : ''}${st.step === 'edit' ? `<button type="button" class="nav3d em-b em-done" data-ce="save"${can && !st.busy ? '' : ' disabled'}>${svg('M5 12l5 5 9-11')}<span>${st.id ? 'Speichern' : 'Anlegen'}</span></button>` : ''}</span></div>
<div class="ce-body">${st.step === 'type' ? typeStep() : editStep()}</div>`;
  if (focusKey) { const q = pop.querySelector('[data-ce-q]'); q?.focus(); if (q && caret != null) q.setSelectionRange(caret, caret); }
}

function onInput(e) {
  const t = e.target;
  if (t.matches('[data-ce-q]')) { st.q = t.value; paint(); return; }
  if (t.matches('[data-ce-dom]')) { st.dom = t.value; paint(); return; }
  if (t.matches('[data-ce-title]')) { st.card.title = t.value; return; }
  if (t.matches('[data-cn]')) { st.card.opts.names = { ...(st.card.opts.names || {}), [t.dataset.cn]: t.value }; return; }
  if (t.matches('[data-cq]')) {
    const q = (st.card.opts.cond ||= [])[Number(t.dataset.cq)];
    if (q) q[t.dataset.k] = t.value.trim();
    if (e.type === 'change') paint();
    return;
  }
  if (t.matches('[data-co]')) {
    const k = t.dataset.co;
    if (t.value === '') delete st.card.opts[k];
    else st.card.opts[k] = k === 'text' || k === 'range' || k === 'fc' ? t.value : Number(t.value);
    if (e.type === 'change' && k !== 'text') paint();
  }
}

async function onClick(e) {
  if (e.target === box) { closeCardEditor(); return; }
  const b = e.target.closest('[data-ce]');
  if (!b || b.disabled) return;
  const op = b.dataset.ce, v = b.dataset.v, c = st.card;
  st.err = '';
  if (op === 'close') { closeCardEditor(); return; }
  if (op === 'type') { c.type = v; c.entities = c.entities.slice(0, cardType(v)[5]); st.step = 'edit'; st.dom = ''; paint(); return; }
  if (op === 'back') { st.step = 'type'; paint(); return; }
  if (op === 'pick') {
    const max = cardType(c.type)[5];
    if (c.entities.includes(v)) c.entities = c.entities.filter((x) => x !== v);
    else if (max === 1) c.entities = [v];
    else if (c.entities.length < max) c.entities.push(v);
    paint(); return;
  }
  if (op === 'cadd') { (c.opts.cond ||= []).push({ e: '', op: 'is', v: 'on' }); paint(); return; }
  if (op === 'crm') { c.opts.cond.splice(Number(v), 1); if (!c.opts.cond.length) delete c.opts.cond; paint(); return; }
  if (op === 'dup') {
    // Kopie mit neuem Bezeichner; die Seite setzt sie auf den nächsten freien Platz
    const id = newCardId();
    st.busy = true; paint();
    try {
      await put({ cards: { [id]: { type: c.type, title: `${c.title || cardType(c.type)[1]} (Kopie)`.slice(0, 60), entities: c.entities, opts: cleanOpts(c) } } });
      const cb = st.onSaved;
      closeCardEditor();
      cb?.(id, true);
      draw();
    } catch (err) { st.busy = false; st.err = `Nicht kopiert: ${err.message || err}`; paint(); }
    return;
  }
  if (op === 'rm') { c.entities = c.entities.filter((x) => x !== v); paint(); return; }
  if (op === 'up' || op === 'down') {
    const i = Number(v), j = op === 'up' ? i - 1 : i + 1;
    [c.entities[i], c.entities[j]] = [c.entities[j], c.entities[i]];
    paint(); return;
  }
  if (op === 'save') {
    const id = st.id || newCardId();
    const opts = cleanOpts(c);
    if (opts === null) { st.err = 'Bedingung unvollständig: Entität und Wert angeben'; paint(); return; }
    st.busy = true; paint();
    try {
      await put({ cards: { [id]: { type: c.type, title: c.title || '', entities: c.entities, opts } } });
      const fresh = !st.id, cb = st.onSaved;
      closeCardEditor();
      cb?.(id, fresh);
      draw();
    } catch (err) { st.busy = false; st.err = `Nicht gespeichert: ${err.message || err}`; paint(); }
    return;
  }
  if (op === 'del') {
    if (!st.sure) { st.sure = true; paint(); setTimeout(() => { if (st) { st.sure = false; paint(); } }, 3000); return; }
    const id = st.id;
    // Karte löschen und von allen gespeicherten Seiten nehmen
    const layout = {};
    Object.entries(savedLayouts()).forEach(([prof, pg]) => Object.entries(pg || {}).forEach(([page, list]) => {
      if (Array.isArray(list) && list.some((x) => x.id === id)) (layout[prof] ||= {})[page] = list.filter((x) => x.id !== id);
    }));
    st.busy = true; paint();
    try {
      await put(Object.keys(layout).length ? { cards: { [id]: null }, layout } : { cards: { [id]: null } });
      const cb = st.onDeleted;
      closeCardEditor();
      cb?.(id);
      draw();
    } catch (err) { st.busy = false; st.err = `Nicht gelöscht: ${err.message || err}`; paint(); }
  }
}

// --- Eigene Ansichten (Reiter „Layout“ in den Einstellungen) ---------------------------------------
const slugify = (s) => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'ansicht';
let pgMsg = null;

export function pagesHtml() {
  const list = customPages();
  const rows = list.map((p, i) => `<div class="dv-row"><span class="pl-i">${ico(p.icon, 20)}</span>
<input class="dv-sel" data-pgn="${i}" value="${esc(p.name)}" maxlength="30" aria-label="Name der Ansicht" style="flex:1;min-width:0">
<select class="dv-sel" data-pgi="${i}" aria-label="Symbol" style="min-width:120px">${PAGE_ICONS.map((ic) => `<option value="${ic}"${p.icon === ic ? ' selected' : ''}>${ic}</option>`).join('')}</select>
<a class="nav3d" href="#/seite/${esc(p.slug)}" style="height:38px;padding:0 14px;border-radius:11px;display:inline-flex;align-items:center">Öffnen</a>
<button type="button" class="nav3d" data-pg="del" data-v="${i}" style="height:38px;padding:0 12px;border-radius:11px">${pgMsg?.del === i ? 'Wirklich löschen?' : 'Löschen'}</button></div>`).join('');
  return `<section class="card" style="flex:none;display:flex;flex-direction:column;gap:4px">
<div style="display:flex;align-items:center;gap:10px"><span class="lbl">Eigene Ansichten</span>${pgMsg?.text ? `<span class="em-msg${pgMsg.ok ? ' ok' : ''}">${esc(pgMsg.text)}</span>` : ''}<span class="k" style="margin-left:auto">Jede Ansicht bekommt ein Badge in der Raumleiste</span></div>
${rows || '<span class="k" style="padding:10px 0">Noch keine eigene Ansicht.</span>'}
<div style="display:flex;gap:10px;align-items:center;padding-top:10px"><input class="dv-sel" data-pg-new placeholder="Name der neuen Ansicht" maxlength="30" style="flex:1" aria-label="Name der neuen Ansicht"><button type="button" class="nav3d" data-pg="add" style="height:38px;padding:0 16px;border-radius:11px">+ Neue Ansicht</button></div>
</section>`;
}

async function savePages(list, extra = {}) {
  try { await put({ pages: list, ...extra }); pgMsg = { ok: true, text: 'Gespeichert' }; } catch (e) { pgMsg = { ok: false, text: String(e.message || e) }; }
  draw();
  setTimeout(() => { if (pgMsg?.text) { pgMsg = null; draw(); } }, 2500);
}

/** Einmal von app.js: Bedienung der Ansichten-Liste. */
export function initCustomUi(appUi, $view, appDraw) {
  ui = appUi; draw = appDraw;
  $view.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pg]');
    if (!b) return;
    const list = customPages().map((p) => ({ ...p }));
    if (b.dataset.pg === 'add') {
      const inp = $view.querySelector('[data-pg-new]');
      const name = (inp?.value || '').trim();
      if (!name) { pgMsg = { ok: false, text: 'Bitte einen Namen eingeben' }; draw(); return; }
      let slug = slugify(name), n = 2;
      while (list.some((p) => p.slug === slug)) slug = `${slugify(name).slice(0, 36)}-${n++}`;
      list.push({ slug, name, icon: 'star' });
      savePages(list);
      return;
    }
    if (b.dataset.pg === 'del') {
      const i = Number(b.dataset.v);
      if (pgMsg?.del !== i) { pgMsg = { del: i }; draw(); setTimeout(() => { if (pgMsg?.del === i) { pgMsg = null; draw(); } }, 3000); return; }
      const gone = list.splice(i, 1)[0];
      // Layouts der Ansicht leeren; die Karten selbst bleiben erhalten und lassen sich anderswo einsetzen
      savePages(list, { layout: { tablet: { [`seite-${gone.slug}`]: [] }, phone: { [`seite-${gone.slug}`]: [] } } });
    }
  });
  $view.addEventListener('change', (e) => {
    const t = e.target;
    if (!t.matches('[data-pgn],[data-pgi]')) return;
    const list = customPages().map((p) => ({ ...p }));
    const i = Number(t.dataset.pgn ?? t.dataset.pgi);
    if (!list[i]) return;
    if (t.matches('[data-pgn]')) { if (!t.value.trim()) return; list[i].name = t.value.trim(); } else list[i].icon = t.value;
    savePages(list);
  });
}
