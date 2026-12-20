import { esc } from './util.js';
import { ico, card } from './start.js';
import { innerGrid } from './inner.js';

// Garagentor: Karte auf der Raumseite mit animiertem Tor. Das Tor läuft in Home Assistant, hier wird nur angezeigt und bedient.
// Öffnen (auch Lüften und Halb) braucht einen zweiten Tipp innerhalb von 5 Sekunden, Schließen und Stopp gehen sofort.

const TRAVEL_S = 16;        // ungefähre Laufzeit des Tors, nur für die Animation, wenn Home Assistant keine Zwischenposition meldet
const CONFIRM_MS = 5000;
const OPENING = new Set(['open', 'vent', 'half']);
const moving = new Map();   // id -> { state, t0, from }, damit die Animation bei jedem Neuzeichnen weiterläuft statt neu zu starten

const LABEL = { open: 'Offen', closed: 'Geschlossen', opening: 'Öffnet …', closing: 'Schließt …', unknown: 'Unbekannt' };

function status(g) {
  if (!g.available) return { text: 'Nicht erreichbar', cls: '' };
  const t = LABEL[g.state] || LABEL.unknown;
  if (g.state === 'open') return { text: g.pos != null && g.pos < 100 ? `Offen · ${g.pos} %` : t, cls: 'warn' };
  if (g.state === 'closed') return { text: t, cls: 'ok' };
  return { text: g.pos != null && g.pos > 0 && g.pos < 100 ? `${t} ${g.pos} %` : t, cls: 'warn' };
}

/** Anzeigeposition (0 zu … 100 offen) und Bewegung für die Animation. */
function motion(g) {
  const going = g.state === 'opening' || g.state === 'closing';
  const to = g.state === 'opening' ? 100 : g.state === 'closing' ? 0 : null;
  const base = g.pos ?? (g.state === 'open' ? 100 : 0);
  if (!going) { moving.delete(g.id); return { from: base, to: base, dur: 0, delay: 0 }; }
  const mid = g.pos != null && g.pos > 0 && g.pos < 100;
  if (mid) { moving.delete(g.id); return { from: g.pos, to, dur: (Math.abs(to - g.pos) / 100) * TRAVEL_S, delay: 0 }; }
  let m = moving.get(g.id);
  if (!m || m.state !== g.state) { m = { state: g.state, t0: Date.now(), from: base }; moving.set(g.id, m); }
  const dur = (Math.abs(to - m.from) / 100) * TRAVEL_S;
  return { from: m.from, to, dur, delay: -Math.min(dur, (Date.now() - m.t0) / 1000) };
}

function art(g) {
  const mo = motion(g);
  const going = mo.dur > 0;
  const openPct = going ? (mo.from + mo.to) / 2 : mo.from;
  const panels = Array.from({ length: 6 }, (_, i) => {
    const y = 56 + i * 30;
    return `<rect x="72" y="${y}" width="256" height="29" rx="2" fill="url(#gt-pn)" stroke="#0b1220" stroke-opacity=".55"/>`
      + (i === 0 ? [0, 1, 2, 3].map((k) => `<rect x="${92 + k * 58}" y="${y + 7}" width="44" height="15" rx="2" fill="#0d1726" stroke="#7aa2d6" stroke-opacity=".35"/>`).join('') : `<path d="M80 ${y + 14.5}H320" stroke="#fff" stroke-opacity=".07"/>`);
  }).join('');
  const anim = going ? `animation:gt-move ${mo.dur.toFixed(2)}s linear ${mo.delay.toFixed(2)}s forwards;` : '';
  const glow = Math.max(0, Math.min(1, openPct / 40));
  return `<svg class="gt-svg" viewBox="0 0 400 270" role="img" aria-label="Garagentor: ${esc(status(g).text)}">
<defs>
<linearGradient id="gt-pn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4a63"/><stop offset="1" stop-color="#2a384e"/></linearGradient>
<linearGradient id="gt-in" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0f18"/><stop offset="1" stop-color="#1b2433"/></linearGradient>
<linearGradient id="gt-gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F5B73B" stop-opacity=".0"/><stop offset="1" stop-color="#F5B73B" stop-opacity=".55"/></linearGradient>
<clipPath id="gt-op"><rect x="72" y="56" width="256" height="180"/></clipPath>
</defs>
<rect x="0" y="236" width="400" height="34" fill="#141b27"/><path d="M0 236H400" stroke="#fff" stroke-opacity=".08"/>
<path d="M120 270L146 236H254L280 270Z" fill="#1a2332"/>
<rect x="40" y="18" width="320" height="218" rx="6" fill="#18212f" stroke="#fff" stroke-opacity=".08"/>
<path d="M40 18L200 0L360 18" fill="#1d2838" stroke="#fff" stroke-opacity=".08"/>
<rect x="72" y="56" width="256" height="180" fill="url(#gt-in)"/>
<rect x="72" y="56" width="256" height="180" fill="url(#gt-gl)" opacity="${glow.toFixed(2)}"/>
<path d="M92 236L120 200H280L308 236" fill="none" stroke="#fff" stroke-opacity=".05"/>
<g clip-path="url(#gt-op)"><g class="gt-door" style="--f:${mo.from.toFixed(1)};--t:${mo.to.toFixed(1)};transform:translateY(calc(${mo.from.toFixed(1)} * -1.8px));${anim}">${panels}</g></g>
<rect x="68" y="52" width="264" height="188" rx="3" fill="none" stroke="#9fb3d1" stroke-opacity=".5" stroke-width="4"/>
<g class="gt-lamp${going ? ' on' : ''}"><rect x="188" y="28" width="24" height="14" rx="5" fill="#2b3547" stroke="#fff" stroke-opacity=".15"/><circle cx="200" cy="35" r="4.5" fill="${going ? '#F5B73B' : '#4b5870'}"/></g>
</svg>`;
}

function controls(g, ui) {
  const conf = ui.gtConfirm && ui.gtConfirm.id === g.id && Date.now() - ui.gtConfirm.at < CONFIRM_MS ? ui.gtConfirm.op : null;
  const btn = (op, label, icon, cls = '') => {
    const ask = OPENING.has(op) && conf === op;
    return `<button class="nav3d gt-b${cls}${ask ? ' ask' : ''}" data-act="gt:${op}" data-id="${esc(g.id)}" ${g.available ? '' : 'disabled'}>${ico(icon, 16)}<span>${ask ? 'Wirklich? Nochmal tippen' : esc(label)}</span></button>`;
  };
  const going = g.state === 'opening' || g.state === 'closing';
  const main = [
    g.state !== 'open' && g.state !== 'opening' ? btn('open', 'Öffnen', 'up') : '',
    g.state !== 'closed' && g.state !== 'closing' ? btn('close', 'Schließen', 'down') : '',
    going && g.can?.stop ? btn('stop', 'Stopp', 'stop', ' stop') : '',
  ].join('');
  const extra = (g.extras || []).map((x) => btn(x.op, x.label, x.op === 'vent' ? 'wind' : 'half', ' sub')).join('');
  return `<div class="gt-bs">${main}</div>${extra ? `<div class="gt-bs">${extra}</div>` : ''}`;
}

/** Karte „Garagentor“ für die Raumseite. Leer, wenn der Raum kein Tor hat. */
export function torCard(D, room, ui, ctx = {}) {
  const gates = (D.gates || []).filter((g) => g.room === room.slug);
  if (!gates.length) return '';
  const err = ui?.gtErr && Date.now() - ui.gtErr.at < 8000 ? `<div class="rm-err" role="alert">${esc(ui.gtErr.text)}</div>` : '';
  const one = gates.length === 1;
  const body = gates.map((g) => {
    const st = status(g);
    const parts = {
      kopf: `<div class="rm-h"><span class="rm-hi">${ico('garage', 18)}</span><span class="lbl" style="font-size:12px">${esc(one ? 'Garagentor' : g.name)}</span><span class="rm-chip ${st.cls}" style="margin-left:auto">${esc(st.text)}</span></div>`,
      bild: `<div class="gt-art">${art(g)}</div>`,
      steuerung: `<div class="gt-ctl">${controls(g, ui || {})}</div>${err}`,
    };
    return { parts, g };
  });
  const { parts, g } = body[0]; // eine Karte zeigt das erste Tor; weitere Tore im selben Raum folgen darunter
  const own = innerGrid(`raum-${room.slug}.tor`, parts, ctx);
  const rest = body.slice(1).map((b) => `${b.parts.kopf}${b.parts.bild}${b.parts.steuerung}`).join('');
  return card('rm-card', own || `${parts.kopf}${parts.bild}${parts.steuerung}${rest}`, 'display:flex;flex-direction:column;gap:8px;padding:12px 16px;overflow-y:auto');
}

/** Tor bedienen. Öffnen braucht eine Bestätigung durch zweiten Tipp. */
export function gateAction(ui, D, op, ds, draw) {
  const g = (D.gates || []).find((x) => x.id === ds.id);
  if (!g || !['open', 'close', 'stop', 'vent', 'half'].includes(op)) return;
  if (OPENING.has(op)) {
    const c = ui.gtConfirm;
    if (!c || c.id !== g.id || c.op !== op || Date.now() - c.at >= CONFIRM_MS) { ui.gtConfirm = { id: g.id, op, at: Date.now() }; setTimeout(draw, CONFIRM_MS + 100); return; }
    ui.gtConfirm = null;
  }
  const before = JSON.parse(JSON.stringify(g));
  if (op === 'open' || op === 'vent' || op === 'half') g.state = 'opening';
  else if (op === 'close') g.state = 'closing';
  if (D.demo) return;
  ui.gtErr = null;
  fetch(ui.api('api/home/gate'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: g.id, op }) })
    .then(async (r) => { if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`); } })
    .catch((e) => { Object.assign(g, before); ui.gtErr = { text: String(e.message || e), at: Date.now() }; setTimeout(draw, 8100); draw(); });
}
