import { fmt } from './util.js';
import { PO, priceColorer, priceLegend, nowColor, labelLayer, nowBadge, avgLine } from './preisopts.js';
import { innerGrid } from './inner.js';
import { AX, axisOf, gridHtml, chip, clock } from './charts.js';

// Großes Diagramm der Übersicht: Strompreis (Balken, linke Achse) mit PV-Prognose (Fläche) und Hausverbrauch (Linie) auf der rechten kW-Achse.

const pad = (n) => String(n).padStart(2, '0');
const PV = '#F5B73B', HOUSE = '#5AA9FF', DAY = 86400000;
const AXR = 40; // Platz rechts für die kW-Achse

/** Prognosepunkte [{t, w}] aus S.forecast.watts. Zeitstempel ohne Zeitzone gelten als Ortszeit (wie bei forecast.solar). */
function forecastPoints(S) {
  return (S.forecast?.watts || [])
    .map(([ts, w]) => ({ t: new Date(String(ts).replace(' ', 'T')).getTime(), w: Number(w) }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.w))
    .sort((a, b) => a.t - b.t);
}

/** Linear zwischen den Prognosepunkten. Außerhalb der Punkte (Nacht) 0. */
function interp(points, t) {
  if (!points.length || t < points[0].t || t > points[points.length - 1].t) return 0;
  let lo = 0, hi = points.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (points[m].t <= t) lo = m; else hi = m; }
  const a = points[lo], b = points[hi];
  return b.t === a.t ? a.w : a.w + ((b.w - a.w) * (t - a.t)) / (b.t - a.t);
}

export function priceChartCard(S, H, U, ctx = {}) {
  const tomorrowOk = (S.price?.tomorrow?.length || 0) >= 24;
  const q0 = S.price?.today || [];
  const per = q0.length;
  const twoDays = PO.tomorrow && tomorrowOk && S.price.tomorrow.length === per;
  const days = twoDays ? 2 : 1;
  const q = twoDays ? q0.concat(S.price.tomorrow) : q0;
  const n = q.length;
  const span = days * DAY;
  // PV und Verbrauch lassen sich in den Einstellungen ganz abschalten, die Knöpfe blenden nur für dieses Gerät aus
  const show = { price: U.ovs.price, pv: PO.pv && U.ovs.pv, house: PO.house && U.ovs.house };
  const chips = `<span style="display:flex;gap:6px">${chip('ovs:price', 'Strompreis', '#3A8FFF', show.price)}${PO.pv ? chip('ovs:pv', 'PV-Prognose', PV, show.pv) : ''}${PO.house ? chip('ovs:house', 'Verbrauch', HOUSE, show.house) : ''}</span>`;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const avgTxt = per ? `Ø Preis heute ${fmt(mean(q0), 0)} ct${twoDays ? ` · morgen ${fmt(mean(S.price.tomorrow), 0)} ct` : ''}` : '';
  const nowPill = S.price?.now != null ? `<span class="pill" style="background:${nowColor()};color:var(--on-accent)">jetzt ${fmt(S.price.now, 1)} ct/kWh</span>` : '';
  const title = ['Strompreis', PO.pv ? 'PV' : '', PO.house ? 'Verbrauch' : ''].filter(Boolean).join(' · ');
  const head = `<div style="display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap"><span class="lbl">${title} · ${twoDays ? 'heute und morgen' : 'heute'}</span>${nowPill}<span class="k" style="margin-left:auto">${avgTxt}</span></div>`;
  if (per < 24) {
    return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:8px">${head}<div style="flex:1;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten</div></section>`;
  }
  const t0 = S.price?.t0 ?? new Date().setHours(0, 0, 0, 0);
  const slotMs = DAY / per;
  const slotT = (i) => t0 + (i + 0.5) * slotMs;

  const fc = forecastPoints(S);
  const fcDay = fc.filter((p) => p.t >= t0 && p.t <= t0 + span);
  const houseArr = H?.house || [];
  const houseKw = (i) => {
    if (!houseArr.length) return null;
    if (i >= per) return null;
    const j = Math.min(houseArr.length - 1, Math.floor(((i + 0.5) / per) * houseArr.length));
    const w = houseArr[j];
    return w == null ? null : w / 1000;
  };
  const maxKw = Math.max(0.5,
    show.pv ? Math.max(0, ...fcDay.map((p) => p.w / 1000)) : 0,
    show.house ? Math.max(0, ...houseArr.filter((w) => w != null).map((w) => w / 1000)) : 0);
  const axk = axisOf(0, maxKw * 1.05);
  const Yk = (v) => ((axk.max - v) / (axk.max - axk.min)) * 100;

  const peak = q.indexOf(Math.max(...q));
  const win = Math.max(1, Math.round((per / 24) * PO.best_h));
  // günstigstes Vier-Stunden-Fenster je Tag
  const bests = [];
  for (let dd = 0; dd < days; dd++) {
    let bs = dd * per, bsum = Infinity;
    for (let i = dd * per; i + win <= (dd + 1) * per; i++) {
      let sum = 0;
      for (let j = i; j < i + win; j++) sum += q[j];
      if (sum < bsum) { bsum = sum; bs = i; }
    }
    bests.push(bs);
  }
  const bestStart = bests[0];
  const inBest = (i) => PO.best && bests.some((b) => i >= b && i < b + win);
  const lo = Math.min(...q), hi = Math.max(...q);
  const ax = axisOf(Math.min(0, lo), hi);
  const range = ax.max - ax.min;
  const zero = ((0 - ax.min) / range) * 100;
  const d = new Date();
  const nowI = Math.min(per - 1, Math.floor(((d.getHours() * 60 + d.getMinutes()) / 1440) * per));
  const sel = U.sel.price != null && U.sel.price < n ? U.sel.price : null;

  const color = priceColorer(q);
  const top = (i) => ((ax.max - Math.max(0, q[i])) / range) * 100;
  const bars = show.price ? q.map((p, i) => {
    let c = color(p);
    const strong = inBest(i) || (PO.peak && i === peak) || i === nowI || i === sel;
    if (i === nowI) c = nowColor();
    if (i === sel) c = 'var(--text)';
    const bottom = p >= 0 ? zero : ((p - ax.min) / range) * 100;
    const h = (Math.abs(p) / range) * 100;
    const gap = i === per ? 'margin-left:3px;' : '';
    return `<div style="${gap}flex:1 1 0;min-width:0;position:relative;height:100%"><div style="position:absolute;left:0;right:0;bottom:${bottom.toFixed(2)}%;height:${h.toFixed(2)}%;min-height:2px;border-radius:2px;background:${c};opacity:${((strong ? 1 : 0.8) * (PO.past && i < nowI ? 0.6 : 1)).toFixed(2)}"></div></div>`;
  }).join('') : '';

  // Linien und Flächen: x in 0..960 (Anteil des Tages), y in Prozent der kW-Achse
  const X = (t) => (((t - t0) / span) * 960).toFixed(1);
  const ns = 'vector-effect="non-scaling-stroke"';
  let svg = '';
  if (show.pv && fcDay.length > 1) {
    const pts = fcDay.map((p) => `${X(p.t)},${Yk(p.w / 1000).toFixed(2)}`).join(' ');
    svg += `<polygon points="${X(fcDay[0].t)},${Yk(0).toFixed(2)} ${pts} ${X(fcDay[fcDay.length - 1].t)},${Yk(0).toFixed(2)}" fill="rgba(245,183,59,.20)"/><polyline ${ns} points="${pts}" fill="none" stroke="${PV}" stroke-width="2.2" stroke-linejoin="round"/>`;
  }
  if (show.house && houseArr.length) {
    let cur = [];
    const flush = () => { if (cur.length > 1) svg += `<polyline ${ns} points="${cur.join(' ')}" fill="none" stroke="${HOUSE}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`; cur = []; };
    houseArr.forEach((w, j) => {
      if (w == null) { flush(); return; }
      cur.push(`${((((j + 0.5) / houseArr.length) / days) * 960).toFixed(1)},${Yk(w / 1000).toFixed(2)}`);
    });
    flush();
  }
  if (nowI >= 0 && PO.now_line) {
    const x = ((((d.getHours() * 60 + d.getMinutes()) / 1440) / days) * 960).toFixed(1);
    svg += `<line ${ns} x1="${x}" y1="0" x2="${x}" y2="100" style="stroke:var(--text)" stroke-width="1" stroke-dasharray="2 3" opacity=".5"/>`;
  }
  const rightAxis = (show.pv || show.house) ? axk.ticks.map((v) => `<span style="position:absolute;left:100%;margin-left:6px;top:${Yk(v).toFixed(2)}%;transform:translateY(-50%);font-size:10px;line-height:1;color:var(--mute);white-space:nowrap;pointer-events:none">${fmt(v, axk.step < 1 ? 1 : 0)}</span>`).join('') + '<span style="position:absolute;left:100%;margin-left:6px;top:-15px;font-size:10px;line-height:1;color:var(--mute);pointer-events:none">kW</span>' : '';

  const tickH = twoDays ? [0, 6, 12, 18] : [0, 3, 6, 9, 12, 15, 18, 21];
  const ticks = Array.from({ length: days }, (_, dd) => tickH.map((h) => `<span style="position:absolute;left:${((dd * 24 + h) / (24 * days)) * 100}%;font-size:11px;color:var(--mute)">${pad(h)}</span>`).join('')).join('');
  const dayMark = twoDays
    ? `<div style="position:absolute;left:50%;top:0;bottom:0;border-left:1px dashed var(--line);pointer-events:none"></div><span style="position:absolute;left:1%;top:-15px;font-size:11px;font-weight:600;color:var(--soft);pointer-events:none">Heute</span><span style="position:absolute;left:51%;top:-15px;font-size:11px;font-weight:600;color:var(--soft);pointer-events:none">Morgen</span>`
    : '';
  const dayName = (i) => (twoDays ? (i >= per ? 'morgen ' : 'heute ') : '');
  let info;
  if (sel != null) {
    const p = q[sel];
    const rank = q.filter((x) => x < p).length + 1;
    const pvKw = interp(fc, slotT(sel)) / 1000;
    const hk = houseKw(sel);
    info = `<span style="display:flex;align-items:center;gap:12px;font-size:12px;color:var(--soft);flex-wrap:wrap"><b style="color:var(--text)">${dayName(sel)}${clock(sel % per, per)} – ${clock((sel % per) + 1, per)} Uhr</b><b class="num" style="color:var(--text);font-size:14px">${fmt(p, 1)} ct/kWh</b><span>Rang ${rank} von ${n}</span><span style="color:${PV}">PV-Prognose ${fmt(pvKw, 2)} kW</span>${hk != null ? `<span style="color:${HOUSE}">Verbrauch ${fmt(hk, 2)} kW</span>` : ''}<span class="k">Antippen zum Schließen</span></span>`;
  } else {
    const hint = twoDays ? '' : '<span class="k">Preise für morgen kommen am Nachmittag</span>';
    const dot = (c) => `<span style="width:9px;height:9px;border-radius:3px;background:${c}"></span>`;
    const fc1 = fcDay.filter((p) => p.t <= t0 + DAY);
    const pvSum = fc1.length > 1 ? fc1.slice(1).reduce((a, p, i) => a + ((p.w + fc1[i].w) / 2) * ((p.t - fc1[i].t) / 3600000), 0) / 1000 : null;
    info = PO.legend ? `${PO.best ? `<span style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--soft)">${dot(color(Math.min(...q)))}Bestpreis ${bests.map((b, k) => `${twoDays ? (k ? 'morgen ' : 'heute ') : ''}${clock(b % per, per)} – ${clock((b % per) + win, per)}`).join(' · ')} Uhr</span>` : ''}${PO.peak ? `<span style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--soft)">${dot(color(q[peak]))}Spitze ${dayName(peak)}${clock(peak % per, per)} Uhr · ${fmt(q[peak], 0)} ct</span>` : ''}${pvSum != null && show.pv ? `<span style="font-size:11px;color:var(--soft)">PV-Prognose ${fmt(pvSum, 1)} kWh</span>` : ''}${hint}<span style="display:flex;gap:10px;margin-left:auto">${priceLegend()}</span>` : '';
  }
  const noFc = show.pv && fcDay.length < 2 ? '<div style="position:absolute;right:8px;top:6px;font-size:11px;color:var(--mute);pointer-events:none">Keine PV-Prognose-Kurve</div>' : '';
  // Preise über den Balken und Schild mit dem aktuellen Preis; Breite der Balkenfläche geschätzt aus der Kartenbreite
  const axL = PO.axis ? AX : 8, axR = show.pv || show.house ? AXR : 8;
  const plotW = Math.max(120, (ctx.w || 1000) - 28 - axL - axR);
  const nowX = ((nowI + 0.5) / n) * 100;
  const overlay = show.price ? `${PO.labels === 'auto' ? labelLayer(q, top, plotW, per / 24, 30, PO.now_label ? nowI : -1) : ''}${nowI >= 0 ? nowBadge(q[nowI], nowX, top(nowI)) : ''}${avgLine(mean(q0), ((ax.max - mean(q0)) / range) * 100)}` : '';
  const chartHtml = `<div style="position:relative;flex:1 1 0;min-height:0;margin:${PO.now_label || PO.labels === 'auto' ? 22 : 16}px ${axR}px 0 ${axL}px">${gridHtml(ax, 'ct', PO.axis)}${rightAxis}
<div style="position:absolute;inset:0;display:flex;gap:1px;pointer-events:none">${bars}</div>${twoDays ? dayMark : ''}<div style="position:absolute;inset:0;pointer-events:none">${overlay}</div>
<svg viewBox="0 0 960 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;position:absolute;inset:0;pointer-events:none" role="img" aria-label="Strompreis mit PV-Prognose und Verbrauch">${svg}</svg>${noFc}
<div data-chart="price" data-n="${n}" style="position:absolute;inset:0;touch-action:none;cursor:pointer"></div></div>
<div style="position:relative;height:14px;margin:0 ${axR}px 0 ${axL}px">${ticks}</div>`;
  const parts = {
    kopf: head,
    chips: `<div style="display:flex;align-items:center;gap:8px">${chips}</div>`,
    diagramm: `<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column">${chartHtml}</div>`,
    info: `<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;min-height:18px">${info}</div>`,
  };
  if (ctx.compact) {
    // Kleine Fassung (Startseite): nur Überschrift und Diagramm
    const cHead = `<div style="display:flex;align-items:center;gap:8px"><span class="lbl">Strompreis · PV · Verbrauch</span><span class="k" style="margin-left:auto">${avgTxt}</span></div>`;
    const ownS = innerGrid('start.preis', { kopf: cHead, diagramm: `<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column">${chartHtml}</div>` }, ctx);
    return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:4px;padding:10px 14px 8px">${ownS || `${cHead}${chartHtml}`}</section>`;
  }
  const own = innerGrid('uebersicht.preis', parts, ctx);
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px">${own || `${parts.kopf}
${parts.chips}
${chartHtml}
${parts.info}`}</section>`;
}
