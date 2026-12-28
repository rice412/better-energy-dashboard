import { fmt, TIER, priceTier, tierLegend } from './util.js';

const pad = (n) => String(n).padStart(2, '0');
export const AX = 34; // Platz links für die Y-Achse (px)

export const SERIES = [
  { id: 'pv', label: 'PV', color: '#F5B73B' },
  { id: 'house', label: 'Verbrauch', color: '#5AA9FF' },
  { id: 'grid', label: 'Netz', color: '#C084FC' },
  { id: 'battery', label: 'Batterie', color: '#3DD68C' },
  { id: 'heatpump', label: 'Wärmepumpe', color: '#FF7A59' },
];

/** Uhrzeit des Anfangs von Raster-Feld i bei n Feldern pro Tag. */
export const clock = (i, n) => {
  const m = Math.round((i / n) * 1440);
  return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
};

/** Gleichmäßige Achsenschritte (1, 2, 2,5, 5 · 10^k), etwa vier Abschnitte. */
export function axisOf(lo, hi) {
  const range = Math.max(hi - lo, 1e-6);
  const raw = range / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) || 10 * pow;
  const min = Math.floor(lo / step + 1e-9) * step;
  const max = Math.ceil(hi / step - 1e-9) * step;
  const ticks = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.round(v / step) * step);
  return { min, max: max === min ? min + step : max, step, ticks };
}

const tickText = (v, step) => fmt(v, step < 1 ? (step < 0.25 ? 2 : 1) : 0);

export function gridHtml(ax, unit, labels = true) {
  const top = (v) => ((ax.max - v) / (ax.max - ax.min)) * 100;
  // labels = false: nur die Rasterlinien, ohne Zahlen an der Achse
  if (!labels) return ax.ticks.map((v) => `<div style="position:absolute;left:0;right:0;top:${top(v).toFixed(2)}%;border-top:1px solid ${v === 0 ? 'var(--mute)' : 'var(--line)'};opacity:${v === 0 ? 0.35 : 0.6};pointer-events:none"></div>`).join('');
  return ax.ticks.map((v) => `<div style="position:absolute;left:0;right:0;top:${top(v).toFixed(2)}%;border-top:1px solid ${v === 0 ? 'var(--mute)' : 'var(--line)'};opacity:${v === 0 ? 0.35 : 1};pointer-events:none"></div><span style="position:absolute;right:100%;margin-right:6px;top:${top(v).toFixed(2)}%;transform:translateY(-50%);font-size:10px;line-height:1;color:var(--mute);white-space:nowrap;pointer-events:none">${tickText(v, ax.step)}</span>`).join('')
    + `<span style="position:absolute;right:100%;margin-right:6px;top:-15px;font-size:10px;line-height:1;color:var(--mute);pointer-events:none">${unit}</span>`;
}

export const chip = (act, label, color, on) =>
  `<button type="button" class="nav3d" data-act="${act}" aria-pressed="${on}" style="${color.startsWith('var(') ? '' : `--accent:${color};`}display:inline-flex;gap:6px;height:30px;padding:0 12px;border-radius:999px;font-size:12px;white-space:nowrap"><span style="width:9px;height:9px;border-radius:50%;box-sizing:border-box;background:${on ? 'var(--on-accent)' : color};opacity:${on ? 0.85 : 1}"></span>${label}</button>`;

// --- Strompreis -----------------------------------------------------------------

export function priceCard(S, U, plotH = 82, limit = null) {
  const tomorrowOk = (S.price?.tomorrow?.length || 0) >= 24;
  const day = U.priceDay === 'tomorrow' && tomorrowOk ? 'tomorrow' : 'today';
  const q = (day === 'tomorrow' ? S.price?.tomorrow : S.price?.today) || [];
  const n = q.length;
  const chips = tomorrowOk ? `<span style="display:flex;gap:6px;margin-left:12px">${chip('day:today', 'Heute', 'var(--accent)', day === 'today')}${chip('day:tomorrow', 'Morgen', 'var(--accent)', day === 'tomorrow')}</span>` : '';
  const avg = n ? q.reduce((a, b) => a + b, 0) / n : null;
  const head = `<div style="display:flex;align-items:center"><span class="lbl">Strompreis · Tibber · Viertelstunden</span>${chips}<span class="k" style="margin-left:auto">${avg != null ? `Ø ${day === 'tomorrow' ? 'morgen' : 'heute'} ${fmt(avg, 0)} ct` : ''}</span></div>`;
  if (n < 24) {
    return `<section class="card" style="flex:0 0 auto;display:flex;flex-direction:column;gap:8px">${head}<div style="height:${plotH + 30}px;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten</div></section>`;
  }
  const perH = n / 24;
  const win = Math.round(perH * 4); // günstigstes 4-Stunden-Fenster
  let bestStart = 0, bestSum = Infinity;
  for (let i = 0; i + win <= n; i++) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += q[j];
    if (sum < bestSum) { bestSum = sum; bestStart = i; }
  }
  const bestAvg = bestSum / win;
  const peak = q.indexOf(Math.max(...q));
  const lo = Math.min(...q), hi = Math.max(...q);
  const ax = axisOf(Math.min(0, lo), limit != null ? Math.max(hi, limit) : hi);
  const range = ax.max - ax.min;
  const d = new Date();
  const nowI = day === 'today' ? Math.min(n - 1, Math.floor(((d.getHours() * 60 + d.getMinutes()) / 1440) * n)) : -1;
  const sel = U.sel.price != null && U.sel.price < n ? U.sel.price : null;
  const zero = ((0 - ax.min) / range) * 100;
  const limitLine = limit != null ? `<div style="position:absolute;left:0;right:0;top:${(((ax.max - limit) / range) * 100).toFixed(2)}%;border-top:1px dashed #3DD68C;pointer-events:none"><span style="position:absolute;right:0;top:-14px;font-size:10px;color:#3DD68C;white-space:nowrap">Grenze ${fmt(limit, 1)} ct</span></div>` : '';
  const tier = priceTier(q);
  const bars = q.map((p, i) => {
    let c = TIER[tier(p)];
    const strong = (i >= bestStart && i < bestStart + win) || i === peak || i === nowI || i === sel;
    if (i === nowI) c = 'var(--accent)';
    if (i === sel) c = 'var(--text)';
    const bottom = p >= 0 ? zero : ((p - ax.min) / range) * 100;
    const h = (Math.abs(p) / range) * 100;
    return `<div style="flex:1 1 0;min-width:0;position:relative;height:100%"><div style="position:absolute;left:0;right:0;bottom:${bottom.toFixed(2)}%;height:${h.toFixed(2)}%;min-height:2px;border-radius:2px;background:${c};opacity:${strong ? 1 : 0.8}"></div></div>`;
  }).join('');
  const ticks = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => `<span style="position:absolute;left:${(h / 24) * 100}%;font-size:10px;color:var(--mute)">${pad(h)}</span>`).join('');
  let info;
  if (sel != null) {
    const p = q[sel];
    const rank = q.filter((x) => x < p).length + 1;
    const diff = p - avg;
    info = `<span style="display:flex;align-items:center;gap:10px;font-size:12px;color:var(--soft);flex-wrap:wrap"><b style="color:var(--text)">${clock(sel, n)} – ${clock(sel + 1, n)} Uhr</b><b class="num" style="color:var(--text);font-size:14px">${fmt(p, 1)} ct/kWh</b><span>${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff), 1)} ct zum Ø</span><span>Rang ${rank} von ${n} (1 = günstigste)</span><span class="k">Antippen zum Schließen</span></span>`;
  } else {
    const tomorrowHint = tomorrowOk || day === 'tomorrow' ? '' : '<span class="k">Preise für morgen kommen am Nachmittag</span>';
    info = `<span style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--soft)"><span style="width:9px;height:9px;border-radius:3px;background:var(--p-lo)"></span>Bestpreis ${clock(bestStart, n)} – ${clock(bestStart + win, n)} Uhr · Ø ${fmt(bestAvg, 1)} ct</span>
<span style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--soft)"><span style="width:9px;height:9px;border-radius:3px;background:var(--p-hi)"></span>Spitze ${clock(peak, n)} Uhr · ${fmt(q[peak], 0)} ct</span>${tomorrowHint}<span class="k" style="margin-left:auto">Balken antippen für Details</span>`;
  }
  return `<section class="card" style="flex:0 0 auto;display:flex;flex-direction:column;gap:6px">${head}
<div style="position:relative;margin:14px 0 0 ${AX}px;height:${plotH}px">${gridHtml(ax, 'ct')}
<div data-chart="price" data-n="${n}" style="position:absolute;inset:0;display:flex;gap:1px;touch-action:none;cursor:pointer">${bars}</div>${limitLine}</div>
<div style="position:relative;height:12px;margin-left:${AX}px">${ticks}</div>
<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;min-height:18px">${info}</div></section>`;
}

// --- PV, Verbrauch und mehr -----------------------------------------------------

function segments(arr, Y) {
  const out = [];
  let cur = [];
  arr.forEach((v, i) => {
    if (v == null) { if (cur.length) out.push(cur); cur = []; return; }
    cur.push([((i + 0.5) / arr.length) * 960, Y(v)]);
  });
  if (cur.length) out.push(cur);
  return out;
}

const pts = (seg) => seg.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(2)}`).join(' ');

function valueText(id, w) {
  if (w == null) return '–';
  const k = `${fmt(Math.abs(w) / 1000, 2)} kW`;
  if (id === 'grid') return `${w >= 0 ? 'Bezug' : 'Einspeisung'} ${k}`;
  if (id === 'battery') return `${w >= 0 ? 'entlädt' : 'lädt'} ${k}`;
  return k;
}

export function chartCard(S, H, U) {
  const n = H?.pv?.length || 96;
  const on = SERIES.filter((s) => U.series[s.id]);
  const vals = on.flatMap((s) => (H?.[s.id] || []).filter((v) => v != null)).map((w) => w / 1000);
  const ax = axisOf(Math.min(0, ...vals), Math.max(0.5, ...vals) * 1.04);
  const Y = (kwv) => ((ax.max - kwv) / (ax.max - ax.min)) * 100;
  const ns = 'vector-effect="non-scaling-stroke"';
  let svg = '';
  for (const s of on) {
    const data = (H?.[s.id] || []).map((w) => (w == null ? null : w / 1000));
    for (const seg of segments(data, Y)) {
      if (s.id === 'pv' && seg.length > 1) {
        svg += `<polygon points="${seg[0][0].toFixed(1)},${Y(0).toFixed(2)} ${pts(seg)} ${seg[seg.length - 1][0].toFixed(1)},${Y(0).toFixed(2)}" fill="rgba(245,183,59,.16)"/>`;
      }
      svg += `<polyline ${ns} points="${pts(seg)}" fill="none" stroke="${s.color}" stroke-width="${s.id === 'house' ? 2.5 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
  }
  const d = new Date();
  const nowPct = Math.min(100, ((d.getHours() * 60 + d.getMinutes()) / 1440) * 100);
  const empty = !H ? '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--mute);pointer-events:none">Verlauf wird geladen …</div>' : '';
  const sel = U.sel.pv != null && U.sel.pv < n ? U.sel.pv : null;
  let marker = '';
  if (sel != null) {
    const x = ((sel + 0.5) / n) * 100;
    const dots = on.map((s) => {
      const w = H?.[s.id]?.[sel];
      return w == null ? '' : `<div style="position:absolute;left:${x}%;top:${Y(w / 1000)}%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:${s.color};border:2px solid var(--card);box-sizing:border-box;pointer-events:none"></div>`;
    }).join('');
    const rows = SERIES.map((s) => `<div style="display:flex;align-items:center;gap:8px;white-space:nowrap;opacity:${U.series[s.id] ? 1 : 0.6}"><span style="width:8px;height:8px;border-radius:50%;background:${s.color}"></span><span style="color:var(--soft)">${s.label}</span><b class="num" style="margin-left:auto;padding-left:12px">${valueText(s.id, H?.[s.id]?.[sel])}</b></div>`).join('');
    const side = x < 55 ? `left:calc(${x}% + 10px)` : `right:calc(${100 - x}% + 10px)`;
    marker = `<div style="position:absolute;left:${x}%;top:0;bottom:0;border-left:1px solid var(--text);opacity:.55;pointer-events:none"></div>${dots}
<div style="position:absolute;${side};top:6px;z-index:3;min-width:188px;padding:8px 11px;border-radius:12px;background:var(--inner);border:1px solid var(--line);box-shadow:0 6px 18px rgba(0,0,0,.35);font-size:12px;display:flex;flex-direction:column;gap:4px;pointer-events:none"><b style="font-size:12px">${clock(sel, n)} – ${clock(sel + 1, n)} Uhr</b>${rows}</div>`;
  }
  const ticks = [0, 6, 12, 18, 24].map((h) => `<span style="position:absolute;left:${(h / 24) * 100}%;transform:translateX(${h === 24 ? '-100%' : h === 0 ? '0' : '-50%'});font-size:10px;color:var(--mute)">${pad(h)}</span>`).join('');
  const fc = S.energy?.pv_forecast_tomorrow;
  const chips = SERIES.map((s) => chip(`series:${s.id}`, s.label, s.color, !!U.series[s.id])).join('');
  return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:8px"><span class="lbl">Heute · Leistung im Tagesverlauf</span></div>
<div style="display:flex;gap:4px;flex-wrap:nowrap">${chips}</div>
<div style="position:relative;flex:1 1 0;min-height:0;margin:16px 0 0 ${AX}px">${gridHtml(ax, 'kW')}
<svg viewBox="0 0 960 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;position:absolute;inset:0;pointer-events:none" role="img" aria-label="Tagesverlauf der Leistung von PV, Verbrauch, Netz, Batterie und Wärmepumpe">${svg}
<line ${ns} x1="${(nowPct / 100) * 960}" y1="0" x2="${(nowPct / 100) * 960}" y2="100" style="stroke:var(--text)" stroke-width="1" stroke-dasharray="2 3" opacity=".6"/></svg>${empty}
<div data-chart="pv" data-n="${n}" style="position:absolute;inset:0;touch-action:none;cursor:crosshair"></div>${marker}</div>
<div style="position:relative;height:12px;margin-left:${AX}px">${ticks}</div>
<div style="display:flex;align-items:center;gap:8px">${fc != null ? `<span class="pill" style="background:rgba(245,183,59,.14);color:#F5B73B">Morgen: ${fmt(fc, 1)} kWh PV (Prognose)</span>` : ''}<span class="k" style="margin-left:auto">${sel != null ? 'Antippen zum Schließen' : 'Diagramm antippen für Details'}</span></div></section>`;
}

/** Kleine Info-Karte neben dem angetippten Zeitpunkt (x in Prozent der Diagrammbreite). */
export function tipHtml(x, title, rowsHtml) {
  const side = x < 55 ? `left:calc(${x}% + 10px)` : `right:calc(${100 - x}% + 10px)`;
  return `<div style="position:absolute;left:${x}%;top:0;bottom:0;border-left:1px solid var(--text);opacity:.55;pointer-events:none"></div>
<div style="position:absolute;${side};top:6px;z-index:3;min-width:188px;padding:8px 11px;border-radius:12px;background:var(--inner);border:1px solid var(--line);box-shadow:0 6px 18px rgba(0,0,0,.35);font-size:12px;display:flex;flex-direction:column;gap:4px;pointer-events:none"><b style="font-size:12px">${title}</b>${rowsHtml}</div>`;
}

export const tipRow = (color, label, value, dim = false) =>
  `<div style="display:flex;align-items:center;gap:8px;white-space:nowrap;opacity:${dim ? 0.6 : 1}"><span style="width:8px;height:8px;border-radius:${color ? '50%' : '0'};background:${color || 'transparent'}"></span><span style="color:var(--soft)">${label}</span><b class="num" style="margin-left:auto;padding-left:12px">${value}</b></div>`;
