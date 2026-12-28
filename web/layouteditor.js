// Layout-Editor: Karten je Seite und Gerät verschieben, in der Größe ändern, ausblenden und wieder einblenden.
// Gespeichert wird in settings.yaml (display.layout). Der Server prüft alles noch einmal.
import { esc } from './util.js';
import { LAYOUT_PAGES, SUB, cardPx, defaultFor, fineGeom, hasCustom, isRoomPage, layoutFor, roomPages, setCustomLayout, setDeviceRooms, setFireplaceRoom, setGateRooms } from './layout.js';
import { homeData, badgeItems } from './start.js';
import { INNER_COLS, INNER_ROWS, hasCustomInner, innerArea, innerInfo, innerKeyFor, innerLayout, setCustomInner } from './inner.js';
import { FLOW_COLS, FLOW_DEFAULT, FLOW_NODES, FLOW_ROWS, flowGridHtml, flowPaths, flowNodes, flowShape, hasCustomFlow, setCustomFlow } from './flow.js';

const PHONE_MAX_ROWS = 60 * SUB;
const SWAP_MS = 380; // so lange ruhig über einer anderen Karte halten, dann tauschen beide die Plätze

const pageInfo = (id, rooms = []) => LAYOUT_PAGES.find((p) => p[0] === id) || roomPages(rooms).find((p) => p[0] === id) || LAYOUT_PAGES[0];
export const roomsOf = (ui) => { const D = ui.S ? homeData(ui.S) : null; setFireplaceRoom(D?.fireplace?.room); setDeviceRooms(D?.devices); setGateRooms(D?.gates); if (D) badgeItems(D); return D?.rooms || []; };
const clone = (v) => JSON.parse(JSON.stringify(v));

function state(ui) {
  if (!ui.le) ui.le = { profile: 'tablet', page: 'uebersicht', draft: null, dirty: false, msg: null, drag: null };
  const le = ui.le;
  roomsOf(ui); // Kamin-Raum kennen, bevor das Standardlayout gewählt wird
  if (!le.draft) le.draft = clone(layoutFor(le.profile, le.page));
  return le;
}

function geom(le, phoneView) {
  const f = fineGeom(le.profile, le.page);
  const avail = phoneView ? window.innerWidth - 24 - 28 : le.profile === 'phone' ? 340 : 940;
  // Passt in die Breite und (Tablet) in etwa 430 px Höhe, damit nichts abgeschnitten wird
  const k = Math.min(1.5, avail / f.W0, f.H0 ? 430 / f.H0 : 9);
  let rows = f.rows;
  if (le.profile === 'phone') {
    const bottom = Math.max(0, ...le.draft.map((c) => c.y + c.h - 1));
    rows = Math.min(PHONE_MAX_ROWS, Math.max(10 * SUB, bottom + 3 * SUB));
  }
  return { cols: f.cols, rows, cw: f.px * k, ch: f.py * k, k };
}

/** Feines Raster als Hintergrund: dünne Linien je feiner Zelle, kräftigere je grober Zelle. */
function gridBg(cw, ch) {
  const fineC = 'color-mix(in srgb,var(--line) 40%,transparent)';
  return `background-image:linear-gradient(to right,var(--line) 1px,transparent 1px),linear-gradient(to bottom,var(--line) 1px,transparent 1px),linear-gradient(to right,${fineC} 1px,transparent 1px),linear-gradient(to bottom,${fineC} 1px,transparent 1px);background-size:${cw * SUB}px ${ch * SUB}px,${cw * SUB}px ${ch * SUB}px,${cw}px ${ch}px,${cw}px ${ch}px`;
}

/** Anfasser zum Ändern der Größe: rechte Kante, untere Kante und Ecke. attr = Name des data-Attributs mit der ID. */
function handles(attr, id) {
  const base = 'position:absolute;touch-action:none;z-index:2;';
  return `<span data-${attr}="${id}" data-rz="r" style="${base}right:-3px;top:14px;bottom:14px;width:10px;cursor:ew-resize"></span>`
    + `<span data-${attr}="${id}" data-rz="b" style="${base}bottom:-3px;left:14px;right:14px;height:10px;cursor:ns-resize"></span>`
    + `<span data-${attr}="${id}" data-rz="c" style="${base}right:0;bottom:0;width:22px;height:22px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 55%,var(--accent) 55%);border-bottom-right-radius:6px"></span>`;
}

function fits(le, g, c, ignoreId) {
  if (c.x < 1 || c.y < 1 || c.w < 1 || c.h < 1 || c.x + c.w - 1 > g.cols || c.y + c.h - 1 > g.rows) return false;
  return !le.draft.some((o) => o.id !== ignoreId && c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h);
}

function freeSpot(le, g, id) {
  const def = (defaultFor(le.profile, le.page) || []).find((c) => c.id === id) || { w: 2, h: 2 };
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
  if (le.mode === 'flow') return flowEditorHtml(ui, le, phoneView);
  if (le.mode === 'inner') return innerEditorHtml(ui, le, phoneView);
  const g = geom(le, phoneView);
  const rooms = roomsOf(ui);
  const labels = pageInfo(le.page, rooms)[2];
  const seg = (items, cur, kind) => items.map(([id, label]) => `<button type="button" class="nav3d" data-act="le:${kind}" data-v="${id}" aria-pressed="${id === cur}" style="justify-content:center;height:34px;padding:0 12px;border-radius:10px;font-size:13px;${id === cur ? 'outline:2px solid var(--accent)' : ''}">${esc(label)}</button>`).join('');
  const W = g.cols * g.cw;
  const H = g.rows * g.ch;
  const grid = gridBg(g.cw, g.ch);
  const cards = le.draft.map((c) => {
    const act = le.drag && le.drag.id === c.id;
    const sw = le.swapId === c.id;
    return `<div data-lec="${c.id}" style="position:absolute;left:${(c.x - 1) * g.cw}px;top:${(c.y - 1) * g.ch}px;width:${c.w * g.cw}px;height:${c.h * g.ch}px;box-sizing:border-box;border-radius:8px;background:${sw ? 'color-mix(in srgb,var(--accent) 22%,var(--tile))' : 'var(--tile)'};border:2px solid ${act || sw ? 'var(--accent)' : 'var(--line)'};${act ? 'z-index:3;box-shadow:0 8px 22px rgba(0,0,0,.35);' : ''}touch-action:none;cursor:grab;overflow:hidden;display:flex;align-items:flex-start;justify-content:center;text-align:center;font-size:11px;color:var(--text);padding:7px 26px 2px;user-select:none">
<span style="pointer-events:none;line-height:1.15">${sw ? '⇄ Tauschen' : esc(labels[c.id] || c.id)}</span>${le.profile === 'tablet' && c.id === 'fluss' ? `<button type="button" class="nav3d" data-act="le:flow" style="position:absolute;left:6px;bottom:6px;height:26px;padding:0 10px;border-radius:8px;font-size:11px;max-width:calc(100% - 36px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Anordnen ▸</button>` : le.profile === 'tablet' && innerKeyFor(le.page, c.id) ? `<button type="button" class="nav3d" data-act="le:inner" data-v="${innerKeyFor(le.page, c.id)}" style="position:absolute;left:6px;bottom:6px;height:26px;padding:0 10px;border-radius:8px;font-size:11px;max-width:calc(100% - 36px);overflow:hidden;white-space:nowrap;text-overflow:ellipsis">Anordnen ▸</button>` : ''}
<button type="button" data-act="le:rm" data-v="${c.id}" aria-label="Karte ausblenden" style="position:absolute;right:2px;top:2px;width:18px;height:18px;border-radius:9px;border:0;background:rgba(0,0,0,.35);color:#fff;font-size:11px;line-height:1;padding:0;cursor:pointer">✕</button>
${handles('lers', c.id)}</div>`;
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
${rooms.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Räume</span>${seg(roomPages(rooms).map((p) => [p[0], p[1]]), le.page, 'page')}</div>` : ''}
<div style="flex:1;min-height:0;overflow:auto"><div data-lecanvas style="position:relative;width:${W}px;height:${H}px;${grid};border-radius:6px">${cards}</div></div>
${hiddenHtml}
<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="nav3d" data-act="le:save" style="height:38px;padding:0 18px;border-radius:11px;${le.dirty ? 'outline:2px solid var(--accent)' : ''}">Speichern</button><button type="button" class="nav3d" data-act="le:reset" style="height:38px;padding:0 18px;border-radius:11px">Auf Standard zurücksetzen</button><span class="k">Schneller: auf der Seite selbst lange drücken, dann „Bearbeiten“. Karten ziehen; Rand rechts, unten oder die Ecke ändert die Größe. Über einer anderen Karte kurz halten, dann tauschen beide den Platz. ✕ blendet aus. Das Raster ist fein (je grobe Zelle 4 x 4).</span></div>
</section>`;
}

// --- Karte: Elemente anordnen (generisch) -------------------------------------------------------

function innerGeom(le, phoneView) {
  const I = innerInfo(le.ikey);
  const px = cardPx('tablet', I.page, I.card) || { w: 500, h: 300 };
  // genau die Fläche, die das Raster in der Karte bekommt (ohne Kartenrand)
  const { W0, H0 } = innerArea(le.ikey, px.w, px.h);
  const avail = phoneView ? window.innerWidth - 24 - 28 : 880;
  const k = Math.min(2, avail / W0, 460 / H0);
  return { W0, H0, k, W: Math.round(W0 * k), H: Math.round(H0 * k) };
}

function innerFits(le, c, ignoreId) {
  if (c.x < 1 || c.y < 1 || c.w < 1 || c.h < 1 || c.x + c.w - 1 > INNER_COLS || c.y + c.h - 1 > INNER_ROWS) return false;
  return !le.idraft.some((o) => o.id !== ignoreId && c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h);
}

function innerEditorHtml(ui, le, phoneView) {
  const I = innerInfo(le.ikey);
  if (!le.idraft) le.idraft = clone(innerLayout(le.ikey));
  const g = innerGeom(le, phoneView);
  const cw = g.W0 / INNER_COLS, ch = g.H0 / INNER_ROWS;
  const grid = gridBg(cw, ch);
  const tiles = le.idraft.map((n) => {
    const act = (le.drag && le.drag.id === n.id) || le.swapId === n.id;
    return `<div data-lin="${n.id}" style="position:absolute;left:${(n.x - 1) * cw}px;top:${(n.y - 1) * ch}px;width:${n.w * cw}px;height:${n.h * ch}px;box-sizing:border-box;border:2px solid ${act ? 'var(--accent)' : 'rgba(255,255,255,.28)'};border-radius:8px;background:var(--tile);touch-action:none;cursor:grab;overflow:hidden;display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px;color:var(--text);padding:2px;user-select:none">
<span style="pointer-events:none;line-height:1.15">${le.swapId === n.id ? '⇄ Tauschen' : esc(I.parts[n.id] || n.id)}</span>
<button type="button" data-act="le:inrm" data-v="${n.id}" aria-label="Element ausblenden" style="position:absolute;right:2px;top:2px;width:20px;height:20px;border-radius:10px;border:0;background:rgba(0,0,0,.4);color:#fff;font-size:11px;padding:0;cursor:pointer">✕</button>
${handles('linr', n.id)}</div>`;
  }).join('');
  const used = new Set(le.idraft.map((n) => n.id));
  const hidden = Object.entries(I.parts).filter(([id]) => !used.has(id));
  const hiddenHtml = hidden.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Ausgeblendet:</span>${hidden.map(([id, name]) => `<button type="button" class="nav3d" data-act="le:inadd" data-v="${id}" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">+ ${esc(name)}</button>`).join('')}</div>` : '';
  const msg = le.msg ? `<span class="pill" style="background:${le.msg.ok ? 'rgba(61,214,140,.16)' : 'rgba(239,83,80,.18)'};color:${le.msg.ok ? '#3DD68C' : '#EF5350'}">${esc(le.msg.text)}</span>` : '';
  return `<section class="card" style="flex:${phoneView ? '0 0 auto' : '1'};min-height:0;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><button type="button" class="nav3d" data-act="le:iback" style="height:32px;padding:0 12px;border-radius:10px;font-size:13px">‹ Zurück</button><span class="lbl">${esc(I.label)} · Elemente anordnen</span>${msg}<span class="k" style="margin-left:auto">${hasCustomInner(le.ikey) ? 'Eigene Anordnung aktiv' : 'Standardanordnung'}${le.idirty ? ' · nicht gespeichert' : ''}</span></div>
<div style="flex:1;min-height:0;overflow:auto"><div style="width:${g.W}px;height:${g.H}px;position:relative;border-radius:10px;background:var(--bg-card, var(--tile));border:1px solid var(--line)"><div data-lincanvas style="position:absolute;left:0;top:0;width:${g.W0}px;height:${g.H0}px;transform:scale(${g.k.toFixed(4)});transform-origin:0 0;${grid}">${tiles}</div></div></div>
${hiddenHtml}
<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="nav3d" data-act="le:isave" style="height:38px;padding:0 18px;border-radius:11px;${le.idirty ? 'outline:2px solid var(--accent)' : ''}">Speichern</button><button type="button" class="nav3d" data-act="le:ireset" style="height:38px;padding:0 18px;border-radius:11px">Auf Standard zurücksetzen</button><span class="k">Elemente ziehen; Rand rechts, unten oder die Ecke ändert die Größe. Über einem anderen Element kurz halten = Plätze tauschen. ✕ blendet aus. Gilt nur auf dem Tablet, auf dem Smartphone bleibt es wie bisher.</span></div>
</section>`;
}

async function putInner(key, list) {
  const r = await fetch(window.__bedApi('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display: { inner: { [key]: list } } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
  setCustomInner(j.display?.inner);
}

// --- Energiefluss: Elemente anordnen ----------------------------------------------------------

/** Welche Anordnung gerade bearbeitet wird: 'start' (Startseite) oder 'uebersicht' (Energie). */
const flowKey = (ui) => (ui.le?.fkey === 'start' ? 'start' : 'uebersicht');

function flowGeom(ui, phoneView) {
  const start = flowKey(ui) === 'start';
  const px = cardPx('tablet', start ? 'start' : 'uebersicht', 'fluss') || { w: 600, h: 560 };
  // Fläche genau wie in der Karte: Startseite (Rand 12, Kopfzeile 22, Abstand 6, oben/unten 10) oder Energie
  const W0 = Math.max(start ? 160 : 200, px.w - (start ? 24 : 32)), H0 = Math.max(start ? 100 : 120, px.h - (start ? 20 + 22 + 6 : 28 + 34 + 8));
  const avail = phoneView ? window.innerWidth - 24 - 28 : 880;
  const k = Math.min(1.8, avail / W0, 500 / H0); // kleine Flächen (Startseite) werden vergrößert, damit sie sich gut anfassen lassen
  return { W0, H0, k, W: Math.round(W0 * k), H: Math.round(H0 * k) };
}

function flowEditorHtml(ui, le, phoneView) {
  if (!le.fdraft) le.fdraft = clone(flowNodes(flowGeom(ui, phoneView).W0, flowGeom(ui, phoneView).H0, flowKey(ui)));
  const g = flowGeom(ui, phoneView);
  const cw = g.W0 / FLOW_COLS, ch = g.H0 / FLOW_ROWS;
  const grid = gridBg(cw, ch);
  const hit = le.fdraft.map((n) => {
    const act = (le.drag && le.drag.id === n.id) || le.sel === n.id || le.swapId === n.id;
    return `<div data-lfn="${n.id}" style="position:absolute;left:${(n.x - 1) * cw}px;top:${(n.y - 1) * ch}px;width:${n.w * cw}px;height:${n.h * ch}px;box-sizing:border-box;border:2px dashed ${act ? 'var(--accent)' : 'rgba(255,255,255,.28)'};border-radius:10px;background:rgba(0,0,0,.12);cursor:grab;touch-action:none;user-select:none">
<span style="position:absolute;left:6px;top:4px;font-size:10px;font-weight:600;color:var(--text);background:rgba(0,0,0,.45);padding:1px 6px;border-radius:6px;pointer-events:none">${le.swapId === n.id ? '⇄ Tauschen' : esc(FLOW_NODES[n.id])}</span>
<button type="button" data-act="le:fnrm" data-v="${n.id}" aria-label="Element ausblenden" style="position:absolute;right:3px;top:3px;width:20px;height:20px;border-radius:10px;border:0;background:rgba(0,0,0,.5);color:#fff;font-size:11px;padding:0;cursor:pointer;${n.id === 'haus' ? 'display:none' : ''}">✕</button>
${[['t', 'left:50%;top:-7px;transform:translateX(-50%)'], ['b', 'left:50%;bottom:-7px;transform:translateX(-50%)'], ['l', 'left:-7px;top:50%;transform:translateY(-50%)'], ['r', 'right:-7px;top:50%;transform:translateY(-50%)']].map(([sd, pos]) => `<button type="button" data-act="le:fside" data-v="${n.id}:${sd}" aria-label="Anschluss ${sd}" title="Leitung hier anschließen" style="position:absolute;${pos};width:14px;height:14px;border-radius:7px;padding:0;cursor:pointer;border:2px solid ${n.side === sd ? 'var(--accent)' : 'rgba(255,255,255,.45)'};background:${n.side === sd ? 'var(--accent)' : 'rgba(20,24,34,.9)'}"></button>`).join('')}
${handles('lfr', n.id)}</div>`;
  }).join('');
  const sel = le.fdraft.find((o) => o.id === le.sel && o.id !== 'haus');
  // Jede Leitung ist antippbar (breite, unsichtbare Fläche); die gewählte wird gestrichelt hervorgehoben
  const lp = flowPaths(ui.S || {}, g.W0, g.H0, le.fdraft);
  const lineHits = `<svg width="${g.W0}" height="${g.H0}" style="position:absolute;left:0;top:0;overflow:visible;fill:none;pointer-events:none">${Object.entries(lp).map(([id, pts]) => {
    const d = `M${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L')}`;
    return `${le.sel === id ? `<path d="${d}" stroke="var(--accent)" stroke-width="3" stroke-dasharray="6 5" opacity=".9" style="pointer-events:none"/>` : ''}<path d="${d}" data-act="le:fsel" data-v="${id}" stroke="rgba(0,0,0,0.001)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:stroke;cursor:pointer"><title>${esc(FLOW_NODES[id])}: Leitung wählen</title></path>`;
  }).join('')}</svg>`;
  const viaHandles = sel && sel.via ? sel.via.map((p, i) => `<div data-lvp="${sel.id}:${i}" style="position:absolute;left:${p[0] * cw - 9}px;top:${p[1] * ch - 9}px;width:18px;height:18px;border-radius:9px;box-sizing:border-box;border:2px solid #fff;background:${le.vsel === i ? 'var(--accent)' : '#3DD68C'};cursor:grab;touch-action:none;z-index:5"></div>`).join('') : '';
  const lineBar = sel ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Leitung ${esc(FLOW_NODES[sel.id])}:</span>${sel.via
    ? `<button type="button" class="nav3d" data-act="le:fpadd" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">+ Punkt</button><button type="button" class="nav3d" data-act="le:fpdel" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">Punkt entfernen</button><button type="button" class="nav3d" data-act="le:fvauto" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">Automatisch</button><span class="k">Grüne Punkte ziehen. Die Leitung läuft rechtwinklig durch alle Punkte.</span>`
    : `<button type="button" class="nav3d" data-act="le:fvia" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">Leitung selbst führen</button><span class="k">Automatisch geführt</span>`}</div>` : `<span class="k">Element oder Leitung antippen, um die Leitung selbst zu führen.</span>`;
  const used = new Set(le.fdraft.map((n) => n.id));
  const hidden = Object.keys(FLOW_NODES).filter((id) => !used.has(id));
  const hiddenHtml = hidden.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="k">Ausgeblendet:</span>${hidden.map((id) => `<button type="button" class="nav3d" data-act="le:fnadd" data-v="${id}" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">+ ${esc(FLOW_NODES[id])}</button>`).join('')}</div>` : '';
  const msg = le.msg ? `<span class="pill" style="background:${le.msg.ok ? 'rgba(61,214,140,.16)' : 'rgba(239,83,80,.18)'};color:${le.msg.ok ? '#3DD68C' : '#EF5350'}">${esc(le.msg.text)}</span>` : '';
  const shape = flowShape(g.W0, g.H0);
  return `<section class="card" style="flex:${phoneView ? '0 0 auto' : '1'};min-height:0;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><button type="button" class="nav3d" data-act="le:fback" style="height:32px;padding:0 12px;border-radius:10px;font-size:13px">‹ Zurück</button><span class="lbl">Energiefluss · Elemente anordnen${flowKey(ui) === 'start' ? ' (Startseite)' : ''}</span>${msg}<span class="k" style="margin-left:auto">${hasCustomFlow() ? 'Eigene Anordnung aktiv' : `Standard (${shape === 'wide' ? 'breit' : 'hoch'})`}${le.fdirty ? ' · nicht gespeichert' : ''}</span></div>
<div style="flex:1;min-height:0;overflow:auto"><div style="width:${g.W}px;height:${g.H}px;position:relative;border-radius:6px;background:var(--tile)"><div data-lfcanvas style="position:absolute;left:0;top:0;width:${g.W0}px;height:${g.H0}px;transform:scale(${g.k.toFixed(4)});transform-origin:0 0;${grid}">${flowGridHtml(ui.S || {}, g.W0, g.H0, le.fdraft)}<div style="position:absolute;inset:0">${hit}</div>${lineHits}<div style="position:absolute;inset:0;pointer-events:none"><div style="pointer-events:auto">${viaHandles}</div></div></div></div></div>
${lineBar}
${hiddenHtml}
<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="nav3d" data-act="le:fsave" style="height:38px;padding:0 18px;border-radius:11px;${le.fdirty ? 'outline:2px solid var(--accent)' : ''}">Speichern</button><button type="button" class="nav3d" data-act="le:freset" style="height:38px;padding:0 18px;border-radius:11px">Auf Standard zurücksetzen</button><span class="k">Elemente ziehen; Rand rechts, unten oder die Ecke ändert die Größe; über einem anderen Element kurz halten = Plätze tauschen. Die Leitungen folgen automatisch; über die Punkte an den Kanten legst du fest, an welcher Seite ein Element angeschlossen wird (nochmal tippen = automatisch).</span></div>
</section>`;
}

function flowFits(le, c, ignoreId) {
  if (c.x < 1 || c.y < 1 || c.w < 1 || c.h < 1 || c.x + c.w - 1 > FLOW_COLS || c.y + c.h - 1 > FLOW_ROWS) return false;
  return !le.fdraft.some((o) => o.id !== ignoreId && c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h);
}

async function putFlow(list, key = 'uebersicht') {
  const display = key === 'start' ? { flow_start: list } : { flow: list, flow_grid: 48 };
  const r = await fetch(window.__bedApi('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
  if (key === 'start') setCustomFlow(j.display?.flow_start, 48, 'start');
  else setCustomFlow(j.display?.flow, j.display?.flow_grid);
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
  if (id === 'flow') { le.mode = 'flow'; le.fkey = le.page === 'start' ? 'start' : 'uebersicht'; le.fdraft = null; le.sel = null; le.vsel = null; le.fdirty = false; draw(); return; }
  if (id === 'inner') { le.mode = 'inner'; le.ikey = d.v; le.idraft = null; le.idirty = false; draw(); return; }
  if (id === 'iback') { le.mode = null; le.idraft = null; draw(); return; }
  if (id === 'inrm') { le.idraft = le.idraft.filter((n) => n.id !== d.v); le.idirty = true; draw(); return; }
  if (id === 'inadd') {
    const def = innerInfo(le.ikey).def.find((n) => n.id === d.v) || { w: 6, h: 6 };
    let spot = null;
    for (let h = def.h; h >= 1 && !spot; h -= 1) {
      for (let w = def.w; w >= 1 && !spot; w -= 1) {
        for (let y = 1; y + h - 1 <= INNER_ROWS && !spot; y += 1) {
          for (let x = 1; x + w - 1 <= INNER_COLS && !spot; x += 1) if (innerFits(le, { x, y, w, h }, d.v)) spot = { id: d.v, x, y, w, h };
        }
      }
    }
    if (spot) { le.idraft.push(spot); le.idirty = true; } else le.msg = { ok: false, text: 'Kein freier Platz, erst ein Element verkleinern' };
    draw(); return;
  }
  if (id === 'isave') {
    if (!le.idraft.length) { le.msg = { ok: false, text: 'Mindestens ein Element muss sichtbar bleiben' }; draw(); return; }
    try { await putInner(le.ikey, le.idraft); le.idirty = false; le.msg = { ok: true, text: 'Gespeichert' }; } catch (e) { le.msg = { ok: false, text: String(e.message || e) }; }
    draw(); return;
  }
  if (id === 'ireset') {
    try { await putInner(le.ikey, []); le.idraft = null; le.idirty = false; le.msg = { ok: true, text: 'Standard wiederhergestellt' }; } catch (e) { le.msg = { ok: false, text: String(e.message || e) }; }
    draw(); return;
  }
  if (id === 'fback') { le.mode = null; le.fdraft = null; draw(); return; }
  if (id === 'fvia' || id === 'fpadd' || id === 'fpdel' || id === 'fvauto') {
    const n = le.fdraft.find((o) => o.id === le.sel);
    if (!n) { draw(); return; }
    const g = flowGeom(ui, ui.phoneView);
    const cw = g.W0 / FLOW_COLS, ch = g.H0 / FLOW_ROWS;
    const snap = (v) => Math.round(v * 2) / 2;
    const path = flowPaths(ui.S || {}, g.W0, g.H0, le.fdraft)[n.id] || [];
    if (id === 'fvia') {
      let pts = path.slice(1, -1).map(([x, y]) => [snap(x / cw), snap(y / ch)]);
      if (!pts.length && path.length > 1) { const a = path[0], b = path[path.length - 1]; pts = [[snap((a[0] + b[0]) / 2 / cw), snap((a[1] + b[1]) / 2 / ch)]]; }
      if (pts.length) { n.via = pts.slice(0, 8); le.vsel = 0; le.fdirty = true; }
    } else if (id === 'fpadd' && n.via && n.via.length < 8) {
      let k = 0, best = -1;
      for (let i = 1; i < path.length; i += 1) { const l = Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]); if (l > best) { best = l; k = i - 1; } }
      const a = path[k], b = path[k + 1];
      const np = [snap((a[0] + b[0]) / 2 / cw), snap((a[1] + b[1]) / 2 / ch)];
      const near = (p) => { let bi = 0, bd = Infinity; path.forEach((q, i) => { const dd = Math.abs(q[0] - p[0] * cw) + Math.abs(q[1] - p[1] * ch); if (dd < bd) { bd = dd; bi = i; } }); return bi; };
      let at = 0;
      n.via.forEach((p, i) => { if (near(p) <= k) at = i + 1; });
      n.via.splice(at, 0, np); le.vsel = at; le.fdirty = true;
    } else if (id === 'fpdel' && n.via) {
      n.via.splice(le.vsel != null && le.vsel < n.via.length ? le.vsel : n.via.length - 1, 1);
      if (!n.via.length) delete n.via;
      le.vsel = null; le.fdirty = true;
    } else if (id === 'fvauto') { delete n.via; le.vsel = null; le.fdirty = true; }
    draw(); return;
  }
  if (id === 'fsel') { le.sel = d.v; le.vsel = null; draw(); return; }
  if (id === 'fside') {
    const [nid, sd] = String(d.v).split(':');
    const n = le.fdraft.find((o) => o.id === nid);
    if (n) { if (n.side === sd) delete n.side; else n.side = sd; le.fdirty = true; }
    draw(); return;
  }
  if (id === 'fnrm') { le.fdraft = le.fdraft.filter((n) => n.id !== d.v); le.fdirty = true; draw(); return; }
  if (id === 'fnadd') {
    const def = FLOW_DEFAULT.tall.find((n) => n.id === d.v) || { w: 3, h: 3 };
    let spot = null;
    for (let h = def.h; h >= 1 && !spot; h -= 1) {
      for (let w = def.w; w >= 1 && !spot; w -= 1) {
        for (let y = 1; y + h - 1 <= FLOW_ROWS && !spot; y += 1) {
          for (let x = 1; x + w - 1 <= FLOW_COLS && !spot; x += 1) if (flowFits(le, { x, y, w, h }, d.v)) spot = { id: d.v, x, y, w, h };
        }
      }
    }
    if (spot) { le.fdraft.push(spot); le.fdirty = true; } else le.msg = { ok: false, text: 'Kein freier Platz, erst ein Element verkleinern' };
    draw(); return;
  }
  if (id === 'fsave') {
    try { await putFlow(le.fdraft, flowKey(ui)); le.fdirty = false; le.msg = { ok: true, text: 'Gespeichert' }; } catch (e) { le.msg = { ok: false, text: String(e.message || e) }; }
    draw(); return;
  }
  if (id === 'freset') {
    try { await putFlow([], flowKey(ui)); le.fdraft = null; le.fdirty = false; le.msg = { ok: true, text: 'Standard wiederhergestellt' }; } catch (e) { le.msg = { ok: false, text: String(e.message || e) }; }
    draw(); return;
  }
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
    const vp = e.target.closest('[data-lvp]');
    if (vp) {
      const le = state(ui);
      const [nid, ix] = vp.dataset.lvp.split(':');
      const i = Number(ix);
      const n = le.fdraft?.find((o) => o.id === nid);
      const canvas = vp.closest('[data-lfcanvas]');
      if (!n || !n.via || !canvas) return;
      const scale = canvas.getBoundingClientRect().width / canvas.offsetWidth || 1;
      const fg = flowGeom(ui, ui.phoneView);
      const step = { x: (fg.W0 / FLOW_COLS) * scale, y: (fg.H0 / FLOW_ROWS) * scale };
      const o = [...n.via[i]];
      const sx = e.clientX, sy = e.clientY;
      e.preventDefault();
      le.vsel = i;
      const move = (ev) => {
        const nx = Math.max(0, Math.min(FLOW_COLS, Math.round((o[0] + (ev.clientX - sx) / step.x) * 2) / 2));
        const ny = Math.max(0, Math.min(FLOW_ROWS, Math.round((o[1] + (ev.clientY - sy) / step.y) * 2) / 2));
        if (nx !== n.via[i][0] || ny !== n.via[i][1]) { n.via[i] = [nx, ny]; le.fdirty = true; draw(); }
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); draw(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      draw();
      return;
    }
    // Karten, Elemente und Flusselemente laufen über denselben Ziehen-und-Tauschen-Ablauf (beginDrag)
    const rz = e.target.closest('[data-rz]');
    const inn = e.target.closest('[data-lin]');
    if (inn && !e.target.closest('[data-act]')) {
      const le = state(ui);
      const canvas = inn.closest('[data-lincanvas]');
      if (!canvas || !le.idraft) return;
      const ig = innerGeom(le, ui.phoneView);
      beginDrag(e, { le, draw, list: le.idraft, id: inn.dataset.lin, canvas, cols: INNER_COLS, rows: INNER_ROWS, cw: ig.W0 / INNER_COLS, ch: ig.H0 / INNER_ROWS, rz: rz?.dataset.rz, dirty: () => { le.idirty = true; } });
      return;
    }
    const fn = e.target.closest('[data-lfn]');
    if (fn && !e.target.closest('[data-act]')) {
      const le = state(ui);
      const id = fn.dataset.lfn;
      if (le.sel !== id) { le.sel = id; le.vsel = null; }
      const canvas = fn.closest('[data-lfcanvas]');
      if (!canvas || !le.fdraft) return;
      const fg = flowGeom(ui, ui.phoneView);
      beginDrag(e, { le, draw, list: le.fdraft, id, canvas, cols: FLOW_COLS, rows: FLOW_ROWS, cw: fg.W0 / FLOW_COLS, ch: fg.H0 / FLOW_ROWS, rz: rz?.dataset.rz, dirty: () => { le.fdirty = true; } });
      return;
    }
    const card = e.target.closest('[data-lec]');
    if (!card || e.target.closest('[data-act]')) return;
    const le = state(ui);
    const canvas = card.closest('[data-lecanvas]');
    if (!canvas) return;
    const g = geom(le, ui.phoneView);
    beginDrag(e, { le, draw, list: le.draft, id: card.dataset.lec, canvas, cols: g.cols, rows: g.rows, cw: g.cw, ch: g.ch, rz: rz?.dataset.rz, dirty: () => { le.dirty = true; } });
  });
}

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Ziehen oder Größe ändern in einem Raster. o: {le, draw, list, id, canvas, cols, rows, cw, ch (px im Editor, ungedreht), rz ('r'|'b'|'c' = Größe), dirty}.
 *  Passt die Karte nicht (andere im Weg), gleitet sie an der Kante entlang. Hält man den Zeiger kurz über einer anderen Karte,
 *  tauschen beide ihre Plätze (Position und Größe); beim Loslassen über einer markierten Karte sofort. */
export function beginDrag(e, o) {
  const { le, list } = o;
  const c = list.find((x) => x.id === o.id);
  if (!c) return;
  e.preventDefault();
  const rect0 = o.canvas.getBoundingClientRect();
  const scale = rect0.width / o.canvas.offsetWidth || 1;
  const sw = o.cw * scale, sh = o.ch * scale; // Zelle in Bildschirm-px
  let orig = { x: c.x, y: c.y, w: c.w, h: c.h };
  let sx = e.clientX, sy = e.clientY;
  let slot = { ...orig };  // Platz, aus dem die Karte kam (für das Tauschen)
  let target = null, timer = null;
  const size = !!o.rz;
  le.drag = { id: o.id };
  le.swapId = null;
  const inside = (r) => r.x >= 1 && r.y >= 1 && r.w >= 1 && r.h >= 1 && r.x + r.w - 1 <= o.cols && r.y + r.h - 1 <= o.rows;
  const free = (r) => inside(r) && !list.some((q) => q.id !== o.id && overlap(r, q));
  const stopTimer = () => { if (timer) { clearTimeout(timer); timer = null; } };
  let still = { x: 0, y: 0 };
  const arm = (x, y) => { stopTimer(); still = { x, y }; timer = setTimeout(() => { timer = null; doSwap(); }, SWAP_MS); };
  const setTarget = (b, x, y) => {
    if ((b?.id || null) === (target?.id || null)) {
      // Nur "Halten" zählt: bewegt sich der Zeiger weiter, beginnt die Wartezeit von vorn (so löst Darüberziehen keinen Tausch aus)
      if (b && Math.hypot(x - still.x, y - still.y) > 6) arm(x, y);
      return;
    }
    stopTimer(); target = b; le.swapId = b ? b.id : null;
    if (b) arm(x, y);
    o.draw();
  };
  const doSwap = () => {
    if (!target) return;
    const cur = list.find((x) => x.id === o.id), b = list.find((x) => x.id === target.id);
    if (!cur || !b) return;
    const bRect = { x: b.x, y: b.y, w: b.w, h: b.h };
    Object.assign(b, slot);
    Object.assign(cur, bRect);
    orig = { ...bRect }; slot = { ...bRect }; sx = lastX; sy = lastY;
    target = null; le.swapId = null; stopTimer(); o.dirty(); o.draw();
  };
  let lastX = e.clientX, lastY = e.clientY;
  const move = (ev) => {
    lastX = ev.clientX; lastY = ev.clientY;
    const cur = list.find((x) => x.id === o.id);
    if (!cur) return;
    const dx = Math.round((ev.clientX - sx) / sw), dy = Math.round((ev.clientY - sy) / sh);
    let want;
    if (size) {
      want = { ...orig, w: o.rz === 'b' ? orig.w : Math.max(1, orig.w + dx), h: o.rz === 'r' ? orig.h : Math.max(1, orig.h + dy) };
      // Größer geht nur so weit, wie Platz ist: schrittweise zurück zur Ausgangsgröße
      while ((want.w !== orig.w || want.h !== orig.h) && !free(want)) {
        if (want.w !== orig.w) want.w += want.w > orig.w ? -1 : 1;
        if (want.h !== orig.h) want.h += want.h > orig.h ? -1 : 1;
      }
    } else {
      const full = { ...orig, x: Math.max(1, Math.min(o.cols - orig.w + 1, orig.x + dx)), y: Math.max(1, Math.min(o.rows - orig.h + 1, orig.y + dy)) };
      want = [full, { ...full, y: cur.y }, { ...full, x: cur.x }].find((r) => free(r)) || null;
      if (!free(full)) {
        const px = Math.floor((ev.clientX - o.canvas.getBoundingClientRect().left) / sw) + 1;
        const py = Math.floor((ev.clientY - o.canvas.getBoundingClientRect().top) / sh) + 1;
        const b = list.find((q) => q.id !== o.id && px >= q.x && px < q.x + q.w && py >= q.y && py < q.y + q.h);
        setTarget(b || null, ev.clientX, ev.clientY);
      } else setTarget(null, ev.clientX, ev.clientY);
    }
    if (want && (want.x !== cur.x || want.y !== cur.y || want.w !== cur.w || want.h !== cur.h)) { Object.assign(cur, want); o.dirty(); o.draw(); }
  };
  const up = () => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    if (target && timer) { stopTimer(); doSwap(); }
    stopTimer(); le.drag = null; le.swapId = null; o.draw();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  o.draw();
}
