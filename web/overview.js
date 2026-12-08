import { esc, fmt, kw } from './util.js';
import { flowHtml, priceLevel } from './flow.js';

const pad = (n) => String(n).padStart(2, '0');

function kpis(S) {
  const E = S.energy || {};
  return [
    { label: 'Netzbezug heute', value: fmt(E.grid_import_today, 1), unit: 'kWh', sub: `Einspeisung ${fmt(E.grid_export_today, 1)} kWh`, color: '#5AA9FF' },
    { label: 'Hausverbrauch', value: fmt(E.house_today, 1), unit: 'kWh', sub: 'inkl. Wärmepumpe', color: '#A78BFA' },
    { label: 'PV-Ertrag heute', value: fmt(E.pv_today, 1), unit: 'kWh', sub: `Prognose ${fmt(E.pv_forecast_today, 1)} · morgen ${fmt(E.pv_forecast_tomorrow, 1)}`, color: '#F5B73B' },
    { label: 'Kosten heute', value: fmt(E.cost_today, 2), unit: '€', sub: E.avg_price_ct != null ? `Tibber, Ø ${fmt(E.avg_price_ct, 0)} ct/kWh` : 'Tibber', color: '#3DD68C' },
  ];
}

function priceCard(S) {
  const q = S.price?.today || [];
  const n = q.length;
  const head = `<div style="display:flex;align-items:center"><span class="lbl">Strompreis · Tibber · Viertelstunden</span><span class="k" style="margin-left:auto">${n ? 'Ø heute ' + fmt(q.reduce((a, b) => a + b, 0) / n, 0) + ' ct' : ''}</span></div>`;
  if (n < 24) {
    return `<section class="card" style="flex:0 0 auto;display:flex;flex-direction:column;gap:8px">${head}<div style="height:96px;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten</div></section>`;
  }
  const perH = n / 24;                       // Werte pro Stunde (96 -> 4)
  const win = Math.round(perH * 4);          // günstigstes 4-Stunden-Fenster
  let bestStart = 0, bestSum = Infinity;
  for (let i = 0; i + win <= n; i++) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += q[j];
    if (sum < bestSum) { bestSum = sum; bestStart = i; }
  }
  const bestAvg = bestSum / win;
  const peak = q.indexOf(Math.max(...q));
  const lo = Math.min(...q), hi = Math.max(...q);
  const d = new Date();
  const nowI = Math.min(n - 1, Math.floor(((d.getHours() * 60 + d.getMinutes()) / 1440) * n));
  const clock = (i) => { const m = Math.round((i / n) * 1440); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; };
  const bars = q.map((p, i) => {
    let c = '#3A4757';
    if (i >= bestStart && i < bestStart + win) c = '#3DD68C';
    if (i === peak) c = '#F5B73B';
    if (i === nowI) c = 'var(--accent)';
    const h = Math.round(((p - lo) / Math.max(0.5, hi - lo)) * 78) + 8;
    return `<div style="flex:1 1 0;min-width:0;height:${h}px;border-radius:2px;background:${c}"></div>`;
  }).join('');
  const ticks = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => `<span style="position:absolute;left:${(h / 24) * 100}%;font-size:10px;color:var(--mute)">${pad(h)}</span>`).join('');
  const tomorrow = S.price?.tomorrow?.length ? '' : '<span class="k">Preise für morgen kommen am Nachmittag</span>';
  return `<section class="card" style="flex:0 0 auto;display:flex;flex-direction:column;gap:6px">${head}
<div style="display:flex;align-items:flex-end;gap:1px;height:88px">${bars}</div>
<div style="position:relative;height:12px">${ticks}</div>
<div style="display:flex;gap:14px;font-size:11px;color:var(--soft);flex-wrap:wrap">
<span style="display:flex;align-items:center;gap:5px"><span style="width:9px;height:9px;border-radius:3px;background:#3DD68C"></span>Bestpreis ${clock(bestStart)} – ${clock(bestStart + win)} Uhr · Ø ${fmt(bestAvg, 1)} ct</span>
<span style="display:flex;align-items:center;gap:5px"><span style="width:9px;height:9px;border-radius:3px;background:#F5B73B"></span>Spitze ${clock(peak)} Uhr · ${fmt(q[peak], 0)} ct</span>${tomorrow}
</div></section>`;
}

function chartCard(S, H) {
  const pvs = H?.pv || [], loads = H?.house || [];
  const vals = [...pvs, ...loads].filter((v) => v != null);
  const max = Math.max(500, ...vals) * 1.08;
  const X = (i) => Math.round(((i + 0.5) / 24) * 748);
  const Y = (v) => Math.round(100 - (v / max) * 88);
  const pts = (arr) => arr.map((v, i) => (v == null ? null : [X(i), Y(v)])).filter(Boolean);
  const pvP = pts(pvs), loadP = pts(loads);
  const str = (p) => p.map((q) => q.join(',')).join(' ');
  const ns = 'vector-effect="non-scaling-stroke"';
  const area = pvP.length ? `<polygon points="${pvP[0][0]},100 ${str(pvP)} ${pvP[pvP.length - 1][0]},100" fill="rgba(245,183,59,.16)"/><polyline ${ns} points="${str(pvP)}" fill="none" stroke="#F5B73B" stroke-width="2"/>` : '';
  const line = loadP.length ? `<polyline ${ns} points="${str(loadP)}" fill="none" stroke="#5AA9FF" stroke-width="2.5" stroke-linejoin="round"/>` : '';
  const d = new Date();
  const nowX = Math.min(748, Math.round(((d.getHours() + d.getMinutes() / 60) / 24) * 748));
  const empty = !pvP.length && !loadP.length ? '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--mute)">Verlauf wird geladen …</div>' : '';
  const fc = S.energy?.pv_forecast_tomorrow;
  const peakW = vals.length ? Math.max(...vals) : 0;
  const ticks = [0, 6, 12, 18, 24].map((h) => `<span style="position:absolute;left:${(h / 24) * 100}%;transform:translateX(${h === 24 ? '-100%' : h === 0 ? '0' : '-50%'});font-size:10px;color:var(--mute)">${pad(h)}</span>`).join('');
  return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="lbl">Heute · PV und Verbrauch</span>
<span style="margin-left:auto;display:flex;gap:12px;font-size:12px;color:var(--soft)"><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:3px;background:#F5B73B"></span>PV</span><span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:3px;background:#5AA9FF"></span>Verbrauch</span></span></div>
<div style="position:relative;flex:1 1 0;min-height:0">
<svg viewBox="0 0 748 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;position:absolute;inset:0" role="img" aria-label="Verlauf von PV-Leistung und Hausverbrauch über den Tag">
<line ${ns} x1="0" y1="99" x2="748" y2="99" style="stroke:var(--line)"/><line ${ns} x1="0" y1="56" x2="748" y2="56" style="stroke:var(--line)"/><line ${ns} x1="0" y1="12" x2="748" y2="12" style="stroke:var(--line)"/>
${area}${line}
<line ${ns} x1="${nowX}" y1="4" x2="${nowX}" y2="99" style="stroke:var(--text)" stroke-width="1" stroke-dasharray="2 3"/>
</svg>${empty}
<span style="position:absolute;left:0;top:-2px;font-size:10px;color:var(--mute)">${peakW ? fmt(max / 1000, 1) + ' kW' : ''}</span></div>
<div style="position:relative;height:12px">${ticks}</div>
${fc != null ? `<span class="pill" style="align-self:flex-start;background:rgba(245,183,59,.14);color:#F5B73B">Morgen: ${fmt(fc, 1)} kWh PV (Prognose)</span>` : ''}</section>`;
}

function wallboxCard(S) {
  const W = S.wallbox || {}, C = S.car || {}, P = S.power || {};
  let pill = { t: 'Wallbox nicht erreichbar', c: 'var(--mute)', bg: 'var(--tile)' };
  if (W.charging) pill = { t: 'Lädt', c: '#2DD4BF', bg: 'rgba(45,212,191,.14)' };
  else if (W.plugged) pill = { t: 'Fahrzeug eingesteckt', c: '#2DD4BF', bg: 'rgba(45,212,191,.14)' };
  else if (W.plugged === false) pill = { t: 'Kein Fahrzeug', c: 'var(--mute)', bg: 'var(--tile)' };
  const modes = ['Aus', 'Dynamisch', 'Sofortladen'];
  const sel = W.auto_on ? 1 : 0;
  const seg = modes.map((m, i) => `<span style="flex:1 1 0;min-height:44px;display:flex;align-items:center;justify-content:center;border-radius:10px;font-size:14px;font-weight:600;background:${i === sel ? 'var(--accent)' : 'transparent'};color:${i === sel ? '#0A0E13' : 'var(--soft)'};opacity:${i === sel ? 1 : .8}">${m}</span>`).join('');
  const stats = [
    ['Leistung', P.wallbox != null ? `${kw(P.wallbox)} kW` : '–'], ['Max Strom', W.max_current != null ? `${fmt(W.max_current, 0)} A` : '–'],
    ['Sitzung', W.session_kwh != null ? `${fmt(W.session_kwh, 1)} kWh` : '–'], ['Gesamt', W.total_kwh != null ? `${fmt(W.total_kwh, 0)} kWh` : '–'],
  ].map(([k, v]) => `<div class="tile"><span class="k">${k}</span><span class="num" style="font-size:14px;white-space:nowrap">${v}</span></div>`).join('');
  const car = C.soc > 0
    ? `<div style="display:flex;font-size:12px;color:var(--soft)"><span>Fahrzeug ${fmt(C.soc, 0)} %</span>${C.range_km ? `<span style="margin-left:auto">${fmt(C.range_km, 0)} km</span>` : ''}</div>
<div style="height:8px;border-radius:4px;background:var(--tile)"><div style="height:8px;width:${Math.min(100, C.soc)}%;border-radius:4px;background:#2DD4BF"></div></div>`
    : `<span class="k">Fahrzeug noch nicht verbunden</span>`;
  return `<section class="card" style="display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:8px"><span class="lbl">Wallbox · KEBA P30</span><span class="pill" style="margin-left:auto;background:${pill.bg};color:${pill.c}">${pill.t}</span></div>
<div role="group" aria-label="Lademodus (nur Anzeige)" style="display:flex;gap:6px;padding:4px;border-radius:14px;background:var(--tile)">${seg}</div>
<p style="margin:0;font-size:12px;line-height:1.45;color:var(--soft);height:34px;overflow:hidden">Der Modus zeigt die Lastmanagement-Automation in Home Assistant. Umschalten und Ladeplan folgen in einer nächsten Version.</p>
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${stats}</div>
<div style="display:flex;flex-direction:column;gap:6px">${car}</div></section>`;
}

function batteryCard(S) {
  const B = S.battery || {}, P = S.power || {};
  const soc = B.soc == null ? 0 : Math.max(0, Math.min(100, B.soc));
  const state = (P.battery_charge || 0) > 50 ? `lädt ${fmt(P.battery_charge / 1000, 1)} kW` : (P.battery_discharge || 0) > 50 ? `entlädt ${fmt(P.battery_discharge / 1000, 1)} kW` : 'bereit';
  const lines = [
    B.kwh != null ? `${fmt(B.kwh, 2)} kWh` : null,
    B.soh != null ? `Gesundheit ${fmt(B.soh, 0)} %` : null,
  ].filter(Boolean).map((t) => `<span style="white-space:nowrap">${t}</span>`).join('');
  return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:6px;padding:10px 14px">
<div style="display:flex;align-items:center"><span class="lbl">Batterie</span><span class="k" style="margin-left:auto">${esc(B.mode || '')}</span></div>
<div style="display:flex;align-items:center;gap:12px">
<div style="flex:0 0 56px;height:56px;border-radius:50%;background:conic-gradient(#3DD68C 0 ${soc}%,var(--tile) ${soc}% 100%);display:flex;align-items:center;justify-content:center"><div style="width:42px;height:42px;border-radius:50%;background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center"><span class="num" style="font-size:13px">${B.soc == null ? '–' : fmt(B.soc, 0) + ' %'}</span></div></div>
<div style="display:flex;flex-direction:column;gap:2px;font-size:11px;color:var(--soft)"><span style="white-space:nowrap;font-weight:600;color:var(--text)">${state}</span>${lines}</div></div></section>`;
}

function heatpumpCard(S) {
  const H = S.heatpump || {}, P = S.power || {};
  const temps = [
    H.flow_temp != null ? `Vorlauf ${fmt(H.flow_temp, 1)} °C` : null,
    H.outdoor_temp != null ? `Außen ${fmt(H.outdoor_temp, 1)} °C` : null,
  ].filter(Boolean).join(' · ');
  const comp = H.compressor == null ? null : Math.max(0, Math.min(100, H.compressor));
  return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:4px;padding:10px 14px">
<div style="display:flex;align-items:center"><span class="lbl">Wärmepumpe</span><span class="k" style="margin-left:auto">${esc(H.activity || '')}</span></div>
<div style="display:flex;align-items:baseline;gap:5px"><span class="num" style="font-size:22px">${kw(P.heatpump)}</span><span style="color:var(--mute);font-size:12px">kW</span></div>
<span class="k">${temps}</span>
${comp == null ? '' : `<div style="display:flex;flex-direction:column;gap:3px"><div style="display:flex;font-size:11px;color:var(--soft)"><span>Kompressor</span><span style="margin-left:auto">${fmt(comp, 0)} %</span></div><div style="height:6px;border-radius:3px;background:var(--tile)"><div style="height:6px;width:${comp}%;border-radius:3px;background:#FF7A59"></div></div></div>`}
</section>`;
}

export function overviewHtml(S, H) {
  const lvl = priceLevel(S);
  const kp = kpis(S).map((k) => `<div class="card" style="display:flex;flex-direction:column;gap:2px;border-top:3px solid ${k.color}"><span class="lbl">${k.label}</span><div style="display:flex;align-items:baseline;gap:5px"><span class="num" style="font-size:26px">${k.value}</span><span style="font-size:13px;color:var(--mute)">${k.unit}</span></div><span class="k">${k.sub}</span></div>`).join('');
  const pricePill = S.price?.now != null ? `<span class="pill" style="background:${lvl.bg};color:${lvl.color}">Preis ${lvl.text ? lvl.text + ' · ' : ''}${fmt(S.price.now, 1)} ct/kWh</span>` : '';
  return `<main style="flex:1 1 0;min-height:0;display:flex;gap:14px;padding:14px">
<div style="flex:0 0 780px;display:flex;flex-direction:column;gap:14px;min-height:0">
<section aria-label="Heute" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px">${kp}</section>
<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:8px"><span class="lbl">Energiefluss · jetzt</span>${pricePill}<span class="k" style="margin-left:auto">Der Lichtstrahl zeigt die Flussrichtung</span></div>
<div style="flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center"><div style="width:742px;height:350px;margin:0 auto;position:relative"><div style="position:absolute;left:0;top:0;width:1060px;height:500px;transform:scale(.7);transform-origin:0 0">${flowHtml(S)}</div></div></div>
</section>
${priceCard(S)}
</div>
<div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:14px;min-height:0">
${wallboxCard(S)}
${chartCard(S, H)}
<div style="flex:0 0 auto;display:flex;gap:14px">${batteryCard(S)}${heatpumpCard(S)}</div>
</div></main>`;
}
