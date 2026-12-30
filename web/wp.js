import { esc, fmt, snAttr } from './util.js';
import { sensorKeys } from './sensor.js';
import { layoutFor, gridHtml as cardGrid } from './layout.js';
import { innerGrid } from './inner.js';
import { AX, axisOf, gridHtml, chip, tipHtml, tipRow } from './charts.js';
import { controlHtml, controlNote, controlModal } from './steuerung.js';
import { wwHtml } from './wwauto.js';
import { modiHtml } from './wwmodi.js';
import { moreBtn, waermepumpeHtml } from './einfach.js';
import { zMin, zNum } from './ziel.js';

const HEAT = '#FF7A59', WARM = '#5AA9FF', AUX = '#F5B73B', COP = '#3DD68C', FLOW = '#FFB300', OUT = '#64B5F6', RET = '#C084FC';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ddmm = (ms) => { const d = new Date(ms); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`; };
const kwh = (v, d = 0) => (v == null ? '–' : `${fmt(v, d)} kWh`);
const deg = (v, d = 1) => (v == null ? '–' : `${fmt(v, d)} °C`);

export const WP_TABS = [['live', 'Jetzt'], ['ctl', 'Steuerung'], ['ww', 'Warmwasser'], ['stat', 'Statistik']];
const MORE = { ctl: 'wp', ww: 'ww' };   // Reiter mit „Weitere Einstellungen“ und ihr Merker

// --- Zeichnung des Außengeräts (neutral, technisch) ---------------------------------

function unitSvg(running, rpm) {
  const blades = [0, 1, 2, 3, 4].map((k) => `<path d="M78 74C84 56 98 51 107 57C104 69 92 77 78 74Z" fill="${running ? HEAT : 'var(--mute)'}" fill-opacity="${running ? 0.85 : 0.45}" transform="rotate(${k * 72} 78 74)"/>`).join('');
  const louvers = Array.from({ length: 9 }, (_, k) => `<line x1="140" y1="${36 + k * 10}" x2="176" y2="${36 + k * 10}" stroke="var(--mute)" stroke-opacity=".55" stroke-width="2.2" stroke-linecap="round"/>`).join('');
  const dur = rpm ? Math.max(0.9, 3.6 - (rpm / 100) * 2.4).toFixed(2) : 3;
  return `<svg viewBox="0 0 200 150" width="100%" height="100%" role="img" aria-label="Wärmepumpe Außengerät" style="display:block">
<ellipse cx="100" cy="141" rx="84" ry="5" fill="#000" opacity=".25"/>
<rect x="26" y="130" width="14" height="8" rx="2" fill="var(--mute)" opacity=".6"/><rect x="160" y="130" width="14" height="8" rx="2" fill="var(--mute)" opacity=".6"/>
<rect x="10" y="18" width="180" height="112" rx="10" fill="var(--tile)" stroke="var(--mute)" stroke-opacity=".55" stroke-width="1.6"/>
<rect x="10" y="18" width="180" height="10" rx="5" fill="var(--mute)" opacity=".18"/>
<circle cx="78" cy="74" r="46" fill="var(--inner)" stroke="var(--mute)" stroke-opacity=".6" stroke-width="1.6"/>
<g class="${running ? 'spin' : ''}" style="transform-origin:78px 74px;--spin:${dur}s">${blades}<circle cx="78" cy="74" r="7" fill="var(--mute)"/></g>
<g stroke="var(--mute)" stroke-opacity=".5" fill="none" stroke-width="1.2"><circle cx="78" cy="74" r="40"/><circle cx="78" cy="74" r="30"/><circle cx="78" cy="74" r="20"/><path d="M78 28V120M32 74H124M45 41L111 107M111 41L45 107"/></g>
<line x1="132" y1="30" x2="132" y2="124" stroke="var(--mute)" stroke-opacity=".35"/>
${louvers}
<circle cx="170" cy="25" r="3" fill="${running ? COP : 'var(--mute)'}" opacity="${running ? 1 : 0.5}"/>
</svg>`;
}

function unitFigure(H, photo) {
  const running = (H.power || 0) > 50;
  const art = photo
    ? '<img src="api/hp/image" alt="Wärmepumpe" style="width:100%;height:100%;object-fit:cover;border-radius:10px;display:block">'
    : unitSvg(running, H.compressor);
  return `<div style="flex:0 0 190px;height:160px">${art}</div>`;
}

// --- Live -----------------------------------------------------------------------------

const SER24 = [
  { id: 'power', label: 'Leistung', color: HEAT },
  { id: 'flow', label: 'Vorlauf', color: FLOW },
  { id: 'ret', label: 'Rücklauf', color: RET },
  { id: 'outdoor', label: 'Außen', color: OUT },
  { id: 'ww', label: 'Warmwasser', color: WARM },
];

function polyline(vals, Y, color, w = 2.2) {
  const segs = [];
  let cur = [];
  vals.forEach((v, i) => {
    if (v == null) { if (cur.length) segs.push(cur); cur = []; return; }
    cur.push(`${(((i + 0.5) / vals.length) * 960).toFixed(1)},${Y(v).toFixed(2)}`);
  });
  if (cur.length) segs.push(cur);
  return segs.map((s) => `<polyline vector-effect="non-scaling-stroke" points="${s.join(' ')}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
}

function rightAxis(ax, unit = '°C') {
  return ax.ticks.map((v) => `<span style="position:absolute;left:100%;margin-left:6px;top:${(((ax.max - v) / (ax.max - ax.min)) * 100).toFixed(2)}%;transform:translateY(-50%);font-size:10px;line-height:1;color:var(--mute);pointer-events:none">${fmt(v, 0)}</span>`).join('')
    + `<span style="position:absolute;left:100%;margin-left:6px;top:-15px;font-size:10px;line-height:1;color:var(--mute);pointer-events:none">${unit}</span>`;
}

function chart24(D, U) {
  const n = D?.power?.length || 24;
  const on = (id) => U.hpSeries[id];
  const kws = (D?.power || []).map((w) => (w == null ? null : w / 1000));
  const pAx = axisOf(0, Math.max(1, ...kws.filter((v) => v != null)) * 1.05);
  const tVals = ['flow', 'ret', 'outdoor', 'ww'].filter(on).flatMap((k) => (D?.[k] || []).filter((v) => v != null));
  const tAx = axisOf(Math.min(0, ...tVals, 0), Math.max(30, ...tVals) + 2);
  const Yt = (v) => ((tAx.max - v) / (tAx.max - tAx.min)) * 100;
  const bars = on('power') ? kws.map((v, i) => (v == null ? '' : `<div style="position:absolute;left:${((i + 0.12) / n) * 100}%;width:${(0.76 / n) * 100}%;bottom:0;height:${Math.max(0.6, (v / pAx.max) * 100)}%;border-radius:3px 3px 0 0;background:${HEAT};opacity:.6;pointer-events:none"></div>`)).join('') : '';
  const lines = SER24.filter((s) => s.id !== 'power' && on(s.id)).map((s) => polyline(D?.[s.id] || [], Yt, s.color)).join('');
  const sel = U.sel.hp24 != null && U.sel.hp24 < n ? U.sel.hp24 : null;
  let tip = '';
  if (sel != null) {
    const x = ((sel + 0.5) / n) * 100;
    const t0 = D.start + sel * 3600000;
    const rows = SER24.map((s) => {
      const v = D?.[s.id]?.[sel];
      const txt = v == null ? '–' : s.id === 'power' ? `${fmt(v / 1000, 2)} kW` : `${fmt(v, 1)} °C`;
      return tipRow(s.color, s.label, txt, !on(s.id));
    }).join('');
    tip = tipHtml(x, `${hhmm(t0)} – ${hhmm(t0 + 3600000)} Uhr · Mittelwert`, rows);
  }
  const ticks = [0, 4, 8, 12, 16, 20].map((i) => `<span style="position:absolute;left:${(i / n) * 100}%;font-size:10px;color:var(--mute)">${D ? hhmm(D.start + i * 3600000) : ''}</span>`).join('');
  const empty = !D ? '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--mute);pointer-events:none">Verlauf wird geladen …</div>' : '';
  const chips = SER24.map((s) => chip(`hpser:${s.id}`, s.label, s.color, !!on(s.id))).join('');
  return `<div style="display:flex;gap:4px;flex-wrap:nowrap">${chips}</div>
<div style="position:relative;flex:1 1 0;min-height:0;margin:16px 34px 0 ${AX}px">${gridHtml(pAx, 'kW')}${rightAxis(tAx)}
<div style="position:absolute;inset:0;pointer-events:none">${bars}</div>
<svg viewBox="0 0 960 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;position:absolute;inset:0;pointer-events:none" role="img" aria-label="Kompressorleistung und Temperaturen der letzten 24 Stunden">${lines}</svg>${empty}
<div data-chart="hp24" data-n="${n}" style="position:absolute;inset:0;touch-action:none;cursor:crosshair"></div>${tip}</div>
<div style="position:relative;height:12px;margin:0 34px 0 ${AX}px">${ticks}</div>`;
}

const tile = (k, v, s = '', sn = '', z = null) => `<div class="tile"${sn}><span class="k">${k}</span><span ${zNum(z)} style="font-size:16px;white-space:nowrap">${v}</span><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s || '&nbsp;'}</span></div>`;

function pill(H) {
  const running = (H.power || 0) > 50;
  const txt = running ? `Kompressor läuft${H.activity ? ' · ' + esc(H.activity) : ''} · ${fmt((H.power || 0) / 1000, 2)} kW` : `Kompressor aus${H.activity && H.activity !== 'aus' ? ' · ' + esc(H.activity) : ''}`;
  return `<span class="pill" style="margin-left:auto;background:${running ? 'rgba(61,214,140,.14)' : 'rgba(255,255,255,.06)'};color:${running ? COP : 'var(--soft)'};font-size:12px;padding:6px 12px">${txt}</span>`;
}

function liveParts(S, U, ctx = {}) {
  const H = S.hp;
  const D = U.hp24;
  const pw = (D?.power || []).filter((v) => v != null);
  const avg = pw.length ? pw.reduce((a, b) => a + b, 0) / pw.length : null;
  const sum = pw.length ? pw.reduce((a, b) => a + b, 0) / 1000 : null; // 1 h pro Wert
  const flowMax = (D?.flow || []).filter((v) => v != null);
  const outs = (D?.outdoor || []).filter((v) => v != null);
  const kpis = [
    ['Ø Leistung', avg == null ? '–' : `${fmt(avg / 1000, 2)} kW`],
    ['Strom 24 h', kwh(sum, 1)],
    ['Vorlauf max.', flowMax.length ? deg(Math.max(...flowMax)) : '–'],
    ['Außen min. / max.', outs.length ? `${fmt(Math.min(...outs), 0)} / ${fmt(Math.max(...outs), 0)} °C` : '–'],
  ];
  const err = H.last_error ? `<div style="padding:8px 12px;border-radius:10px;background:rgba(245,183,59,.1);color:${AUX};font-size:12px;line-height:1.4"><b>Letzter Fehler:</b> ${esc(H.last_error)}</div>` : '';
  const kpiTile = (k, v) => `<div class="tile"><span class="k">${k}</span><span class="num" style="font-size:17px">${v}</span></div>`;
  const sp = {
    kopf: `<div style="display:flex;align-items:center"><span class="lbl">Status jetzt</span><span class="k" style="margin-left:auto">${H.compressor != null ? `Drehzahl ${fmt(H.compressor, 0)} %` : ''}</span></div>`,
    figur: `<div style="display:flex;align-items:center;gap:16px;border-radius:12px;padding:6px 12px;background:radial-gradient(ellipse at 30% 50%,rgba(255,122,89,.14),rgba(255,122,89,0) 70%)">
${unitFigure(H, U.hpPhoto)}
<div style="display:flex;flex-direction:column"${snAttr(sensorKeys(S, 'heatpump_power', 'heatpump_compressor'), 'Wärmepumpe')}><span class="k">Kompressorleistung</span><span><b class="num" style="font-size:36px">${H.power == null ? '–' : fmt(H.power / 1000, 2)}</b> <span style="font-size:14px;color:var(--soft)">kW</span></span><span class="k">${H.delta_t != null ? `Spreizung ${fmt(H.delta_t, 1)} K` : ''}</span></div>
</div>`,
    vorlauf: tile('Vorlauf', deg(H.flow_temp), 'Heizkreis', snAttr(sensorKeys(S, 'heatpump_flow_temp', 'heatpump_return_temp'), 'Vorlauf und Rücklauf')),
    ruecklauf: tile('Rücklauf', deg(H.return_temp), 'Heizkreis', snAttr(sensorKeys(S, 'heatpump_return_temp', 'heatpump_flow_temp'), 'Rücklauf und Vorlauf')),
    aussen: tile('Außentemperatur', deg(H.outdoor_temp), '', snAttr(sensorKeys(S, 'outdoor_temp'), 'Außentemperatur')),
    ww: tile('Warmwasser', deg(H.ww_temp), H.ww_setpoint != null ? `Soll ${fmt(H.ww_setpoint, 0)} °C${H.ww_charging ? ' · lädt' : ''}` : '', snAttr(sensorKeys(S, 'heatpump_ww_temp', 'heatpump_ww_temp_internal'), 'Warmwasser'), zMin(H.ww_temp, H.ww_setpoint)),
    heiz: tile('Heizbetrieb', H.heating_active == null ? '–' : H.heating_active ? 'aktiv' : 'aus', H.silent ? `Silentmodus ${esc(H.silent)}` : ''),
    zusatz: tile('Zusatzheizer', H.aux ? esc(H.aux) : '–', ''),
    fehler: err,
  };
  const ownS = innerGrid('wp-live.status', sp, ctx);
  const status = `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:10px;min-height:0">
${ownS || `${sp.kopf}
${sp.figur}
<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">
${sp.vorlauf}${sp.ruecklauf}
${sp.aussen}${sp.ww}
${sp.heiz}${sp.zusatz}
</div>
${sp.fehler}`}
</section>`;
  const vp = {
    kopf: `<div style="display:flex;align-items:center"><span class="lbl">Letzte 24 Stunden</span><span class="k" style="margin-left:auto">Stundenmittel · antippen für Details</span></div>`,
    k0: kpiTile(kpis[0][0], kpis[0][1]), k1: kpiTile(kpis[1][0], kpis[1][1]), k2: kpiTile(kpis[2][0], kpis[2][1]), k3: kpiTile(kpis[3][0], kpis[3][1]),
    diagramm: chart24(D, U),
  };
  const ownV = innerGrid('wp-live.verlauf', vp, ctx);
  const verlauf = `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px;min-height:0">
${ownV || `${vp.kopf}
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${vp.k0}${vp.k1}${vp.k2}${vp.k3}</div>
${vp.diagramm}`}
</section>`;
  return { status, verlauf };
}


function liveTab(S, U, profile) {
  return cardGrid(profile, layoutFor(profile, 'wp-live'), (id, ctx) => liveParts(S, U, ctx)[id] || '', { inner: true, rows: 12 });
}

// --- Statistik ------------------------------------------------------------------------

function daysChart(DD, U) {
  const days = DD?.days || [];
  const n = Math.max(days.length, 1);
  const tot = days.map((d) => (d.cons == null ? null : d.cons + (d.aux || 0)));
  const kAx = axisOf(0, Math.max(5, ...tot.filter((v) => v != null)) * 1.08);
  const cops = days.map((d) => d.cop);
  const cAx = axisOf(0, Math.max(5, ...cops.filter((v) => v != null)) + 0.5);
  const Yc = (v) => ((cAx.max - v) / (cAx.max - cAx.min)) * 100;
  const bars = days.map((d, i) => {
    if (d.cons == null) return '';
    const parts = [[d.heat, HEAT], [d.ww, WARM], [Math.max(0, d.cons - (d.heat || 0) - (d.ww || 0)) + (d.aux || 0), AUX]];
    let acc = 0;
    const segs = parts.map(([v, c]) => {
      const h = ((v || 0) / kAx.max) * 100;
      const el = `<div style="position:absolute;left:0;right:0;bottom:${acc}%;height:${h}%;background:${c};opacity:.75"></div>`;
      acc += h;
      return el;
    }).join('');
    return `<div style="position:absolute;left:${((i + 0.14) / n) * 100}%;width:${(0.72 / n) * 100}%;top:0;bottom:0;pointer-events:none;border-radius:3px 3px 0 0;overflow:hidden">${segs}</div>`;
  }).join('');
  const line = polyline(cops, Yc, COP, 2.4);
  const sel = U.sel.hpd != null && U.sel.hpd < days.length ? U.sel.hpd : null;
  let tip = '';
  if (sel != null) {
    const d = days[sel];
    tip = tipHtml(((sel + 0.5) / n) * 100, `${ddmm(d.start)} ${d.start && new Date(d.start).toDateString() === new Date().toDateString() ? '(heute, unvollständig)' : ''}`,
      tipRow(HEAT, 'Heizen', kwh(d.heat, 1)) + tipRow(WARM, 'Warmwasser', kwh(d.ww, 1)) + tipRow(AUX, 'Zusatzheizer / Rest', kwh(Math.max(0, (d.cons || 0) - (d.heat || 0) - (d.ww || 0)) + (d.aux || 0), 1))
      + tipRow('', 'Strom gesamt', kwh(d.cons == null ? null : d.cons + (d.aux || 0), 1)) + tipRow('', 'Wärme', kwh(d.supply, 1)) + tipRow(COP, 'Arbeitszahl', d.cop == null ? '–' : fmt(d.cop, 2)));
  }
  const ticks = days.map((d, i) => (i % 2 === 0 || n < 8 ? `<span style="position:absolute;left:${((i + 0.5) / n) * 100}%;transform:translateX(-50%);font-size:10px;color:var(--mute)">${ddmm(d.start)}</span>` : '')).join('');
  const empty = !DD ? '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--mute);pointer-events:none">Tageswerte werden geladen …</div>' : '';
  return `<div style="position:relative;flex:1 1 0;min-height:0;margin:16px 34px 0 ${AX}px">${gridHtml(kAx, 'kWh')}${rightAxis(cAx, 'COP')}
${bars}<svg viewBox="0 0 960 100" preserveAspectRatio="none" width="100%" height="100%" style="display:block;position:absolute;inset:0;pointer-events:none" role="img" aria-label="Täglicher Stromverbrauch und Arbeitszahl">${line}</svg>${empty}
<div data-chart="hpd" data-n="${n}" style="position:absolute;inset:0;touch-action:none;cursor:crosshair"></div>${tip}</div>
<div style="position:relative;height:12px;margin:0 34px 0 ${AX}px">${ticks}</div>`;
}

function statParts(S, U, ctx = {}) {
  const H = S.hp, E = H.energy || {};
  const stat = [
    ['Strom gesamt', fmt((E.total || 0) + (E.aux || 0), 0), 'kWh', HEAT, 'Kompressor und Zusatzheizer'],
    ['Wärme gesamt', fmt(E.heat_total, 0), 'kWh', WARM, 'abgegeben'],
    ['Arbeitszahl gesamt', H.cop == null ? '–' : fmt(H.cop, 2), '', COP, 'Wärme durch Strom'],
    ['Kompressorstarts', H.starts == null ? '–' : fmt(H.starts, 0), '', AUX, 'seit Inbetriebnahme'],
    ['Betriebsstunden', H.runtime_h == null ? '–' : fmt(H.runtime_h, 0), 'h', OUT, 'Wärmepumpe gesamt'],
    ['Zusatzheizer', fmt(E.aux, 0), 'kWh', RET, 'Strom gesamt'],
  ].map(([k, v, u, c, sb], i) => {
    const kp = {
      label: `<span class="lbl" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${k}</span>`,
      wert: `<div style="display:flex;align-items:baseline;gap:5px"><span class="num" style="font-size:26px">${v}</span><span style="font-size:12px;color:var(--mute)">${u}</span></div>`,
      sub: `<span class="k">${sb}</span>`,
    };
    const own = innerGrid(`wp-stat.k${i}`, kp, ctx, 4);
    return `<section class="card" style="display:flex;flex-direction:column;gap:3px;border-top:3px solid ${c}">${own || `${kp.label}${kp.wert}${kp.sub}`}</section>`;
  });
  const comp = (E.heating || 0) + (E.ww || 0);
  const heatPct = comp ? Math.round(((E.heating || 0) / comp) * 100) : 0;
  const heatC = E.heat_heating != null && E.heating ? E.heat_heating / E.heating : null;
  const wwC = E.heat_ww != null && E.ww ? E.heat_ww / E.ww : null;
  const counters = [
    ['Wärme Heizen', kwh(E.heat_heating)], ['Wärme Warmwasser', kwh(E.heat_ww)],
    ['Arbeitszahl Heizen', heatC == null ? '–' : fmt(heatC, 2)], ['Arbeitszahl Warmwasser', wwC == null ? '–' : fmt(wwC, 2)],
  ].map(([k, v]) => `<div style="display:flex;gap:10px;font-size:12px;padding:7px 0;border-top:1px solid var(--line)"><span style="color:var(--soft)">${k}</span><span class="num" style="margin-left:auto;font-size:13px">${v}</span></div>`).join('');
  const days = U.hpd?.days || [];
  const sumC = days.reduce((a, d) => a + (d.cons == null ? 0 : d.cons + (d.aux || 0)), 0);
  const sumS = days.reduce((a, d) => a + (d.supply || 0), 0);
  const avg15 = days.length && sumC > 0 ? `Ø ${fmt(sumC / days.length, 1)} kWh/Tag · Arbeitszahl ${fmt(sumS / sumC, 2)}` : '';
  const tp = {
    kopf: `<div style="display:flex;align-items:center"><span class="lbl">Tagesverbrauch und Arbeitszahl · 15 Tage</span><span class="k" style="margin-left:auto">${avg15}</span></div>`,
    diagramm: `<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column">${daysChart(U.hpd, U)}</div>`,
    legende: `<div style="display:flex;flex-wrap:wrap;gap:4px 18px;font-size:11px;color:var(--soft)">
<span style="display:flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:3px;background:${HEAT}"></span>Heizen</span>
<span style="display:flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:3px;background:${WARM}"></span>Warmwasser</span>
<span style="display:flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:3px;background:${AUX}"></span>Zusatzheizer / Rest</span>
<span style="display:flex;align-items:center;gap:5px"><span style="width:12px;height:3px;background:${COP}"></span>Arbeitszahl (rechte Achse)</span>
<span class="k">Letzter Tag ist heute, noch nicht vollständig.</span></div>`,
  };
  const ownT = innerGrid('wp-stat.tage', tp, ctx);
  const tage = `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px;min-height:0">
${ownT || `${tp.kopf}
${daysChart(U.hpd, U)}
${tp.legende}`}
</section>`;
  const sp2 = {
    kopf: `<span class="lbl">Wofür der Strom geht</span>`,
    ring: `<div style="display:flex;align-items:center;gap:16px">
<div style="flex:0 0 112px;height:112px;border-radius:50%;background:conic-gradient(${HEAT} 0 ${heatPct}%,${WARM} ${heatPct}% 100%);display:flex;align-items:center;justify-content:center"><div style="width:80px;height:80px;border-radius:50%;background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center"><span class="num" style="font-size:20px">${comp ? 100 - heatPct : '–'} %</span><span style="font-size:10px;color:var(--mute)">Warmwasser</span></div></div>
<div style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--soft)">
<span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:${HEAT}"></span>Heizen ${kwh(E.heating)}</span>
<span style="display:flex;align-items:center;gap:6px"><span style="width:10px;height:10px;border-radius:3px;background:${WARM}"></span>Warmwasser ${kwh(E.ww)}</span>
<span class="k">nur Kompressor, gesamt</span></div></div>`,
    zaehler: `<div style="display:flex;flex-direction:column">${counters}</div>`,
  };
  const ownR = innerGrid('wp-stat.strom', sp2, ctx);
  const strom = `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:12px">
${ownR || `${sp2.kopf}
${sp2.ring}
${sp2.zaehler}`}
</section>`;
  return { ...Object.fromEntries(stat.map((h, i) => [`k${i}`, h])), tage, strom };
}

function statTab(S, U, profile) {
  return cardGrid(profile, layoutFor(profile, 'wp-stat'), (id, ctx) => statParts(S, U, ctx)[id] || '', { inner: true, rows: 12 });
}

// --- Warmwasser -----------------------------------------------------------------------

function wwTab(S, U, profile) {
  return wwHtml(S, U, profile);
}

// --- Seite ----------------------------------------------------------------------------

export function wpHtml(S, U, profile = 'tablet') {
  const H = S.hp || {};
  const phone = profile === 'phone';
  const tabs = WP_TABS.map(([id, label]) => {
    const on = U.wpTab === id;
    return `<button type="button" role="tab" class="nav3d" aria-selected="${on}" data-act="wptab:${id}" style="justify-content:center;flex:none;height:38px;padding:0 ${phone ? 14 : 20}px;border-radius:11px">${label}</button>`;
  }).join('');
  const mk = MORE[U.wpTab], more = !!(mk && U.mehr?.[mk]);
  let body = U.wpTab === 'stat' ? statTab(S, U, profile) : U.wpTab === 'ww' ? (more ? modiHtml(S, U, profile) : wwTab(S, U, profile)) : U.wpTab === 'ctl' ? (more ? controlHtml(S, U, profile) : waermepumpeHtml(S, U, profile)) : liveTab(S, U, profile);
  if (phone && mk) body = more ? moreBtn(U, mk, true) + body : body + moreBtn(U, mk, true);
  const note = controlNote(U) || pill(H);
  const bar = phone
    ? `<div role="tablist" aria-label="Bereich" style="display:flex;gap:8px;padding:5px 7px 8px;border-radius:16px;background:var(--tile);overflow-x:auto;flex:none">${tabs}</div>${note.replace('margin-left:auto;', 'align-self:flex-start;')}`
    : `<div style="flex:0 0 50px;display:flex;align-items:center;gap:12px"><div role="tablist" aria-label="Bereich" style="display:flex;gap:8px;padding:5px 7px 8px;border-radius:16px;background:var(--tile)">${tabs}</div><div style="margin-left:auto;display:flex;align-items:center;gap:12px">${note}${mk ? moreBtn(U, mk) : ''}</div></div>`;
  const modal = controlModal(U);
  return `<main style="position:relative;flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;flex-direction:column;gap:${phone ? 10 : 14}px;padding:${phone ? 12 : 14}px;box-sizing:border-box">
${bar}
${body}${modal}</main>`;
}
