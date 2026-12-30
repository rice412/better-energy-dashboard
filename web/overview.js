import { batterieHtml, moreBtn } from './einfach.js';
import { fmt, snAttr } from './util.js';
import { sensorKeys } from './sensor.js';
import { flowGridHtml, flowListHtml, flowNodes, priceLevel } from './flow.js';
import { layoutFor, gridHtml } from './layout.js';
import { priceChartCard } from './pricechart.js';
import { innerGrid } from './inner.js';
import { fensterCard, hinweiseCard } from './planen.js';
import { energyControlHtml } from './esteuer.js';
import { controlModal, controlNote } from './steuerung.js';
import { ersparnisCard, fahrplanCard, ladeListeCard, ladeSummeCard, verbrauchCard } from './batterie.js';
import { jahrCard, monateCard, prognoseCard, tabelleCard } from './statistik.js';

function kpis(S) {
  const E = S.energy || {};
  return [
    { label: 'Netzbezug heute', value: fmt(E.grid_import_today, 1), unit: 'kWh', sub: `Einspeisung ${fmt(E.grid_export_today, 1)} kWh`, color: '#5AA9FF' },
    { label: 'Hausverbrauch', value: fmt(E.house_today, 1), unit: 'kWh', sub: 'inkl. Wärmepumpe', color: '#A78BFA' },
    { label: 'PV-Ertrag heute', value: fmt(E.pv_today, 1), unit: 'kWh', sub: `${S.pv_forecast?.snow ? 'Schnee · ' : ''}Prognose ${fmt(E.pv_forecast_today, 1)} · morgen ${fmt(E.pv_forecast_tomorrow, 1)}`, color: '#F5B73B' },
    { label: 'Kosten heute', value: fmt(E.cost_today, 2), unit: '€', sub: E.avg_price_ct != null ? `Tibber, Ø ${fmt(E.avg_price_ct, 0)} ct/kWh` : 'Tibber', color: '#3DD68C' },
  ];
}

const KPI_ORDER = { 'kpi-netz': 0, 'kpi-haus': 1, 'kpi-pv': 2, 'kpi-kosten': 3 };
// Sensoren hinter den Kennzahlen, für das Statistik-Popup
const KPI_KEYS = { 'kpi-netz': ['grid_import_today', 'grid_export_today'], 'kpi-haus': ['house_energy_today'], 'kpi-pv': ['pv_energy_today'], 'kpi-kosten': ['cost_today'] };

function kpiCard(S, id, ctx) {
  const k = kpis(S)[KPI_ORDER[id]];
  const pad = ctx.phone ? ';padding:8px 12px;justify-content:center' : '';
  const parts = {
    label: `<span class="lbl">${k.label}</span>`,
    wert: `<div style="display:flex;align-items:baseline;gap:5px"><span class="num" style="font-size:${ctx.phone ? 22 : 26}px">${k.value}</span><span style="font-size:13px;color:var(--mute)">${k.unit}</span></div>`,
    sub: `<span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${k.sub}</span>`,
  };
  const own = innerGrid(`uebersicht.${id}`, parts, ctx, 4);
  return `<div class="card"${snAttr(sensorKeys(S, ...KPI_KEYS[id]), k.label)} style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px;border-top:3px solid ${k.color}${pad}">${own || `${parts.label}${parts.wert}${parts.sub}`}</div>`;
}

function flowCard(S, ctx) {
  const lvl = priceLevel(S);
  const pricePill = S.price?.now != null ? `<span class="pill" style="background:${lvl.bg};color:${lvl.color}">Preis ${lvl.text ? lvl.text + ' · ' : ''}${fmt(S.price.now, 1)} ct/kWh</span>` : '';
  const head = `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="lbl">Energiefluss · jetzt</span>${pricePill}${ctx.phone ? '' : '<span class="k" style="margin-left:auto">Lichtstrahl = Flussrichtung</span>'}</div>`;
  if (ctx.w < 480) {
    // schmale Karte: Liste statt Diagramm, bleibt lesbar
    return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:6px;padding:12px 14px">${head}${flowListHtml(S)}</section>`;
  }
  const W = Math.max(200, ctx.w - 32), H = Math.max(120, ctx.h - 28 - 34 - 8);
  const own = innerGrid('uebersicht.fluss', { kopf: head, diagramm: (z) => { const w = Math.max(120, z.w), h = Math.max(80, z.h); return `<div style="flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center"><div style="width:${w}px;height:${h}px;position:relative">${flowGridHtml(S, w, h, flowNodes(w, h))}</div></div>`; } }, ctx);
  if (own) return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px">${own}</section>`;
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px">${head}
<div style="flex:1 1 0;min-height:0;display:flex;align-items:center;justify-content:center"><div style="width:${W}px;height:${H}px;position:relative">${flowGridHtml(S, W, H, flowNodes(W, H))}</div></div></section>`;
}

const CARDS = {
  'kpi-netz': kpiCard, 'kpi-haus': kpiCard, 'kpi-pv': kpiCard, 'kpi-kosten': kpiCard,
  fluss: (S, H, U, ctx) => flowCard(S, ctx),
  preis: (S, H, U, ctx) => priceChartCard(S, H, U, ctx),
};

export const E_TABS = [['jetzt', 'Jetzt'], ['planen', 'Planen'], ['batterie', 'Batterie'], ['laden', 'Ladungen'], ['statistik', 'Statistik'], ['steuerung', 'Steuerung']];
const PLAN = { fenster: (S, U, ctx) => fensterCard(S, ctx), hinweise: (S, U, ctx) => hinweiseCard(S, ctx, U) };
const BAT = { fahrplan: fahrplanCard, ersparnis: ersparnisCard, verbrauch: verbrauchCard };
const LADEN = { summe: ladeSummeCard, liste: ladeListeCard };
const STAT = { jahr: (S, U, ctx) => jahrCard(U, ctx), monate: (S, U, ctx) => monateCard(U, ctx), tabelle: (S, U, ctx) => tabelleCard(U, ctx), prognose: (S, U, ctx) => prognoseCard(U, ctx) };

/** Energie-Seite mit Reitern: Jetzt (Übersicht), Planen (Zeitfenster, Hinweise), Statistik (Monate, Jahr), Steuerung (Batterie, Wallbox). */
export function overviewHtml(S, H, U, profile = 'tablet') {
  const phone = profile === 'phone';
  const tab = E_TABS.some((t) => t[0] === U.eTab) ? U.eTab : 'jetzt';
  const tabs = E_TABS.map(([id, label]) => `<button type="button" role="tab" class="nav3d" aria-selected="${tab === id}" data-act="etab:${id}" style="justify-content:center;flex:none;height:38px;padding:0 ${phone ? 14 : 20}px;border-radius:11px">${label}</button>`).join('');
  const bar = `<div style="flex:0 0 ${phone ? 'auto' : '50px'};display:flex;align-items:center;gap:12px"><div role="tablist" aria-label="Bereich" style="display:flex;gap:8px;padding:5px 7px 8px;border-radius:16px;background:var(--tile);${phone ? 'overflow-x:auto' : ''}">${tabs}</div>${tab === 'steuerung' && !phone ? `<div style="margin-left:auto;display:flex;align-items:center;gap:12px">${controlNote(U)}${moreBtn(U, 'e')}</div>` : ''}</div>`;
  let body;
  if (tab === 'planen') body = gridHtml(profile, layoutFor(profile, 'e-plan'), (id, ctx) => PLAN[id]?.(S, U, ctx) || '', { inner: true });
  else if (tab === 'batterie') body = gridHtml(profile, layoutFor(profile, 'e-batterie'), (id, ctx) => BAT[id]?.(S, U, ctx) || '', { inner: true });
  else if (tab === 'laden') body = gridHtml(profile, layoutFor(profile, 'e-laden'), (id, ctx) => LADEN[id]?.(S, U, ctx) || '', { inner: true });
  else if (tab === 'statistik') body = gridHtml(profile, layoutFor(profile, 'e-stat'), (id, ctx) => STAT[id]?.(S, U, ctx) || '', { inner: true });
  else if (tab === 'steuerung') {
    const more = !!U.mehr?.e;
    body = more ? energyControlHtml(S, U, profile) : batterieHtml(S, U, profile);
    if (phone) body = `${controlNote(U)}${more ? moreBtn(U, 'e', true) + body : body + moreBtn(U, 'e', true)}`;
  }
  else {
    body = gridHtml(profile, layoutFor(profile, 'uebersicht'), (id, ctx) => {
      const f = CARDS[id];
      if (!f) return '';
      return id.startsWith('kpi-') ? f(S, id, ctx) : f(S, H, U, ctx);
    }, { inner: true });
  }
  return `<main style="position:relative;flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;flex-direction:column;gap:${phone ? 10 : 14}px;padding:${phone ? 12 : 14}px;box-sizing:border-box">
${bar}
${body}${tab === 'steuerung' ? controlModal(U) : ''}</main>`;
}
