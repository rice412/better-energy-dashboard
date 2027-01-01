// Bausteine fürs Anordnen: Ziehen und Tauschen (beginDrag), Raumdaten (roomsOf) und der Editor für die Elemente
// des Energieflusses (als Fenster über der Seite). Karten und Kartenelemente ordnet web/editmode.js direkt auf der Seite an.
// Gespeichert wird in settings.yaml (display.flow, display.flow_start). Der Server prüft alles noch einmal.
import { esc } from './util.js';
import { pagesHtml } from './karteneditor.js';
import { backupHtml } from './sicherung.js';
import { SUB, cardPx, setCameras, setDeviceRooms, setFireplaceRoom, setGateRooms } from './layout.js';
import { homeData, badgeItems } from './start.js';
import { FLOW_COLS, FLOW_DEFAULT, FLOW_NODES, FLOW_ROWS, flowPaths } from './flow.js';

const SWAP_MS = 380; // so lange ruhig über einer anderen Karte halten, dann tauschen beide die Plätze

export const roomsOf = (ui) => { const D = ui.S ? homeData(ui.S) : null; setFireplaceRoom(D?.fireplace?.room); setDeviceRooms(D?.devices); setGateRooms(D?.gates); setCameras(D?.cameras); if (D) badgeItems(D); return D?.rooms || []; };
const clone = (v) => JSON.parse(JSON.stringify(v));

function state(ui) {
  if (!ui.le) ui.le = { page: 'uebersicht', msg: null, drag: null };
  return ui.le;
}


/** Anfasser zum Ändern der Größe: rechte Kante, untere Kante und Ecke. attr = Name des data-Attributs mit der ID. */
function handles(attr, id) {
  const base = 'position:absolute;touch-action:none;z-index:2;';
  return `<span data-${attr}="${id}" data-rz="r" style="${base}right:-3px;top:14px;bottom:14px;width:10px;cursor:ew-resize"></span>`
    + `<span data-${attr}="${id}" data-rz="b" style="${base}bottom:-3px;left:14px;right:14px;height:10px;cursor:ns-resize"></span>`
    + `<span data-${attr}="${id}" data-rz="c" style="${base}right:0;bottom:0;width:22px;height:22px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 55%,var(--accent) 55%);border-bottom-right-radius:6px"></span>`;
}

/** Reiter „Layout“ in den Einstellungen: angeordnet wird jetzt direkt auf den Seiten. */
export function layoutEditorHtml(ui, phoneView) {
  return `<div style="flex:${phoneView ? '0 0 auto' : '1 1 0'};min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:14px"><section class="card" style="flex:none;display:flex;flex-direction:column;gap:12px;padding:22px">
<span class="lbl">Layout</span>
<b style="font-size:18px">Angeordnet wird direkt auf jeder Seite</b>
<ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px;font-size:14px;line-height:1.45;color:var(--soft)">
<li>Auf der Seite, die du ändern möchtest, etwa eine halbe Sekunde lang drücken.</li>
<li>Oben rechts auf <b>Bearbeiten</b> tippen.</li>
<li>Karten ziehen, an Rand oder Ecke die Größe ändern, über einer anderen Karte kurz halten tauscht beide. Das Kreuz blendet aus, <b>+ Karte</b> holt zurück.</li>
<li>Auf dem Tablet ordnet <b>Inhalt</b> auf einer Karte deren Elemente an, <b>Energiefluss</b> die Kästen und Leitungen im Energiefluss.</li>
<li>Mit <b>Fertig</b> speichern. Bearbeitet wird immer die Anordnung des Geräts, auf dem du gerade bist. Am Handy übernimmt <b>Vom Tablet</b> die Tablet-Anordnung als Ausgangspunkt.</li>
<li>Eigene Karten: im Bearbeitungsmodus <b>+ Karte</b>, dann <b>Neue Karte anlegen</b>. Kartentyp wählen und beliebige Entitäten aus Home Assistant darauf legen.</li>
</ol>
</section>${pagesHtml()}${backupHtml()}</div>`;
}

// --- Energiefluss: Kästen und Leitungen direkt auf der Karte (aus web/editmode.js) -------------
// ui.le hält Auswahl (sel, vsel), Entwurf (fdraft, dieselbe Liste wie in flow.js) und die Fläche der Karte (fgeom).

function flowGeom(ui) {
  const g = ui.le?.fgeom || { W0: 600, H0: 400 };
  return { W0: g.W0, H0: g.H0 };
}

/** Bedienelemente über dem Energiefluss einer Karte: Kästen ziehen, Anschlussseiten, Leitungen wählen, Knickpunkte. */
export function flowOverlayHtml(ui, W0, H0) {
  const le = state(ui);
  le.fgeom = { W0, H0 };
  const cw = W0 / FLOW_COLS, ch = H0 / FLOW_ROWS;
  const hit = le.fdraft.map((n) => {
    const act = (le.drag && le.drag.id === n.id) || le.sel === n.id || le.swapId === n.id;
    return `<div data-lfn="${n.id}" class="em-fn${act ? ' on' : ''}" style="left:${(n.x - 1) * cw}px;top:${(n.y - 1) * ch}px;width:${n.w * cw}px;height:${n.h * ch}px">
<span class="em-pname">${le.swapId === n.id ? '⇄ Tauschen' : esc(FLOW_NODES[n.id])}</span>
${n.id === 'haus' ? '' : `<button type="button" class="em-x em-px" data-act="le:fnrm" data-v="${n.id}" aria-label="${esc(FLOW_NODES[n.id])} ausblenden"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}
${[['t', 'oben'], ['b', 'unten'], ['l', 'links'], ['r', 'rechts']].map(([sd, word]) => `<button type="button" class="em-side em-side-${sd}${n.side === sd ? ' on' : ''}" data-act="le:fside" data-v="${n.id}:${sd}" aria-label="Leitung ${word} anschließen" aria-pressed="${n.side === sd}" title="Leitung hier anschließen (nochmal tippen = automatisch)"></button>`).join('')}
${handles('lfr', n.id)}</div>`;
  }).join('');
  const sel = le.fdraft.find((o) => o.id === le.sel && o.id !== 'haus');
  // Jede Leitung ist antippbar (breite, unsichtbare Fläche); die gewählte wird gestrichelt hervorgehoben
  const lp = flowPaths(ui.S || {}, W0, H0, le.fdraft);
  const lineHits = `<svg width="${W0}" height="${H0}" style="position:absolute;left:0;top:0;overflow:visible;fill:none;pointer-events:none">${Object.entries(lp).map(([id, pts]) => {
    const d = `M${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' L')}`;
    return `${le.sel === id ? `<path d="${d}" stroke="var(--accent)" stroke-width="3" stroke-dasharray="6 5" opacity=".9"/>` : ''}<path d="${d}" data-act="le:fsel" data-v="${id}" stroke="rgba(0,0,0,0.001)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round" style="pointer-events:stroke;cursor:pointer"><title>${esc(FLOW_NODES[id])}: Leitung wählen</title></path>`;
  }).join('')}</svg>`;
  const viaHandles = sel && sel.via ? sel.via.map((p, i) => `<div data-lvp="${sel.id}:${i}" class="em-via${le.vsel === i ? ' on' : ''}" style="left:${p[0] * cw - 9}px;top:${p[1] * ch - 9}px"></div>`).join('') : '';
  return `<div data-lfcanvas class="em-fcanvas" style="width:${W0}px;height:${H0}px">${hit}${lineHits}${viaHandles}</div>`;
}

/** Werkzeuge für die gewählte Leitung (in der Leiste des Bearbeitens). */
export function flowLineTools(ui) {
  const le = ui.le;
  const sel = le?.fdraft?.find((o) => o.id === le.sel && o.id !== 'haus');
  if (!sel) return '<span class="k">Kasten oder Leitung antippen, um die Leitung selbst zu führen</span>';
  const b = (act, label) => `<button type="button" class="nav3d em-b" data-act="le:${act}">${label}</button>`;
  return `<span class="k">Leitung ${esc(FLOW_NODES[sel.id])}:</span>${sel.via ? `${b('fpadd', '+ Punkt')}${b('fpdel', 'Punkt entfernen')}${b('fvauto', 'Automatisch')}<span class="k">Grüne Punkte ziehen</span>` : `${b('fvia', 'Leitung selbst führen')}<span class="k">wird automatisch geführt</span>`}`;
}

/** Ausgeblendete Kästen des Energieflusses. */
export const flowHidden = (ui) => { const used = new Set((ui.le?.fdraft || []).map((n) => n.id)); return Object.entries(FLOW_NODES).filter(([id]) => !used.has(id)); };

function flowFits(le, c, ignoreId) {
  if (c.x < 1 || c.y < 1 || c.w < 1 || c.h < 1 || c.x + c.w - 1 > FLOW_COLS || c.y + c.h - 1 > FLOW_ROWS) return false;
  return !le.fdraft.some((o) => o.id !== ignoreId && c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h);
}

export async function layoutAction(ui, id, d, draw) {
  const le = state(ui);
  le.msg = null;
  if (!le.fdraft) { draw(); return; }
  if (id === 'fvia' || id === 'fpadd' || id === 'fpdel' || id === 'fvauto') {
    const n = le.fdraft.find((o) => o.id === le.sel);
    if (!n) { draw(); return; }
    const g = flowGeom(ui);
    const cw = g.W0 / FLOW_COLS, ch = g.H0 / FLOW_ROWS;
    const snap = (v) => Math.round(v * 2) / 2;
    const path = flowPaths(ui.S || {}, g.W0, g.H0, le.fdraft)[n.id] || [];
    if (id === 'fvia') {
      let pts = path.slice(1, -1).map(([x, y]) => [snap(x / cw), snap(y / ch)]);
      if (!pts.length && path.length > 1) { const a = path[0], b = path[path.length - 1]; pts = [[snap((a[0] + b[0]) / 2 / cw), snap((a[1] + b[1]) / 2 / ch)]]; }
      if (pts.length) { n.via = pts.slice(0, 8); le.vsel = 0; }
    } else if (id === 'fpadd' && n.via && n.via.length < 8) {
      let k = 0, best = -1;
      for (let i = 1; i < path.length; i += 1) { const l = Math.abs(path[i][0] - path[i - 1][0]) + Math.abs(path[i][1] - path[i - 1][1]); if (l > best) { best = l; k = i - 1; } }
      const a = path[k], b = path[k + 1];
      const np = [snap((a[0] + b[0]) / 2 / cw), snap((a[1] + b[1]) / 2 / ch)];
      const near = (p) => { let bi = 0, bd = Infinity; path.forEach((q, i) => { const dd = Math.abs(q[0] - p[0] * cw) + Math.abs(q[1] - p[1] * ch); if (dd < bd) { bd = dd; bi = i; } }); return bi; };
      let at = 0;
      n.via.forEach((p, i) => { if (near(p) <= k) at = i + 1; });
      n.via.splice(at, 0, np); le.vsel = at;
    } else if (id === 'fpdel' && n.via) {
      n.via.splice(le.vsel != null && le.vsel < n.via.length ? le.vsel : n.via.length - 1, 1);
      if (!n.via.length) delete n.via;
      le.vsel = null;
    } else if (id === 'fvauto') { delete n.via; le.vsel = null; }
    draw(); return;
  }
  if (id === 'fsel') { le.sel = d.v; le.vsel = null; draw(); return; }
  if (id === 'fside') {
    const [nid, sd] = String(d.v).split(':');
    const n = le.fdraft.find((o) => o.id === nid);
    if (n) { if (n.side === sd) delete n.side; else n.side = sd; }
    draw(); return;
  }
  if (id === 'fnrm') {   // an Ort und Stelle entfernen: flow.js zeigt auf dieselbe Liste
    const i = le.fdraft.findIndex((n) => n.id === d.v);
    if (i >= 0 && d.v !== 'haus') { le.fdraft.splice(i, 1); if (le.sel === d.v) le.sel = null; }
    draw(); return;
  }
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
    if (spot) { le.fdraft.push(spot); } else le.msg = { ok: false, text: 'Kein freier Platz, erst ein Element verkleinern' };
    draw(); return;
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
      const fg = flowGeom(ui);
      const step = { x: (fg.W0 / FLOW_COLS) * scale, y: (fg.H0 / FLOW_ROWS) * scale };
      const o = [...n.via[i]];
      const sx = e.clientX, sy = e.clientY;
      e.preventDefault();
      le.vsel = i;
      const move = (ev) => {
        const nx = Math.max(0, Math.min(FLOW_COLS, Math.round((o[0] + (ev.clientX - sx) / step.x) * 2) / 2));
        const ny = Math.max(0, Math.min(FLOW_ROWS, Math.round((o[1] + (ev.clientY - sy) / step.y) * 2) / 2));
        if (nx !== n.via[i][0] || ny !== n.via[i][1]) { n.via[i] = [nx, ny]; draw(); }
      };
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); draw(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      draw();
      return;
    }
    // Karten, Elemente und Flusselemente laufen über denselben Ziehen-und-Tauschen-Ablauf (beginDrag)
    const rz = e.target.closest('[data-rz]');
    const fn = e.target.closest('[data-lfn]');
    if (fn && !e.target.closest('[data-act]')) {
      const le = state(ui);
      const id = fn.dataset.lfn;
      if (le.sel !== id) { le.sel = id; le.vsel = null; }
      const canvas = fn.closest('[data-lfcanvas]');
      if (!canvas || !le.fdraft) return;
      const fg = flowGeom(ui);
      beginDrag(e, { le, draw, list: le.fdraft, id, canvas, cols: FLOW_COLS, rows: FLOW_ROWS, cw: fg.W0 / FLOW_COLS, ch: fg.H0 / FLOW_ROWS, rz: rz?.dataset.rz, dirty: () => {} });
      return;
    }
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
