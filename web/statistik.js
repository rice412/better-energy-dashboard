// Energie · Statistik: Autarkie, Eigenverbrauch, Kosten und Einspeisung je Monat, mit Vergleich zum Vorjahr.
// Daten von /api/energy/stats (Langzeitstatistik von Home Assistant, eine Stunde zwischengespeichert).
import { esc, fmt } from './util.js';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
// Kennzahlen: Schlüssel, Name, Einheit, Nachkommastellen, Farbe, ob mehr besser ist (für Pfeilfarbe)
export const METRICS = [
  ['autarky', 'Autarkie', '%', 0, '#3DD68C', true],
  ['self_use', 'Eigenverbrauch', '%', 0, '#F5B73B', true],
  ['cost', 'Kosten', '€', 0, '#EF5350', false],
  ['exp', 'Einspeisung', 'kWh', 0, '#5AA9FF', true],
  ['pv', 'PV-Ertrag', 'kWh', 0, '#F5B73B', true],
  ['imp', 'Netzbezug', 'kWh', 0, '#A78BFA', false],
];
const metric = (k) => METRICS.find((m) => m[0] === k) || METRICS[0];

let loading = false;
/** Daten laden, wenn sie fehlen oder älter als 30 Minuten sind. Ruft danach draw auf. */
export async function loadStats(ui, draw) {
  if (loading || (ui.estat && Date.now() - ui.estat.at < 30 * 60e3)) return;
  loading = true;
  try {
    const r = await fetch(ui.api('api/energy/stats'));
    const j = await r.json().catch(() => ({}));
    ui.estat = r.ok ? { at: Date.now(), data: j } : { at: Date.now() - 25 * 60e3, err: typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}` };
  } catch (e) {
    ui.estat = { at: Date.now() - 25 * 60e3, err: String(e.message || e) };
  }
  loading = false;
  draw();
}

const wait = (ui) => (ui.estat?.err ? `<div class="cv-err" role="alert">${esc(ui.estat.err)}</div>` : '<div class="sn-msg">Lädt …</div>');

/** Wert mit Einheit. Prozent ohne Leerzeichen-Probleme, Euro mit Komma. */
function val(m, v, digits) {
  if (v == null) return '–';
  const d = digits ?? m[3];
  return m[2] === '€' ? `${fmt(v, d)} €` : `${fmt(v, d)} ${m[2]}`;
}

/** Änderung zum Vorjahr: bei Prozenten in Punkten, sonst in Prozent. Grün, wenn es besser geworden ist. */
function delta(m, now, prev) {
  if (now == null || prev == null) return '';
  const pts = m[2] === '%';
  const d = pts ? now - prev : prev ? ((now - prev) / prev) * 100 : null;
  if (d == null || !Number.isFinite(d)) return '';
  const good = (d >= 0) === m[5];
  const arrow = Math.abs(d) < 0.5 ? '→' : d > 0 ? '↑' : '↓';
  return `<span class="es-d" style="color:${Math.abs(d) < 0.5 ? 'var(--mute)' : good ? '#3DD68C' : '#EF5350'}">${arrow} ${fmt(Math.abs(d), 0)} ${pts ? 'Pkt.' : '%'}</span>`;
}

// --- Karte: Jahr ------------------------------------------------------------------------------
export function jahrCard(ui, ctx = {}) {
  const D = ui.estat?.data;
  const head = `<div style="display:flex;align-items:center;gap:10px"><span class="lbl">${D ? `Jahr ${D.year}` : 'Jahr'}</span><span class="k" style="margin-left:auto">${D ? `Vergleich: ${D.year - 1} bis ${MONTHS[D.month - 1]}` : ''}</span></div>`;
  if (!D) return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}${wait(ui)}</section>`;
  const cur = D.this_year || {}, prev = D.last_year_same || {};
  const tiles = METRICS.map((m) => `<div class="es-k"><span class="k">${esc(m[1])}</span><b class="num" style="color:${m[4]}">${val(m, cur[m[0]])}</b><span class="es-sub">${delta(m, cur[m[0]], prev[m[0]])}<span class="k">${prev[m[0]] != null ? `Vorjahr ${val(m, prev[m[0]])}` : 'kein Vorjahr'}</span></span></div>`).join('');
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}<div class="es-ks${ctx.phone ? ' ph' : ''}">${tiles}</div></section>`;
}

// --- Karte: Monate (Balken, dieses Jahr gegen Vorjahr) ------------------------------------------
export function monateCard(ui, ctx = {}) {
  const D = ui.estat?.data;
  const sel = ui.estatMetric || 'autarky';
  const m = metric(sel);
  const chips = METRICS.map((x) => `<button type="button" class="nav3d es-chip${x[0] === sel ? ' on' : ''}" data-act="estm:${x[0]}" aria-pressed="${x[0] === sel}">${esc(x[1])}</button>`).join('');
  const head = `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Je Monat</span><div class="es-chips" role="group" aria-label="Kennzahl">${chips}</div></div>`;
  if (!D) return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}${wait(ui)}</section>`;
  const byMonth = Object.fromEntries((D.months || []).map((x) => [x.month, x]));
  const key = (y, i) => `${y}-${String(i + 1).padStart(2, '0')}`;
  const cur = MONTHS.map((_, i) => byMonth[key(D.year, i)]?.[sel] ?? null);
  const prev = MONTHS.map((_, i) => byMonth[key(D.year - 1, i)]?.[sel] ?? null);
  const W = Math.max(260, (ctx.w || 600) - 36), Hh = Math.max(120, (ctx.h || 360) - (ctx.phone ? 130 : 110));
  const top = m[2] === '%' ? 100 : Math.max(1, ...cur.filter((v) => v != null), ...prev.filter((v) => v != null)) * 1.12;
  const left = 34, bottom = 20, topPad = 8, plotW = W - left, plotH = Hh - bottom - topPad;
  const gw = plotW / 12, bw = Math.max(3, gw * 0.32);
  const y = (v) => topPad + plotH - (v / top) * plotH;
  const bars = MONTHS.map((name, i) => {
    const x0 = left + i * gw + gw / 2;
    const p = prev[i], c = cur[i];
    return `${p != null ? `<rect x="${(x0 - bw - 1).toFixed(1)}" y="${y(p).toFixed(1)}" width="${bw.toFixed(1)}" height="${(topPad + plotH - y(p)).toFixed(1)}" rx="2" fill="var(--track)" stroke="var(--line)"><title>${name} ${D.year - 1}: ${val(m, p, 1)}</title></rect>` : ''}`
      + `${c != null ? `<rect x="${(x0 + 1).toFixed(1)}" y="${y(c).toFixed(1)}" width="${bw.toFixed(1)}" height="${(topPad + plotH - y(c)).toFixed(1)}" rx="2" fill="${m[4]}"><title>${name} ${D.year}: ${val(m, c, 1)}</title></rect>` : ''}`
      + `<text x="${x0.toFixed(1)}" y="${Hh - 5}" font-size="10.5" fill="var(--mute)" text-anchor="middle">${name}</text>`;
  }).join('');
  const grid = [0, 0.5, 1].map((f) => `<line x1="${left}" x2="${W}" y1="${y(top * f).toFixed(1)}" y2="${y(top * f).toFixed(1)}" stroke="var(--line)"/><text x="${left - 6}" y="${(y(top * f) + 3.5).toFixed(1)}" font-size="10" fill="var(--mute)" text-anchor="end">${fmt(top * f, 0)}</text>`).join('');
  const legend = `<div class="es-leg"><span><i style="background:${m[4]}"></i>${D.year}</span><span><i style="background:var(--track);border:1px solid var(--line)"></i>${D.year - 1}</span><span class="k">${esc(m[1])} in ${esc(m[2])}</span></div>`;
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}
<svg width="${W}" height="${Hh}" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${esc(m[1])} je Monat, ${D.year} und ${D.year - 1}" style="display:block;flex:none">${grid}${bars}</svg>${legend}</section>`;
}

// --- Karte: Tabelle ---------------------------------------------------------------------------
export function tabelleCard(ui, ctx = {}) {
  const D = ui.estat?.data;
  const yr = ui.estatYear || D?.year;
  const head = `<div style="display:flex;align-items:center;gap:10px"><span class="lbl">Monate</span>${D ? `<div class="es-chips" role="group" aria-label="Jahr">${[D.year, D.year - 1].map((y) => `<button type="button" class="nav3d es-chip${y === yr ? ' on' : ''}" data-act="esty:${y}" aria-pressed="${y === yr}">${y}</button>`).join('')}</div>` : ''}</div>`;
  if (!D) return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}${wait(ui)}</section>`;
  const rows = (D.months || []).filter((x) => x.month.startsWith(`${yr}-`));
  const cols = ctx.phone || (ctx.w || 600) < 520
    ? [['pv', 'PV'], ['imp', 'Netz'], ['autarky', 'Autarkie'], ['cost', 'Kosten']]
    : [['pv', 'PV'], ['imp', 'Netz'], ['exp', 'Einsp.'], ['house', 'Verbr.'], ['autarky', 'Autarkie'], ['self_use', 'Eigenv.'], ['cost', 'Kosten']];
  const cell = (k, v) => (v == null ? '–' : k === 'autarky' || k === 'self_use' ? `${fmt(v, 0)} %` : k === 'cost' ? `${fmt(v, 0)} €` : fmt(v, 0));
  const tot = yr === D.year ? D.this_year : D.last_year;
  const body = rows.length ? rows.map((x) => `<tr><th scope="row">${MONTHS[Number(x.month.slice(5)) - 1]}</th>${cols.map(([k]) => `<td>${cell(k, x[k])}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length + 1}" class="k">Keine Werte für ${yr}</td></tr>`;
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}
<div style="flex:1 1 0;min-height:0;overflow-y:auto"><table class="es-tab"><thead><tr><th scope="col">Monat</th>${cols.map(([, n]) => `<th scope="col">${n}</th>`).join('')}</tr></thead>
<tbody>${body}</tbody>${tot && rows.length ? `<tfoot><tr><th scope="row">Summe</th>${cols.map(([k]) => `<td>${cell(k, tot[k])}</td>`).join('')}</tr></tfoot>` : ''}</table></div>
<span class="k" style="flex:none">kWh, Kosten laut Tibber. Autarkie: Anteil des Verbrauchs ohne Netzbezug, Eigenverbrauch: Anteil des Solarstroms, der im Haus blieb.</span></section>`;
}

// --- Karte: Hochrechnung ----------------------------------------------------------------------

/** Anteil des laufenden Monats, der schon vorbei ist (0..1). */
function monthElapsed(now = new Date()) {
  const a = new Date(now.getFullYear(), now.getMonth(), 1), b = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return Math.max(0.02, Math.min(1, (now - a) / (b - a)));
}

/**
 * Hochrechnung einer Größe k (Kosten, Netzbezug, PV …) für Monat und Jahr.
 * Gibt es Vorjahreswerte, folgt der Rest dem Verlauf des Vorjahres, skaliert mit dem Trend dieses Jahres
 * (z. B. 10 % weniger als im Vorjahr bis heute -> auch der Rest 10 % weniger). Sonst linear aus dem bisherigen Schnitt.
 */
export function project(D, k, now = new Date()) {
  const by = Object.fromEntries((D.months || []).map((x) => [x.month, x]));
  const key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
  const y = D.year, m = D.month, el = monthElapsed(now);
  const cur = by[key(y, m)]?.[k] ?? null;
  const lyMonth = by[key(y - 1, m)]?.[k] ?? null;
  // Trend: dieses Jahr bis jetzt gegen Vorjahr bis zum gleichen Zeitpunkt (laufender Monat anteilig)
  let thisSum = 0, lySum = 0, lyOk = true;
  for (let i = 1; i <= m; i += 1) {
    const t = by[key(y, i)]?.[k], l = by[key(y - 1, i)]?.[k];
    if (t != null) thisSum += t;
    if (l == null) lyOk = false; else lySum += i === m ? l * el : l;
  }
  const trend = lyOk && lySum > 0 ? thisSum / lySum : null;
  let month = null;
  if (cur != null) month = lyMonth != null && trend != null ? cur + lyMonth * (1 - el) * trend : cur / el;
  let year = null;
  if (cur != null) {
    let rest = 0, restOk = true;
    for (let i = m + 1; i <= 12; i += 1) { const l = by[key(y - 1, i)]?.[k]; if (l == null) restOk = false; else rest += l; }
    const before = thisSum - cur;   // abgeschlossene Monate dieses Jahres
    if (restOk && trend != null) year = before + month + rest * trend;
    else { const avg = (before + cur / el) / (m - 1 + 1); year = before + month + avg * (12 - m); }
  }
  const lyYear = (D.last_year || {})[k] ?? null;
  return { month, year, lyMonth, lyYear, trend, sofar: cur };
}

export function prognoseCard(ui, ctx = {}) {
  const D = ui.estat?.data;
  const head = `<div style="display:flex;align-items:center;gap:10px"><span class="lbl">Hochrechnung</span><span class="k" style="margin-left:auto">${D ? `${MONTHS[D.month - 1]} und ${D.year}` : ''}</span></div>`;
  if (!D) return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">${head}${wait(ui)}</section>`;
  const rows = [['cost', 'Kosten', '€', '#EF5350', false], ['imp', 'Netzbezug', 'kWh', '#A78BFA', false], ['pv', 'PV-Ertrag', 'kWh', '#F5B73B', true], ['exp', 'Einspeisung', 'kWh', '#5AA9FF', true]];
  const cell = (v, unit) => (v == null ? '–' : `${fmt(v, unit === '€' ? 0 : 0)} ${unit}`);
  const cmp = (v, ly, better) => {
    if (v == null || ly == null || !ly) return '';
    const d = ((v - ly) / ly) * 100, good = (d >= 0) === better;
    return `<span class="es-d" style="color:${Math.abs(d) < 1 ? 'var(--mute)' : good ? '#3DD68C' : '#EF5350'}">${d > 0 ? '+' : ''}${fmt(d, 0)} %</span>`;
  };
  const body = rows.map(([k, name, unit, col, better]) => {
    const p = project(D, k);
    if (p.month == null && p.year == null) return '';
    return `<tr><th scope="row"><i style="background:${col}"></i>${name}</th><td><b>${cell(p.month, unit)}</b> ${cmp(p.month, p.lyMonth, better)}<span class="k">bisher ${cell(p.sofar, unit)}</span></td><td><b>${cell(p.year, unit)}</b> ${cmp(p.year, p.lyYear, better)}<span class="k">Vorjahr ${cell(p.lyYear, unit)}</span></td></tr>`;
  }).join('');
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:8px">${head}
<div style="flex:1 1 0;min-height:0;overflow-y:auto"><table class="es-tab es-prog"><thead><tr><th scope="col"></th><th scope="col">${MONTHS[D.month - 1]} voraussichtlich</th><th scope="col">${D.year} voraussichtlich</th></tr></thead><tbody>${body || `<tr><td colspan="3" class="k">Noch keine Werte für ${D.year}</td></tr>`}</tbody></table></div>
<span class="k" style="flex:none;font-size:11px">Rest wie im Vorjahr, angepasst an den Trend</span></section>`;
}
