import { esc, fmt } from './util.js';
import { gearButton, openLabels } from './labels.js';

// Statistik-Popup für Sensoren: Verlauf mit wählbarem Zeitraum (24 Stunden bis 1 Jahr) und Kennzahlen.
// Messwerte als Linie mit Band (Minimum bis Maximum), Zählerstände als Balken (Verbrauch je Abschnitt),
// Ein/Aus- und Textwerte als Zeitleiste. Mehrere Sensoren mit derselben Einheit teilen sich ein Diagramm.

const RANGES = [['24h', '24 Std'], ['7d', '7 Tage'], ['30d', '30 Tage'], ['1y', '1 Jahr']];
const COLORS = ['#5AA9FF', '#F5B73B', '#3DD68C', '#FF7A59', '#A78BFA', '#2DD4BF'];
const PERIOD = { hour: 'Stunde', day: 'Tag', month: 'Monat' };
const BIN = {   // Anzeige von Ein/Aus je Geräteklasse: [an, aus]
  window: ['Offen', 'Zu'], door: ['Offen', 'Zu'], garage_door: ['Offen', 'Zu'], opening: ['Offen', 'Zu'],
  motion: ['Bewegung', 'Ruhe'], occupancy: ['Belegt', 'Frei'], presence: ['Anwesend', 'Weg'], moisture: ['Nass', 'Trocken'],
  battery: ['Schwach', 'Ok'], plug: ['Eingesteckt', 'Nicht eingesteckt'], battery_charging: ['Lädt', 'Lädt nicht'], problem: ['Problem', 'Ok'],
};
const W = 600, H = 200;   // Zeichenfläche, wird auf die Breite gestreckt; Beschriftung liegt als HTML darüber

let ui = null, box = null, req = 0;
let ids = [], title = '', data = null, err = '', range = '24h';
let hover = null;   // { g: Gruppe, t: Zeit } für die Anzeige des Werts unter dem Finger

try { range = localStorage.getItem('bed.snrange') || '24h'; } catch { /* egal */ }

const svg = (d) => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** Nachkommastellen nach Größe der Werte, damit 0,35 kW nicht als 0 und 1834 W nicht als 1.834,27 erscheint. */
function digits(vals, unit) {
  const span = Math.max(...vals.map(Math.abs), 0);
  if (unit === '%' || span >= 100) return 0;
  return span >= 10 ? 1 : 2;
}
const show = (v, d, unit) => (v == null ? '–' : `${fmt(v, d)}${unit ? ` ${unit}` : ''}`);

function binLabel(s, state) {
  if (state === 'unavailable' || state === 'unknown') return 'Nicht verfügbar';
  if (!s.id.startsWith('binary_sensor.')) return state;
  const l = BIN[s.device_class] || ['An', 'Aus'];
  return state === 'on' ? l[0] : state === 'off' ? l[1] : state;
}

function when(t, rng) {
  const d = new Date(t);
  const hm = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (rng === '24h') return `${hm} Uhr`;
  if (rng === '1y') return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}, ${hm}`;
}

/** Beschriftung eines Balkens nach seiner Länge (Stunde, Tag, Monat). */
function barWhen(t, period) {
  const d = new Date(t);
  if (period === 'hour') return `${String(d.getHours()).padStart(2, '0')}–${String((d.getHours() + 1) % 24).padStart(2, '0')} Uhr`;
  if (period === 'month') return d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}

function dur(ms) {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} Min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} Std${m % 60 ? ` ${m % 60} Min` : ''}`;
  return `${Math.round(h / 24)} Tage`;
}

/** Beschriftung der Zeitachse: Zeitpunkte, die zum Zeitraum passen (volle 6 Stunden, Tage, Monate). */
function ticks(start, end, rng) {
  const out = [];
  const d = new Date(start);
  if (rng === '24h') { d.setMinutes(0, 0, 0); d.setHours(Math.ceil(d.getHours() / 6) * 6); for (; d < end; d.setHours(d.getHours() + 6)) out.push([+d, `${String(d.getHours()).padStart(2, '0')}:00`]); }
  else if (rng === '7d') { d.setHours(24, 0, 0, 0); for (; d < end; d.setDate(d.getDate() + 1)) out.push([+d, d.toLocaleDateString('de-DE', { weekday: 'short' })]); }
  else if (rng === '30d') { d.setHours(24, 0, 0, 0); for (; d < end; d.setDate(d.getDate() + 1)) if ((d.getDate() - 1) % 7 === 0) out.push([+d, `${d.getDate()}.${d.getMonth() + 1}.`]); }
  else { d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() + 1); for (; d < end; d.setMonth(d.getMonth() + 1)) if (d.getMonth() % 2 === 0) out.push([+d, d.toLocaleDateString('de-DE', { month: 'short' })]); }
  return out;
}

export function openSensor(appUi, list, t = '') {
  ui = appUi;
  closeSensor();
  ids = list.filter(Boolean);
  if (!ids.length) return;
  title = t;
  box = document.createElement('div');
  box.className = 'cv-back';
  box.innerHTML = `<div class="cv-pop card sn-pop" role="dialog" aria-modal="true" aria-label="Verlauf"><div class="sn-body"></div></div>`;
  document.getElementById('stage').appendChild(box);
  box.addEventListener('click', onClick);
  box.addEventListener('pointermove', onMove);
  box.addEventListener('pointerdown', onMove);
  box.addEventListener('pointerleave', () => { if (hover) { hover = null; paint(); } });
  load();
}

export function closeSensor() {
  box?.remove();
  box = null; data = null; err = ''; hover = null; req++;
}

/** Statistik-Popup für die Sensoren hinter einer Einstellung (z. B. "pv_power"), sofern welche hinterlegt sind. */
export function sensorKeys(S, ...keys) {
  return keys.flatMap((k) => S?.sensor_ids?.[k] || []);
}

async function load() {
  const my = ++req;
  data = null; err = ''; hover = null;
  paint();
  if (ui.S?.home?.demo || ids.some((i) => i.startsWith('demo') || i.includes('.demo_'))) { err = 'In der Vorschau mit Beispieldaten gibt es keinen Verlauf.'; paint(); return; }
  try {
    const r = await fetch(ui.api(`api/sensor/history?ids=${encodeURIComponent(ids.join(','))}&range=${range}`));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
    const d = await r.json();
    if (my === req) { data = d; paint(); }
  } catch (e) {
    if (my === req) { err = `Verlauf nicht lesbar: ${e.message || e}`; paint(); }
  }
}

function onClick(e) {
  if (e.target === box) { closeSensor(); return; }
  const b = e.target.closest('[data-sn]');
  if (!b) return;
  if (b.dataset.sn === 'exit') closeSensor();
  else if (b.dataset.sn === 'labels') openLabels(ui, ids[0], data?.series?.[0]?.name || title || ids[0]);
  else if (b.dataset.sn === 'range' && b.dataset.val !== range) {
    range = b.dataset.val;
    try { localStorage.setItem('bed.snrange', range); } catch { /* egal */ }
    load();
  }
}

function onMove(e) {
  const el = e.target.closest?.('.sn-plot');
  if (!el || !data) return;
  const r = el.getBoundingClientRect();
  const t = data.start + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (data.end - data.start);
  hover = { g: Number(el.dataset.g), t };
  paint();
}

/** Gruppen: gleiche Einheit und gleiche Art in ein Diagramm, Zeitleisten je Sensor einzeln. */
function groups(series) {
  const out = [];
  series.forEach((s, i) => {
    s.color = COLORS[i % COLORS.length];
    const key = s.kind === 'state' ? `state:${s.id}` : `${s.kind}:${s.unit}`;
    const g = out.find((x) => x.key === key);
    if (g) g.series.push(s); else out.push({ key, kind: s.kind, unit: s.unit, series: [s] });
  });
  return out;
}

function head() {
  const s = data?.series || [];
  const name = title || (s.length === 1 ? s[0].name : 'Verlauf');
  const sub = s.length === 1 && title && s[0].name !== title ? s[0].name : s.length > 1 ? `${s.length} Sensoren` : 'Sensor';
  let big = '';
  if (s.length === 1) {
    const x = s[0];
    big = x.kind === 'state' ? binLabel(x, x.now) : num(x.now) == null ? binLabel(x, x.now) : show(num(x.now), digits([num(x.now)], x.unit), x.unit);
  }
  const tabs = RANGES.map(([v, l]) => `<button class="nav3d" data-sn="range" data-val="${v}" aria-pressed="${v === range}">${l}</button>`).join('');
  return `<div class="cv-head"><button class="nav3d cv-x" data-sn="exit" aria-label="Fenster schließen">${svg('M6 6l12 12M18 6L6 18')}</button><span class="cv-title"><span class="k">${esc(sub)}</span><b>${esc(name)}</b></span>${big ? `<b class="num sn-now">${esc(big)}</b>` : ''}${ids.length === 1 ? gearButton('data-sn="labels"') : ''}</div>
<div class="sn-tabs" role="group" aria-label="Zeitraum">${tabs}</div>`;
}

function paint() {
  if (!box) return;
  let body;
  if (err) body = `<div class="sn-msg">${esc(err)}</div>`;
  else if (!data) body = '<div class="sn-msg">Lädt …</div>';
  else body = groups(data.series).map((g, i) => (g.kind === 'state' ? timeline(g, i) : g.kind === 'bars' ? barChart(g, i) : lineChart(g, i))).join('');
  box.querySelector('.sn-body').innerHTML = head() + body;
}

// --- Linie mit Band ---------------------------------------------------------------------

function scaleY(vals) {
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

function axis(lo, hi, d, unit) {
  return [0, 0.5, 1].map((f) => `<span class="sn-y" style="top:${(1 - f) * 100}%">${fmt(lo + (hi - lo) * f, d)}${f === 1 && unit ? ` ${esc(unit)}` : ''}</span>`).join('');
}

function xAxis() {
  return `<div class="sn-x">${ticks(data.start, data.end, range).map(([t, l]) => `<span style="left:${((t - data.start) / (data.end - data.start)) * 100}%">${l}</span>`).join('')}</div>`;
}

function legend(g) {
  return g.series.length > 1 ? `<div class="sn-leg">${g.series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>` : '';
}

function lineChart(g, gi) {
  const all = g.series.flatMap((s) => (s.points || []).flatMap((p) => [p[2] ?? p[1], p[3] ?? p[1]])).filter((v) => v != null);
  if (!all.length) return empty(g);
  const [lo, hi] = scaleY(all);
  const d = digits(all, g.unit);
  const X = (t) => ((t - data.start) / (data.end - data.start)) * W;
  const Y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const paths = g.series.map((s) => {
    const p = s.points || [];
    if (!p.length) return '';
    const line = p.map((q, i) => `${i ? 'L' : 'M'}${X(q[0]).toFixed(1)} ${Y(q[1]).toFixed(1)}`).join('');
    const band = `M${p.map((q) => `${X(q[0]).toFixed(1)} ${Y(q[3] ?? q[1]).toFixed(1)}`).join('L')}L${[...p].reverse().map((q) => `${X(q[0]).toFixed(1)} ${Y(q[2] ?? q[1]).toFixed(1)}`).join('L')}Z`;
    return `<path d="${band}" fill="${s.color}" opacity="${g.series.length > 1 ? 0.1 : 0.18}"/><path d="${line}" fill="none" stroke="${s.color}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  }).join('');
  const grid = [0.25, 0.5, 0.75].map((f) => `<path d="M0 ${H * f}H${W}" stroke="currentColor" opacity=".08" vector-effect="non-scaling-stroke"/>`).join('');
  // Wert unter dem Finger
  let tip = '', cross = '';
  if (hover && hover.g === gi) {
    const rows = g.series.map((s) => {
      const p = (s.points || []).reduce((b, q) => (Math.abs(q[0] - hover.t) < Math.abs((b?.[0] ?? Infinity) - hover.t) ? q : b), null);
      return p ? { s, p } : null;
    }).filter(Boolean);
    if (rows.length) {
      const t = rows[0].p[0];
      const x = (X(t) / W) * 100;
      cross = `<i class="sn-cross" style="left:${x}%"></i>`;
      tip = `<div class="sn-tip" style="left:${Math.max(14, Math.min(86, x))}%"><span class="k">${when(t, range)}</span>${rows.map(({ s, p }) => `<b style="color:${s.color}">${show(p[1], d, g.unit)}</b>${p[2] != null && p[3] != null && p[2] !== p[3] ? `<span class="k">${fmt(p[2], d)} – ${fmt(p[3], d)}</span>` : ''}`).join('')}</div>`;
    }
  }
  const stats = g.series.length === 1 ? lineStats(g.series[0], d, g.unit) : '';
  return `<div class="sn-chart">${legend(g)}<div class="sn-plot" data-g="${gi}" role="img" aria-label="Verlauf ${esc(g.series.map((s) => s.name).join(', '))}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${paths}</svg>${axis(lo, hi, d, g.unit)}${cross}${tip}</div>${xAxis()}</div>${stats}`;
}

function lineStats(s, d, unit) {
  const p = s.points || [];
  if (!p.length) return '';
  let mn = p[0], mx = p[0], sum = 0;
  p.forEach((q) => { if ((q[2] ?? q[1]) < (mn[2] ?? mn[1])) mn = q; if ((q[3] ?? q[1]) > (mx[3] ?? mx[1])) mx = q; sum += q[1]; });
  const first = p[0][1], last = p[p.length - 1][1];
  const diff = Number((last - first).toFixed(d));
  const tile = (k, v, sub = '') => `<div class="tile"><span class="k">${k}</span><b class="num">${v}</b><span class="k">${sub || '&nbsp;'}</span></div>`;
  return `<div class="sn-stats">${tile('Minimum', show(mn[2] ?? mn[1], d, unit), when(mn[0], range))}${tile('Durchschnitt', show(sum / p.length, d, unit))}${tile('Maximum', show(mx[3] ?? mx[1], d, unit), when(mx[0], range))}${tile('Veränderung', diff === 0 ? `±0${unit ? ` ${unit}` : ''}` : `${diff > 0 ? '+' : ''}${show(diff, d, unit)}`, 'erster zu letztem Wert')}</div>`;
}

// --- Balken (Zählerstände) -------------------------------------------------------------------

function barChart(g, gi) {
  const s = g.series[0];   // Balken mehrerer Zähler nebeneinander wären unlesbar, daher je Zähler ein Diagramm
  if (g.series.length > 1) return g.series.map((x) => barChart({ ...g, series: [x] }, gi)).join('');
  const b = (s.bars || []).filter((q) => q[1] != null);
  if (!b.length) return empty(g);
  const vals = b.map((q) => q[1]);
  const hi = Math.max(...vals, 0) * 1.08 || 1, lo = Math.min(0, ...vals);
  const d = digits(vals, g.unit);
  const n = b.length;
  const slot = W / n;
  const Y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const hit = hover && hover.g === gi ? Math.max(0, Math.min(n - 1, Math.floor(((hover.t - data.start) / (data.end - data.start)) * n))) : -1;
  const w = Math.min(slot * 0.72, 60);
  const rects = b.map((q, i) => {
    const y = Y(Math.max(0, q[1])), y0 = Y(Math.min(0, q[1]));
    return `<rect x="${(i * slot + (slot - w) / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(1, y0 - y).toFixed(1)}" rx="2" fill="${s.color}" opacity="${hit === -1 || hit === i ? 0.9 : 0.4}"/>`;
  }).join('');
  // Beschriftung unter den Balken: jede, jede 6. Stunde oder jeder 5. Tag, damit nichts überlappt
  const every = s.period === 'hour' ? 6 : n > 14 ? 5 : 1;
  const lab = (t) => { const d0 = new Date(t); return s.period === 'hour' ? `${String(d0.getHours()).padStart(2, '0')}:00` : s.period === 'month' ? d0.toLocaleDateString('de-DE', { month: 'short' }) : n > 14 ? `${d0.getDate()}.${d0.getMonth() + 1}.` : d0.toLocaleDateString('de-DE', { weekday: 'short' }); };
  const xl = `<div class="sn-x">${b.map((q, i) => (i % every === 0 ? `<span style="left:${((i + 0.5) / n) * 100}%">${lab(q[0])}</span>` : '')).join('')}</div>`;
  let tip = '';
  if (hit >= 0) {
    const q = b[hit];
    const x = Math.max(14, Math.min(86, ((hit + 0.5) / n) * 100));
    tip = `<div class="sn-tip" style="left:${x}%"><span class="k">${barWhen(q[0], s.period)}</span><b style="color:${s.color}">${show(q[1], d, g.unit)}</b></div>`;
  }
  const sum = vals.reduce((a, c) => a + c, 0);
  const mxI = vals.indexOf(Math.max(...vals));
  const per = PERIOD[s.period] || 'Abschnitt';
  const tile = (k, v, sub = '') => `<div class="tile"><span class="k">${k}</span><b class="num">${v}</b><span class="k">${sub || '&nbsp;'}</span></div>`;
  const stats = `<div class="sn-stats three">${tile('Summe', show(sum, d, g.unit), `${n} × ${per}`)}${tile(`Ø je ${per}`, show(sum / n, d, g.unit))}${tile('Höchster Wert', show(vals[mxI], d, g.unit), barWhen(b[mxI][0], s.period))}</div>`;
  return `<div class="sn-chart"><div class="sn-leg"><span class="k">${data.series.length > 1 ? `${esc(s.name)} · ` : ''}je ${per}</span></div><div class="sn-plot" data-g="${gi}" role="img" aria-label="${esc(s.name)} je ${per}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="M0 ${Y(0)}H${W}" stroke="currentColor" opacity=".15" vector-effect="non-scaling-stroke"/>${rects}</svg>${axis(lo, hi, d, g.unit)}${tip}</div>${xl}</div>${stats}`;
}

// --- Zeitleiste (Ein/Aus, Text) --------------------------------------------------------------

function timeline(g, gi) {
  const s = g.series[0];
  const seg = (s.segments || []).map((q, i, a) => ({ t0: q[0], t1: i + 1 < a.length ? a[i + 1][0] : data.end, state: q[1] })).filter((x) => x.t1 > x.t0);
  if (!seg.length) return empty(g);
  const states = [...new Set(seg.map((x) => x.state))];
  const isBin = s.id.startsWith('binary_sensor.');
  const color = (st) => (st === 'unavailable' || st === 'unknown' ? 'var(--track)' : isBin ? (st === 'on' ? s.color : 'rgba(255,255,255,.22)') : COLORS[states.filter((x) => x !== 'unavailable' && x !== 'unknown').indexOf(st) % COLORS.length]);
  const span = data.end - data.start;
  const bars = seg.map((x) => `<i style="left:${((x.t0 - data.start) / span) * 100}%;width:${((x.t1 - x.t0) / span) * 100}%;background:${color(x.state)}" title="${esc(binLabel(s, x.state))}: ${when(x.t0, range)}"></i>`).join('');
  let tip = '', cross = '';
  if (hover && hover.g === gi) {
    const x = seg.find((q) => hover.t >= q.t0 && hover.t < q.t1) || seg[seg.length - 1];
    const px = ((hover.t - data.start) / span) * 100;
    cross = `<i class="sn-cross" style="left:${px}%"></i>`;
    tip = `<div class="sn-tip" style="left:${Math.max(14, Math.min(86, px))}%"><b>${esc(binLabel(s, x.state))}</b><span class="k">${when(x.t0, range)} · ${dur(x.t1 - x.t0)}</span></div>`;
  }
  const total = {};
  seg.forEach((x) => { total[x.state] = (total[x.state] || 0) + (x.t1 - x.t0); });
  const leg = states.map((st) => `<span><i style="background:${color(st)}"></i>${esc(binLabel(s, st))} · ${dur(total[st])}</span>`).join('');
  const changes = [...seg].reverse().slice(0, 6).map((x) => `<div class="sn-ch"><i style="background:${color(x.state)}"></i><b>${esc(binLabel(s, x.state))}</b><span class="k">${when(x.t0, '7d')}</span><span class="k" style="margin-left:auto">${dur(x.t1 - x.t0)}</span></div>`).join('');
  const onCount = isBin ? seg.filter((x) => x.state === 'on').length : seg.length;
  return `<div class="sn-chart">${data.series.length > 1 ? `<div class="sn-leg"><span class="k">${esc(s.name)}</span></div>` : ''}<div class="sn-plot sn-tl" data-g="${gi}" role="img" aria-label="Zeitleiste ${esc(s.name)}">${bars}${cross}${tip}</div>${xAxis()}<div class="sn-leg">${leg}<span class="k">${isBin ? `${onCount}× ${esc(binLabel(s, 'on'))}` : `${onCount} Wechsel`}</span></div></div><div class="sn-list"><span class="k">Letzte Wechsel</span>${changes}</div>`;
}

function empty(g) {
  return `<div class="sn-msg">${esc(g.series.map((s) => s.name).join(', '))}: für diesen Zeitraum keine Daten. Ohne Langzeitstatistik bewahrt Home Assistant den Verlauf meist nur 10 Tage auf.</div>`;
}

window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSensor(); });
window.addEventListener('hashchange', closeSensor);
