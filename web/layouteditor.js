// Layout-Editor: Karten je Seite und Gerät verschieben, in der Größe ändern, ausblenden und wieder einblenden.
// Gespeichert wird in settings.yaml (display.layout). Der Server prüft alles noch einmal.
import { esc } from './util.js';
import { DEFAULT_LAYOUT, LAYOUT_PAGES, TABLET, PHONE, hasCustom, layoutFor, pageRows, setCustomLayout } from './layout.js';

const GAP = 6;
const PHONE_MAX_ROWS = 60;

const pageInfo = (id) => LAYOUT_PAGES.find((p) => p[0] === id) || LAYOUT_PAGES[0];
const clone = (v) => JSON.parse(JSON.stringify(v));

function state(ui) {
  if (!ui.le) ui.le = { profile: 'tablet', page: 'uebersicht', draft: null, dirty: false, msg: null, drag: null };
  const le = ui.le;
  if (!le.draft) le.draft = clone(layoutFor(le.profile, le.page));
  return le;
}

function geom(le, phoneView) {
  const cols = le.profile === 'phone' ? PHONE.cols : TABLET.cols;
  const avail = phoneView ? window.innerWidth - 24 - 28 : le.profile === 'phone' ? 300 : 900;
  const cw = Math.max(14, Math.min(le.profile === 'phone' ? 70 : 80, Math.floor((avail - GAP * (cols - 1)) / cols)));
  let rows;
  let ch;
  if (le.profile === 'phone') {
    const bottom = Math.max(0, ...le.draft.map((c) => c.y + c.h - 1));
    rows = Math.min(PHONE_MAX_ROWS, Math.max(10, bottom + 3));
    ch = Math.round(cw * 0.55);
  } else {
    rows = pageRows(le.page);
    ch = Math.floor((380 - GAP * (rows - 1)) / rows);
  }
  return { cols, rows, cw, ch };
}

function fits(le, g, c, ignoreId) {
  if (c.x < 1 || c.y < 1 || c.w < 1 || c.h < 1 || c.x + c.w - 1 > g.cols || c.y + c.h - 1 > g.rows) return false;
  return !le.draft.some((o) => o.id !== ignoreId && c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h);
}

function freeSpot(le, g, id) {
  const def = (DEFAULT_LAYOUT[le.profile][le.page] || []).find((c) => c.id === id) || { w: 2, h: 2 };
  for (let w = Math.min(def.w, g.cols), h = def.h; w >= 1; w -= 1) {
    for (let y = 1; y + h - 1 <= g.rows; y += 1) {
      for (let x = 1; x + w - 1 <= g.cols; x += 1) {
        if (fits(le, g, { x, y, w, h }, id)) return { id, x, y, w, h };
      }
    }
    h = Math.max(1, Math.min(h, 2));
  }
  return null;
}

export function layoutEditorHtml(ui, phoneView) {
  const le = state(ui);
  const g = geom(le, phoneView);
  const labels = pageInfo(le.page)[2];
  const seg = (items, cur, kind) => items.map(([id, label]) => `<button type="button" class="nav3d" data-act="le:${kind}" data-v="${id}" aria-pressed="${id === cur}" style="justify-content:center;height:34px;padding:0 12px;border-radius:10px;font-size:13px;${id === cur ? 'outline:2px solid var(--accent)' : ''}">${esc(label)}</button>`).join('');
  const W = g.cols * g.cw + (g.cols - 1) * GAP;
  const H = g.rows * g.ch + (g.rows - 1) * GAP;
  const grid = `background-image:linear-gradient(to right,var(--line) 1px,transparent 1px),linear-gradient(to bottom,var(--line) 1px,transparent 1px);background-size:${g.cw + GAP}px ${g.ch + GAP}px`;
  const cards = le.draft.map((c) => {
    const act = le.drag && le.drag.id === c.id;
    return `<div data-lec="${c.id}" style="position:absolute;left:${(c.x - 1) * (g.cw + GAP)}px;top:${(c.y - 1) * (g.ch + GAP)}px;width:${c.w * g.cw + (c.w - 1) * GAP}px;height:${c.h * g.ch + (c.h - 1) * GAP}px;box-sizing:border-box;border-radius:8px;background:var(--tile);border:2px solid ${act ? 'var(--accent)' : 'var(--line)'};touch-action:none;cursor:grab;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center;font-size:11px;color:var(--text);padding:2px;user-select:none">
<span style="pointer-events:none;line-height:1.15">${esc(labels[c.id] || c.id)}</span>
<button type="button" data-act="le:rm" data-v="${c.id}" aria-label="Karte ausblenden" style="position:absolute;right:2px;top:2px;width:18px;height:18px;border-radius:9px;border:0;background:rgba(0,0,0,.35);color:#fff;font-size:11px;line-height:1;padding:0;cursor:pointer">✕</button>
<span data-lers="${c.id}" style="position:absolute;right:0;bottom:0;width:20px;height:20px;cursor:nwse-resize;touch-action:none;background:linear-gradient(135deg,transparent 55%,var(--accent) 55%);border-bottom-right-radius:6px"></span></div>`;
  }).join('');
  const used = new Set(le.draft.map((c) => c.id));
  const hidden = Object.entries(labels).filter(([id]) => !used.has(id));
  const hiddenHtml = hidden.length
    ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Ausgeblendet:</span>${hidden.map(([id, name]) => `<button type="button" class="nav3d" data-act="le:add" data-v="${id}" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">+ ${esc(name)}</button>`).join('')}</div>`
    : '';
  const msg = le.msg ? `<span class="pill" style="background:${le.msg.ok ? 'rgba(61,214,140,.16)' : 'rgba(239,83,80,.18)'};color:${le.msg.ok ? '#3DD68C' : '#EF5350'}">${esc(le.msg.text)}</span>` : '';
  const custom = hasCustom(le.profile, le.page);
  return `<section class="card" style="flex:${phoneView ? '0 0 auto' : '1'};min-height:0;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Layout</span>${msg}<span class="k" style="margin-left:auto">${custom ? 'Eigenes Layout aktiv' : 'Standardlayout'}${le.dirty ? ' · nicht gespeichert' : ''}</span></div>
<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Gerät</span>${seg([['tablet', 'Tablet'], ['phone', 'Smartphone']], le.profile, 'profile')}</div>
<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Seite</span>${seg(LAYOUT_PAGES.map((p) => [p[0], p[1]]), le.page, 'page')}</div>
<div style="flex:1;min-height:0;overflow:auto"><div data-lecanvas style="position:relative;width:${W}px;height:${H}px;${grid};border-radius:6px">${cards}</div></div>
${hiddenHtml}
<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="nav3d" data-act="le:save" style="height:38px;padding:0 18px;border-radius:11px;${le.dirty ? 'outline:2px solid var(--accent)' : ''}">Speichern</button><button type="button" class="nav3d" data-act="le:reset" style="height:38px;padding:0 18px;border-radius:11px">Auf Standard zurücksetzen</button><span class="k">Karten ziehen, Ecke unten rechts ändert die Größe, ✕ blendet aus.</span></div>
</section>`;
}

async function put(ui, page, cards) {
  const le = ui.le;
  const body = { display: { layout: { [le.profile]: { [page]: cards } } } };
  const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
  setCustomLayout(j.display?.layout);
}

export async function layoutAction(ui, id, d, draw) {
  const le = state(ui);
  le.msg = null;
  if (id === 'profile' || id === 'page') {
    if (id === 'profile') le.profile = d.v; else le.page = d.v;
    le.draft = null; le.dirty = false;
  } else if (id === 'rm') {
    le.draft = le.draft.filter((c) => c.id !== d.v); le.dirty = true;
  } else if (id === 'add') {
    const spot = freeSpot(le, geom(le, false), d.v);
    if (spot) { le.draft.push(spot); le.dirty = true; } else le.msg = { ok: false, text: 'Kein freier Platz, erst eine Karte verkleinern' };
  } else if (id === 'save') {
    if (!le.draft.length) { le.msg = { ok: false, text: 'Mindestens eine Karte muss sichtbar bleiben' }; return; }
    try { await put(ui, le.page, le.draft); le.dirty = false; le.msg = { ok: true, text: 'Gespeichert' }; } catch (e) { le.msg = { ok: false, text: String(e.message || e) }; }
  } else if (id === 'reset') {
    try { await put(ui, le.page, []); le.draft = null; le.dirty = false; le.msg = { ok: true, text: 'Standard wiederhergestellt' }; } catch (e) { le.msg = { ok: false, text: String(e.message || e) }; }
  }
  draw();
}

/** Ziehen und Größe ändern. Wird einmal von app.js an die Ansicht gehängt. */
export function layoutPointer(ui, view, draw) {
  view.addEventListener('pointerdown', (e) => {
    const rs = e.target.closest('[data-lers]');
    const card = e.target.closest('[data-lec]');
    if (!card || e.target.closest('[data-act]')) return;
    const le = state(ui);
    const id = card.dataset.lec;
    const c = le.draft.find((o) => o.id === id);
    if (!c) return;
    const canvas = card.closest('[data-lecanvas]');
    const scale = canvas.getBoundingClientRect().width / canvas.offsetWidth || 1;
    const g = geom(le, ui.phoneView);
    e.preventDefault();
    le.drag = { id, mode: rs ? 'size' : 'move', px: e.clientX, py: e.clientY, orig: { ...c }, step: { x: (g.cw + GAP) * scale, y: (g.ch + GAP) * scale }, g };
    const move = (ev) => {
      const d = le.drag;
      if (!d) return;
      const dx = Math.round((ev.clientX - d.px) / d.step.x);
      const dy = Math.round((ev.clientY - d.py) / d.step.y);
      const next = d.mode === 'move'
        ? { ...d.orig, x: d.orig.x + dx, y: d.orig.y + dy }
        : { ...d.orig, w: d.orig.w + dx, h: d.orig.h + dy };
      const cur = le.draft.find((o) => o.id === d.id);
      if (cur && (next.x !== cur.x || next.y !== cur.y || next.w !== cur.w || next.h !== cur.h) && fits(le, d.g, next, d.id)) {
        Object.assign(cur, next); le.dirty = true; draw();
      }
    };
    const up = () => {
      le.drag = null;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      draw();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    draw();
  });
}
