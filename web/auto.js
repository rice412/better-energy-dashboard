import { layoutFor, gridHtml } from './layout.js';
import { innerGrid } from './inner.js';
import { esc, fmt, snAttr } from './util.js';
import { PO, priceColorer, priceLegend, nowColor, priceOverlay } from './preisopts.js';
import { sensorKeys } from './sensor.js';
import { clock } from './charts.js';
import { wbState, zMin, zCls, zNum } from './ziel.js';
import { choice, moreBtn, notice } from './einfach.js';
import { energyControls } from './esteuer.js';
import { controlModal } from './steuerung.js';
import { helpBtn, helpLabel } from './hilfe.js';
import { lageAuto, lageHtml } from './lage.js';

// Seite "Auto": Fahrzeug und Wallbox, Ladeeinstellungen, Ladevorschau bis zur Abfahrt.

const GREEN = '#3DD68C';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const LOAD_KW = 0.69; // dreiphasig: 690 W je Ampere, wie in der Lastmanagement-Automation
const MAX_KW = 11;
// Rechenwerte der Automatik, müssen zum Template binary_sensor.lastmanagement_auto_guenstig_laden passen
const AUTO_KW = 0.67, LOSS = 0.9, SOC_GUESS = 30;

// Einstellungen der Lastmanagement-Automation (Helfer in Home Assistant): Schlüssel, Titel, Hinweis, Schrittweite, Anzeige.
const WB_FIELDS = [
  ['max_preis', 'Preisgrenze', 'lädt mit voller Leistung bis', 1, (v) => `${fmt(v, 1)} ct`],
  ['min_pv', 'Mit Sonne laden ab', 'Überschuss vom Dach', 250, (v) => `${fmt(v / 1000, [0, 1, 2].find((n) => v % 10 ** (3 - n) === 0) ?? 2)} kW`],
  ['max_strom', 'Ladestrom', 'höchstens, 16 A = 11 kW', 1, (v) => `${fmt(v, 0)} A`],
  ['ein', 'Einschalten nach', 'so lange genug Sonne', 1, (v) => `${fmt(v, 0)} min`],
  ['aus', 'Ausschalten nach', 'so lange zu wenig Sonne', 1, (v) => `${fmt(v, 0)} min`],
];
// Ladeziel und Fahrzeug (gehören der App, stehen in settings.yaml unter car).
const CAR_FIELDS = [
  ['target_soc', 'Ladeziel', 'so voll wird der Akku', 5, 20, 100, (v) => `${fmt(v, 0)} %`],
  ['ready_by', 'Fertig bis', 'dann fährst du los', 30, 0, 1410, (v) => v],
  ['battery_kwh', 'Akkugröße', 'zum Rechnen', 1, 10, 250, (v) => `${fmt(v, 0)} kWh`],
];

// Nur in der Automatik: Akkustand, solange das Fahrzeug ihn nicht selbst meldet.
const SOC_STEP = 5;

const toMin = (t) => { const [h, m] = String(t || '08:00').split(':').map(Number); return h * 60 + m; };
const toTime = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

// --- Ladevorschau ---------------------------------------------------------------------

/**
 * Rechnet nach den Regeln der Automation durch: Es wird in allen Zeiträumen mit Preis bis zur
 * Preisgrenze (oder bei Sofortladen immer) mit voller Leistung geladen, bis das Ziel erreicht ist.
 * Im Modus Automatik zählt statt der Preisgrenze der Plan: die günstigsten Zeiträume bis zur Abfahrt.
 * PV-Überschuss ist nicht vorberechnet, er kommt zusätzlich dazu.
 */
export function plan(S, now = Date.now()) {
  const W = S.wallbox || {}, C = S.car || {};
  const ctl = W.ctl || {};
  const auto = ctl.automatik?.state === 'on';
  const limit = auto ? NaN : Number(ctl.max_preis?.state);
  const pause = ctl.pause?.state === 'on';
  const sofort = !pause && ctl.sofort?.state === 'on';
  const amps = Number(ctl.max_strom?.state);
  const wbCap = Number(W.limit_a) > 0 ? Number(W.limit_a) : Infinity; // Begrenzung durch die Wallbox selbst
  const power = Math.min(MAX_KW, Math.min(Number.isFinite(amps) ? amps : 16, wbCap) * LOAD_KW);
  const cap = Number(C.battery_kwh) || 77;
  const target = Number(C.target_soc) || 80;
  const known = C.soc != null && C.soc > 0;
  // Ohne Akkustand rechnet die Automatik ab 30 % und zählt das schon Geladene dazu
  const soc = known ? C.soc : auto ? Math.min(100, SOC_GUESS + ((W.plugged ? W.session_kwh || 0 : 0) * LOSS * 100) / cap) : SOC_GUESS;
  const eff = auto ? LOSS : 1;
  const need = Math.max(0, ((target - soc) / 100) * cap) / eff;

  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const t0 = midnight.getTime();
  const slots = [];
  [['today', 0], ['tomorrow', 24]].forEach(([key, off]) => {
    const arr = S.price?.[key] || [];
    if (arr.length < 24) return;
    const dur = 24 / arr.length;
    arr.forEach((p, i) => slots.push({ t: t0 + (off + i * dur) * 3600000, dur, p }));
  });
  const ready = new Date(now);
  const rm = toMin(C.ready_by);
  ready.setHours(Math.floor(rm / 60), rm % 60, 0, 0);
  if (ready.getTime() <= now) ready.setDate(ready.getDate() + 1);
  const deadline = ready.getTime();

  const rows = slots.filter((s) => s.t + s.dur * 3600000 > now && s.t < deadline);
  const chosen = auto && !sofort ? autoSlots(rows, need, (Number.isFinite(amps) ? amps : 16) * AUTO_KW, now, deadline) : null;
  let left = need;
  let cost = 0;
  rows.forEach((s) => {
    const cheap = !pause && (sofort || (chosen ? chosen.has(s) : Number.isFinite(limit) && s.p <= limit));
    s.cheap = cheap;
    s.share = 0;
    if (cheap && left > 1e-6) {
      const full = power * s.dur;
      const e = Math.min(full, left);
      s.share = e / full;
      s.kwh = e;
      left -= e;
      cost += (e * s.p) / 100;
    }
  });
  const got = need - left;
  const complete = rows.length > 0 && rows[rows.length - 1].t + rows[rows.length - 1].dur * 3600000 >= deadline - 1;
  return { rows, limit, sofort, pause, auto, power, cap, target, soc, known, need, got, left, cost, deadline, complete, reached: Math.min(100, soc + ((got * eff) / cap) * 100) };
}

/**
 * Zeiträume der Automatik, gleiche Regel wie in Home Assistant: so viele günstigste Felder wie nötig plus eins als
 * Reserve. Fehlen noch Preise bis zur Abfahrt, wird gewartet, solange die Zeit danach zum Laden reicht.
 */
function autoSlots(rows, need, kw, now, deadline) {
  if (!rows.length || need <= 0.3) return new Set();
  const dur = rows[0].dur, ms = dur * 3600000;
  const k = Math.ceil(need / (kw * dur)) + 1;
  const end = rows[rows.length - 1].t + ms;
  const open = Math.max(0, Math.round((deadline - end) / ms));
  if (Math.round((deadline - rows[0].t) / ms) <= k) return new Set(rows);
  return new Set([...rows].sort((a, b) => a.p - b.p || a.t - b.t).slice(0, Math.max(0, k - open)));
}

/** Zusammenhängende Ladezeiträume als Text. */
function windows(P) {
  const out = [];
  let cur = null;
  P.rows.forEach((s) => {
    if (s.share > 0) {
      if (cur && Math.abs(cur.end - s.t) < 1000) cur.end = s.t + s.dur * 3600000;
      else { cur = { start: s.t, end: s.t + s.dur * 3600000 }; out.push(cur); }
    } else cur = null;
  });
  return out.map((w) => `${hhmm(w.start)}–${hhmm(w.end)}`);
}

function chart(P, ctx = {}) {
  const rows = P.rows;
  if (rows.length < 4) return '<div style="flex:1;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten für die Vorschau</div>';
  const prices = rows.map((r) => r.p);
  const hi = Math.max(...prices, P.limit || 0, 1), lo = Math.min(...prices, 0);
  const range = hi - lo || 1;
  const zero = ((0 - lo) / range) * 100;
  const color = priceColorer(prices);
  const top = (i) => ((hi - Math.max(0, prices[i])) / range) * 100;
  const nowI = rows.findIndex((r) => r.t <= Date.now() && Date.now() < r.t + r.dur * 3600000);
  const bars = rows.map((s, i) => {
    const bottom = s.p >= 0 ? zero : ((s.p - lo) / range) * 100;
    const h = (Math.abs(s.p) / range) * 100;
    const col = i === nowI && PO.now_label ? nowColor() : color(s.p);
    const op = s.share > 0 ? 0.55 + 0.45 * s.share : 0.42; // kräftig = es wird geladen, blass = nicht
    return `<div style="flex:1 1 0;min-width:0;position:relative;height:100%"><div style="position:absolute;left:0;right:0;bottom:${bottom.toFixed(2)}%;height:${h.toFixed(2)}%;min-height:2px;border-radius:2px;background:${col};opacity:${op.toFixed(2)}"></div></div>`;
  }).join('');
  const first = rows[0].t, span = rows[rows.length - 1].t + rows[rows.length - 1].dur * 3600000 - first;
  const ticks = [];
  const tk = new Date(first);
  tk.setMinutes(0, 0, 0);
  tk.setHours(tk.getHours() + 1);
  while (tk.getHours() % 2) tk.setHours(tk.getHours() + 1); // volle gerade Stunden, in Ortszeit
  for (; tk.getTime() < first + span; tk.setHours(tk.getHours() + 2)) {
    ticks.push(`<span style="position:absolute;left:${(((tk.getTime() - first) / span) * 100).toFixed(2)}%;font-size:10px;color:var(--mute);transform:translateX(-50%)">${pad(tk.getHours())}</span>`);
  }
  const dl = ((P.deadline - first) / span) * 100;
  const deadlineLine = dl > 0 && dl <= 100 ? `<div style="position:absolute;top:-4px;bottom:0;left:${dl.toFixed(2)}%;border-left:2px solid var(--accent);pointer-events:none"><span style="position:absolute;top:-12px;${dl > 85 ? 'right' : 'left'}:6px;font-size:10px;font-weight:600;color:var(--accent);white-space:nowrap">Abfahrt ${hhmm(P.deadline)}</span></div>` : '';
  const limitLine = Number.isFinite(P.limit) && P.limit <= hi ? `<div style="position:absolute;left:0;right:0;top:${(((hi - P.limit) / range) * 100).toFixed(2)}%;border-top:1px dashed ${GREEN};pointer-events:none"><span style="position:absolute;${PO.now_label ? 'right:4px' : 'left:0'};top:-13px;font-size:10px;color:${GREEN};white-space:nowrap">Preisgrenze ${fmt(P.limit, 1)} ct</span></div>` : '';
  return `<div style="position:relative;flex:1 1 0;min-height:0;margin:${PO.now_label || PO.labels === 'auto' ? 24 : 16}px 0 0 34px">
<span style="position:absolute;right:100%;margin-right:6px;top:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(hi, 0)} ct</span>
<span style="position:absolute;right:100%;margin-right:6px;bottom:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(lo, 0)}</span>
<div style="position:absolute;inset:0;display:flex;gap:1px">${bars}</div>${limitLine}${deadlineLine}${priceOverlay(prices, top, nowI, (ctx.w || 800) - 70, ((hi - prices.reduce((a, b) => a + b, 0) / prices.length) / range) * 100)}</div>
<div style="position:relative;height:12px;margin:2px 0 0 34px">${ticks.join('')}</div>`;
}

function previewCard(S, ctx = {}) {
  const P = plan(S);
  const C = S.car || {};
  const wins = windows(P);
  const pvTom = S.energy?.pv_forecast_tomorrow;
  const ok = P.left < 0.05;
  const result = P.need <= 0
    ? `Akku ist schon bei ${fmt(P.soc, 0)} %, das Ziel ${fmt(P.target, 0)} % ist erreicht.`
    : ok
      ? `Ziel ${fmt(P.target, 0)} % bis ${hhmm(P.deadline)} Uhr erreicht (${fmt(P.got, 0)} kWh).`
      : P.pause
        ? 'Laden ist ausgeschaltet.'
      : P.auto && !P.sofort
        ? P.complete
          ? `Die Zeit reicht nur für ${fmt(P.reached, 0)} % von ${fmt(P.target, 0)} % bis ${hhmm(P.deadline)} Uhr.`
          : 'Preise für morgen fehlen noch. Geplant wird, sobald sie da sind (meist gegen 13 Uhr).'
      : `Mit diesen Einstellungen nur ${fmt(P.reached, 0)} % von ${fmt(P.target, 0)} % bis ${hhmm(P.deadline)} Uhr${P.complete ? '' : ' (Preise für morgen fehlen noch)'} – Preisgrenze anheben oder „Sofort laden“ wählen.`;
  const assume = P.known ? '' : `<span class="pill" style="background:rgba(245,183,59,.14);color:#F5B73B">Annahme: Akku bei ${fmt(P.soc, 0)} %</span>`;
  const cost = P.got > 0 ? `<span>Kosten ca. <b class="num" style="color:var(--text)">${fmt(P.cost, 2)} €</b></span>` : '';
  const when = wins.length ? `<span>Laden: ${wins.slice(0, 5).join(', ')}${wins.length > 5 ? ' …' : ''} Uhr</span>` : '';
  const chartHtml = chart(P, ctx);
  const parts = {
    kopf: `<div style="display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap"><span class="lbl">Ladevorschau bis zur Abfahrt</span>${assume}<span class="k" style="margin-left:auto">${P.pause ? 'lädt nicht' : P.sofort ? 'lädt sofort' : P.auto ? 'lädt in den günstigsten Stunden' : `lädt mit ${fmt(P.power, 1)} kW in allen Zeiten bis ${Number.isFinite(P.limit) ? fmt(P.limit, 1) : '–'} ct`}${pvTom != null ? ` · PV-Prognose morgen ${fmt(pvTom, 1)} kWh` : ''}</span></div>`,
    ergebnis: `<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--soft)"><b style="color:${ok ? GREEN : '#F5B73B'}">${esc(result)}</b>${cost}${when}</div>`,
    diagramm: `<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column">${chartHtml}</div>`,
    legende: `<div style="display:flex;gap:4px 16px;flex-wrap:wrap;font-size:11px;color:var(--soft);align-items:center">${priceLegend()}<span>kräftig: Laden geplant · blass: nicht nötig oder zu teuer</span>${ctx.phone ? '' : '<span class="k" style="margin-left:auto">PV-Überschuss kommt zusätzlich dazu und ist hier nicht eingerechnet.</span>'}</div>`,
  };
  const own = innerGrid('auto.vorschau', parts, ctx);
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:6px">
${own || `${parts.kopf}
${parts.ergebnis}
${chartHtml}
${parts.legende}`}
</section>`;
}

// --- Fahrzeug -------------------------------------------------------------------------

function carCard(S, U = {}, ctx = {}) {
  const W = S.wallbox || {}, C = S.car || {};
  const known = C.soc != null && C.soc > 0;
  const kw = S.power?.wallbox != null ? S.power.wallbox / 1000 : null;
  let pill;
  if (W.plugged && W.ctl?.pause?.state === 'on' && !W.charging) pill = ['Angesteckt · Laden ausgeschaltet', 'var(--tile)', 'var(--mute)'];
  else if (!W.plugged && C.charging) pill = ['Lädt unterwegs', 'rgba(61,214,140,.14)', GREEN];
  else if (!W.plugged) pill = ['Kein Auto angesteckt', 'var(--tile)', 'var(--mute)'];
  else if (W.charging) pill = [`Lädt · ${fmt(kw, 1)} kW`, 'rgba(61,214,140,.14)', GREEN];
  else if (W.enabled) pill = ['Bereit · Freigabe erteilt', 'rgba(90,169,255,.14)', 'var(--accent)'];
  else pill = ['Angesteckt · wartet auf günstigen Strom', 'rgba(245,183,59,.14)', '#F5B73B'];
  const bar = known ? `<div style="height:6px;border-radius:3px;background:var(--track);overflow:hidden"><i style="display:block;height:100%;width:${Math.min(100, C.soc)}%;background:${GREEN}"></i></div>` : '<div style="height:6px;border-radius:3px;background:var(--track)"></div>';
  const tile = (label, value, sub, keys = []) => `<div class="tile"${snAttr(sensorKeys(S, ...keys), label)}><span class="k">${label}</span><b class="num" style="font-size:18px">${value}</b><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</span></div>`;
  const parts = {
    bild: `<div style="position:relative;flex:0 0 ${ctx.phone ? 200 : 188}px;background:#050506"><img src="tavascan.webp" alt="${esc(C.name || 'Fahrzeug')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:50% 50%;display:block">
<div style="position:absolute;left:14px;top:12px;display:flex;flex-direction:column;gap:4px"><b style="font-size:17px;color:#fff;text-shadow:0 1px 6px rgba(0,0,0,.7)">${esc(C.name || 'Fahrzeug')}</b></div>
<span class="pill" style="position:absolute;left:14px;bottom:12px;background:${pill[1]};color:${pill[2]};backdrop-filter:blur(6px)">${pill[0]}</span></div>`,
    akku: `<div style="display:flex;flex-direction:column;gap:5px"${snAttr(sensorKeys(S, 'car_soc'), 'Akku')}><div style="display:flex;align-items:baseline;gap:8px"><b ${zNum(known ? zMin(C.soc, C.target_soc) : null)} style="font-size:26px">${known ? `${fmt(C.soc, 0)} %` : '–'}</b><span class="k">${known ? `Akku · Ziel ${fmt(C.target_soc, 0)} %${C.limit > 0 && C.limit < C.target_soc ? `, im Auto nur ${fmt(C.limit, 0)} %` : ''}` : C.ctl?.soc ? 'Akkustand unbekannt, bitte eintragen' : 'Akkustand kommt, sobald das Fahrzeug verbunden ist'}</span></div>${bar}</div>`,
    reichweite: tile('Reichweite', C.range_km > 0 ? `${fmt(C.range_km, 0)} km` : '–', C.online === false ? 'Auto ist offline' : 'laut Fahrzeug', ['car_range']),
    sitzung: tile('Sitzung', W.session_kwh != null ? `${fmt(W.session_kwh, 1)} kWh` : '–', 'seit Anstecken', ['wallbox_session_energy']),
    gesamt: tile('Wallbox gesamt', W.total_kwh != null ? `${fmt(W.total_kwh, 0)} kWh` : '–', 'bisher geladen', ['wallbox_total_energy']),
  };
  const own = innerGrid('auto.fahrzeug', parts, ctx);
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:10px;padding:0;overflow:hidden">
${own || `${parts.bild}
<div style="padding:0 16px 14px;display:flex;flex-direction:column;gap:10px;flex:1 1 0;min-height:0">
${parts.akku}
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${parts.reichweite}${parts.sitzung}${parts.gesamt}</div>
</div>`}</section>`;
}

// --- Ladeeinstellungen ----------------------------------------------------------------

function switchHtml(act, on, label, locked) {
  return `<button type="button" data-act="${act}" ${locked ? 'disabled' : ''} role="switch" aria-checked="${on}" aria-label="${label}" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track)'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
}

/** Umschalter Manuell / Automatik. */
function modeHtml(auto, locked) {
  const b = (val, label, title) => `<button type="button" role="radio" class="nav3d" data-act="wb:mode" data-key="automatik" data-val="${val}" aria-checked="${auto === (val === 'on')}" aria-pressed="${auto === (val === 'on')}" ${locked ? 'disabled' : ''} title="${title}" style="justify-content:center;border-radius:10px;height:34px;padding:0 14px;font-size:13px">${label}</button>`;
  return `<div role="radiogroup" aria-label="Wie die Automatik lädt" style="display:flex;align-items:center;gap:6px">${b('on', 'Günstigste Stunden', 'so viele, wie bis zur Abfahrt nötig sind')}${b('off', 'Preisgrenze', 'immer, wenn der Strom höchstens so viel kostet')}${helpBtn('wb-automatik', 'Automatisch lädt')}</div>`;
}

const stepBtn = (act, ds, label, sign, dis) => `<button type="button" data-act="${act}" ${ds} ${dis} aria-label="${label}" class="nav3d" style="justify-content:center;padding:0;border-radius:10px;width:34px;height:34px;font-size:19px;color:var(--text)">${sign}</button>`;

function stepTile(kind, key, title, hint, value, dis, z = null) {
  return `<div class="${zCls(z, true)}" style="display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px 10px;border-radius:12px;background:var(--tile)">
<span style="font-size:12px;font-weight:600">${helpLabel(`${kind}-${key}`, title)}</span>
<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">${stepBtn(`${kind}:step`, `data-key="${key}" data-dir="-1"`, `${title} weniger`, '−', dis)}<span ${zNum(z)} style="font-size:16px;text-align:center;white-space:nowrap">${value}</span>${stepBtn(`${kind}:step`, `data-key="${key}" data-dir="1"`, `${title} mehr`, '+', dis)}</div>
<span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${hint}</span></div>`;
}

const wbValue = (U, S, key) => {
  const c = S.wallbox?.ctl?.[key];
  if (!c) return null;
  return U.wbDraft?.[c.id] != null ? U.wbDraft[c.id] : Number(c.state);
};
const carValue = (U, S, key) => (U.carDraft?.[key] != null ? U.carDraft[key] : S.car?.[key]);

/** Einfache Ansicht: automatisch, sofort oder gar nicht laden, dazu Ziel und Abfahrt. */
function simpleCard(S, U, ctx = {}) {
  const ctl = S.wallbox?.ctl || {};
  const locked = S.control?.enabled === false || !U.wsOpen;
  const dis = locked ? ' disabled' : '';
  const on = (k) => (U.wbDraft?.[ctl[k]?.id] != null ? !!U.wbDraft[ctl[k].id] : ctl[k]?.state === 'on');
  const C = { ...S.car, ...(U.carDraft || {}) };
  const cur = on('pause') ? 'aus' : on('sofort') ? 'sofort' : 'auto';
  const byPrice = !on('automatik');
  const limit = wbValue(U, S, 'max_preis');
  const list = [
    ['auto', 'Automatisch', byPrice ? `wenn Strom höchstens ${limit == null ? '–' : fmt(limit, 0)} ct kostet oder die Sonne reicht` : 'in den günstigsten Stunden bis zur Abfahrt und mit Sonne', 'clock'],
    ['sofort', 'Sofort laden', 'gleich mit voller Leistung, egal was Strom kostet', 'bolt'],
    ...(ctl.pause ? [['aus', 'Nicht laden', 'auch nicht mit Sonne, bis du wieder umstellst', 'stop']] : []),
  ];
  const wbAuto = energyControls(S).find((c) => c.role === 'wallbox_auto');
  const btn = (act, label) => `<button type="button" class="nav3d" ${act}${dis} style="justify-content:center;height:34px;padding:0 12px;border-radius:10px;font-size:12px;flex:none">${label}</button>`;
  const warn = ctl.aktiv && !on('aktiv') ? notice('Die Automatik für Batterie und Auto ist ausgeschaltet.', btn('data-act="wb:toggle" data-key="aktiv"', 'Einschalten'))
    : wbAuto?.state === 'off' ? notice('Die Wallbox wird gerade nicht geregelt.', btn(`data-act="ctl:toggle" data-id="${esc(wbAuto.id)}"`, 'Einschalten')) : '';
  const field = (key) => { const f = CAR_FIELDS.find((x) => x[0] === key); return stepTile('car', key, f[1], f[2], f[6](carValue(U, S, key)), dis); };
  const P = plan({ ...S, car: C });
  const known = C.soc > 0;
  const tiles = [field('target_soc'), field('ready_by'), C.ctl?.soc ? stepTile('car', 'soc', 'Akkustand jetzt', known ? (C.online != null ? 'kommt vom Auto' : 'zählt beim Laden mit') : 'bitte eintragen', known ? `${fmt(C.soc, 0)} %` : '?', dis, known ? null : false) : ''].filter(Boolean);
  const err = U.ctlErr && Date.now() - U.ctlErr.at < 15000 ? `<span style="font-size:12px;color:#EF5350">Nicht gespeichert: ${esc(U.ctlErr.text)}</span>` : '';
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px;overflow-y:auto">
<div style="display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap"><span class="lbl">Auto laden</span>${helpBtn('auto-wahl', 'Auto laden')}${err}${ctx.phone ? '' : moreBtn(U, 'auto')}</div>
${lageHtml(warn ? '' : lageAuto(S, P, windows(P)))}${warn}<div class="${ctx.phone ? '' : 'ein-row'}">${choice('Auto laden', list, cur, 'data-act="wb:wahl"', warn ? ' disabled' : dis)}</div>
<div style="display:grid;grid-template-columns:repeat(${ctx.phone ? 2 : tiles.length},minmax(0,1fr));gap:8px">${tiles.join('')}</div>${ctx.phone ? moreBtn(U, 'auto', true) : ''}
</section>`;
}

function settingsCard(S, U, ctx = {}) {
  if (!U.mehr?.auto) return simpleCard(S, U, ctx);
  const ctl = S.wallbox?.ctl || {};
  const locked = S.control?.enabled === false || !U.wsOpen;
  const dis = locked ? 'disabled' : '';
  const on = (k) => (U.wbDraft?.[ctl[k]?.id] != null ? !!U.wbDraft[ctl[k].id] : ctl[k]?.state === 'on');
  const autoOn = S.wallbox?.auto_on;
  // Die Vorschau rechnet mit den angezeigten Werten, damit die Farbe beim Tippen sofort stimmt
  const C = { ...S.car, ...(U.carDraft || {}) };
  const live = Object.fromEntries(Object.entries(ctl).map(([k, c]) => [k, c && U.wbDraft?.[c.id] != null ? { ...c, state: typeof U.wbDraft[c.id] === 'boolean' ? (U.wbDraft[c.id] ? 'on' : 'off') : U.wbDraft[c.id] } : c]));
  const S2 = { ...S, car: C, wallbox: { ...S.wallbox, ctl: live } };
  const auto = live.automatik?.state === 'on';
  const Z = wbState(S2, (k) => (k in C ? C[k] : live[k]?.state), plan(S2));
  const wbTiles = WB_FIELDS.map(([key, title, hint, , show]) => {
    const v = wbValue(U, S, key);
    const lim = Number(S.wallbox?.limit_a);
    const h = key === 'max_strom' && lim > 0 && lim < v ? `Wallbox max. ${fmt(lim, 1)} A (${fmt(lim * LOAD_KW, 1)} kW)` : hint;
    return v == null ? '' : stepTile('wb', key, title, h, show(v), dis, Z[key]);
  });
  const carTiles = CAR_FIELDS.map(([key, title, hint, , , , show]) => {
    const v = carValue(U, S, key);
    return stepTile('car', key, title, hint, show(v), dis, Z[key]);
  });
  // In der Automatik zählt die Preisgrenze nicht. An ihrer Stelle steht der Akkustand, den die Planung braucht.
  if (auto && C.ctl?.soc) {
    const known = C.soc > 0;
    wbTiles[0] = stepTile('car', 'soc', 'Akkustand jetzt', known ? (C.online != null ? 'kommt vom Auto' : 'zählt beim Laden mit') : 'bitte eintragen', known ? `${fmt(C.soc, 0)} %` : '?', dis, known ? null : false);
  }
  const tileList = [wbTiles[0], wbTiles[1], wbTiles[2], carTiles[0], wbTiles[3], wbTiles[4], carTiles[1], carTiles[2]];
  const tiles = tileList.filter(Boolean).join('');
  const sw = (k, title, hint) => ctl[k] ? `<div style="display:flex;align-items:center;gap:12px">${switchHtml(`wb:toggle`, on(k), title, locked).replace('data-act="wb:toggle"', `data-act="wb:toggle" data-key="${k}"`)}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:14px">${helpLabel(k, title)}</b><span class="k">${hint}</span></div></div>` : '';
  const wbAuto = energyControls(S).find((c) => c.role === 'wallbox_auto');
  const err = U.ctlErr && Date.now() - U.ctlErr.at < 15000 ? `<span style="font-size:12px;color:#EF5350">Nicht gespeichert: ${esc(U.ctlErr.text)}</span>` : '';
  const status = autoOn === false ? '<span class="pill" style="background:rgba(239,83,80,.14);color:#EF5350">Automation ausgeschaltet</span>' : '';
  // Alles in einer Zeile: gespeicherte Anordnungen haben für den Titel nur diese Höhe
  const label = err || status || '<span class="lbl">Automatisch laden</span>';
  const parts = {
    kopf: `<div style="display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap">${label}${ctl.automatik ? modeHtml(auto, locked) : ''}${moreBtn(U, 'auto')}</div>`,
    'sw-aktiv': sw('aktiv', 'Automatik für Batterie und Auto', 'Hauptschalter'),
    'sw-sofort': wbAuto ? `<div style="display:flex;align-items:center;gap:12px">${switchHtml(`ctl:toggle" data-id="${esc(wbAuto.id)}`, wbAuto.state === 'on', 'Wallbox regeln', locked)}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:14px">Wallbox regeln${helpBtn('wallbox_auto', 'Wallbox regeln')}</b><span class="k">Automation in Home Assistant</span></div></div>` : '',
  };
  tileList.forEach((t, i) => { parts[`t${i}`] = t; });
  const own = innerGrid('auto.laden', parts, ctx);
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">
${own || `${parts.kopf}
<div style="display:flex;gap:28px;flex-wrap:wrap">${parts['sw-aktiv']}${parts['sw-sofort']}</div>
<div style="display:grid;grid-template-columns:repeat(${ctx.phone ? 2 : 4},minmax(0,1fr));gap:8px">${tiles}</div>`}
</section>`;
}

export function autoHtml(S, U, profile = 'tablet') {
  const modal = controlModal(U);
  return gridHtml(profile, layoutFor(profile, 'auto'), (id, ctx) => {
    if (id === 'fahrzeug') return carCard(S, U, ctx);
    if (id === 'laden') return settingsCard(S, U, ctx);
    if (id === 'vorschau') return previewCard(S, ctx) + modal;
    return '';
  });
}

// --- Bedienung ------------------------------------------------------------------------

/** Tipp auf Schalter oder Plus/Minus bei den Wallbox-Helfern. send(id, wert, text) schaltet in Home Assistant. */
export function wbAction(U, S, op, ds, send) {
  const ctl = S.wallbox?.ctl || {};
  if (op === 'wahl') {
    const text = { auto: 'Auto lädt automatisch', sofort: 'Auto lädt sofort', aus: 'Auto lädt nicht' }[ds.val];
    const want = { pause: ds.val === 'aus', sofort: ds.val === 'sofort' };
    for (const [k, v] of Object.entries(want)) if (ctl[k] && (ctl[k].state === 'on') !== v) send(ctl[k].id, v, text);
    return;
  }
  const c = ctl[ds.key];
  if (!c) return;
  if (op === 'toggle') {
    const was = U.wbDraft?.[c.id] != null ? !!U.wbDraft[c.id] : c.state === 'on';
    send(c.id, !was, `${c.label}: ${was ? 'aus' : 'an'}`);
    return;
  }
  if (op === 'mode') {
    const next = ds.val === 'on';
    const was = U.wbDraft?.[c.id] != null ? !!U.wbDraft[c.id] : c.state === 'on';
    if (next !== was) send(c.id, next, `Lademodus: ${next ? 'Automatik' : 'Manuell'}`);
    return;
  }
  if (op !== 'step') return;
  const f = WB_FIELDS.find((x) => x[0] === ds.key);
  if (!f) return;
  const step = f[3];
  const cur = wbValue(U, S, ds.key);
  const next = Math.min(c.max, Math.max(c.min, Math.round((cur + Number(ds.dir) * step) / step) * step));
  if (next === cur) return;
  const dec = step < 1 ? 1 : 0;
  send(c.id, Number(next.toFixed(dec)), `${c.label}: ${show(f, next)}`);
}
const show = (f, v) => f[4](v);

/** Tipp auf Plus/Minus bei Ladeziel, Abfahrtszeit und Akkugröße. send(patch) speichert in den Einstellungen (car). */
export function carAction(U, S, op, ds, send) {
  if (op !== 'step') return;
  if (ds.key === 'soc') {
    const cur = carValue(U, S, 'soc');
    const from = cur > 0 ? cur : SOC_GUESS;
    // auf das nächste Vielfache von 5 springen, damit nach dem Mitzählen (z. B. 63 %) wieder runde Werte kommen
    const next = Math.min(100, Math.max(SOC_STEP, Number(ds.dir) > 0 ? (Math.floor(from / SOC_STEP) + 1) * SOC_STEP : (Math.ceil(from / SOC_STEP) - 1) * SOC_STEP));
    U.carDraft = { ...(U.carDraft || {}), soc: next };
    send({ soc: next });
    return;
  }
  const f = CAR_FIELDS.find((x) => x[0] === ds.key);
  if (!f) return;
  const [key, , , step, lo, hi] = f;
  const cur = carValue(U, S, key);
  let next;
  if (key === 'ready_by') {
    const m = (toMin(cur) + Number(ds.dir) * step + 1440) % 1440;
    next = toTime(m);
  } else {
    next = Math.min(hi, Math.max(lo, Math.round((Number(cur) + Number(ds.dir) * step) / step) * step));
  }
  U.carDraft = { ...(U.carDraft || {}), [key]: next };
  send({ [key]: next });
}
