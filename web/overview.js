import { esc, fmt, kw } from './util.js';
import { flowHtml, priceLevel } from './flow.js';
import { chartCard, priceCard } from './charts.js';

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

export function overviewHtml(S, H, U) {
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
${priceCard(S, U)}
</div>
<div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:14px;min-height:0">
${wallboxCard(S)}
${chartCard(S, H, U)}
<div style="flex:0 0 auto;display:flex;gap:14px">${batteryCard(S)}${heatpumpCard(S)}</div>
</div></main>`;
}
