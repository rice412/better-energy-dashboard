import { fmt } from './util.js';
import { flowHtml, priceLevel } from './flow.js';
import { priceChartCard } from './pricechart.js';

function kpis(S) {
  const E = S.energy || {};
  return [
    { label: 'Netzbezug heute', value: fmt(E.grid_import_today, 1), unit: 'kWh', sub: `Einspeisung ${fmt(E.grid_export_today, 1)} kWh`, color: '#5AA9FF' },
    { label: 'Hausverbrauch', value: fmt(E.house_today, 1), unit: 'kWh', sub: 'inkl. Wärmepumpe', color: '#A78BFA' },
    { label: 'PV-Ertrag heute', value: fmt(E.pv_today, 1), unit: 'kWh', sub: `Prognose ${fmt(E.pv_forecast_today, 1)} · morgen ${fmt(E.pv_forecast_tomorrow, 1)}`, color: '#F5B73B' },
    { label: 'Kosten heute', value: fmt(E.cost_today, 2), unit: '€', sub: E.avg_price_ct != null ? `Tibber, Ø ${fmt(E.avg_price_ct, 0)} ct/kWh` : 'Tibber', color: '#3DD68C' },
  ];
}

export function overviewHtml(S, H, U) {
  const lvl = priceLevel(S);
  const kp = kpis(S).map((k) => `<div class="card" style="flex:1 1 0;min-width:0;padding:8px 14px;display:flex;align-items:center;gap:10px;border-top:3px solid ${k.color}"><div style="display:flex;flex-direction:column;min-width:0"><span class="lbl">${k.label}</span><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${k.sub}</span></div><div style="margin-left:auto;display:flex;align-items:baseline;gap:4px"><span class="num" style="font-size:24px">${k.value}</span><span style="font-size:12px;color:var(--mute)">${k.unit}</span></div></div>`).join('');
  const pricePill = S.price?.now != null ? `<span class="pill" style="background:${lvl.bg};color:${lvl.color}">Preis ${lvl.text ? lvl.text + ' · ' : ''}${fmt(S.price.now, 1)} ct/kWh</span>` : '';
  return `<main style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:14px;padding:14px;box-sizing:border-box">
<section aria-label="Heute" style="flex:0 0 auto;display:flex;gap:14px">${kp}</section>
<div style="flex:1 1 0;min-height:0;display:flex;gap:14px">
<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:8px"><span class="lbl">Energiefluss · jetzt</span>${pricePill}<span class="k" style="margin-left:auto">Lichtstrahl = Flussrichtung</span></div>
<div style="flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center"><div style="width:580px;height:580px;position:relative">${flowHtml(S)}</div></div>
</section>
${priceChartCard(S, H, U)}
</div></main>`;
}
