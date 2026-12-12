import { layoutFor, gridHtml } from './layout.js';
import { esc, fmt } from './util.js';
import { clock } from './charts.js';

// Seite "Auto": Fahrzeug und Wallbox, Ladeeinstellungen, Ladevorschau bis zur Abfahrt.

const GREEN = '#3DD68C';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const LOAD_KW = 0.69; // dreiphasig: 690 W je Ampere, wie in der Lastmanagement-Automation
const MAX_KW = 11;

// Einstellungen der Lastmanagement-Automation (Helfer in Home Assistant): Schlüssel, Titel, Hinweis, Schrittweite, Anzeige.
const WB_FIELDS = [
  ['max_preis', 'Preisgrenze', 'lädt mit voller Leistung bis', 0.5, (v) => `${fmt(v, 1)} ct`],
  ['min_pv', 'PV-Überschuss ab', 'lädt dann mit mindestens 6 A', 250, (v) => (v > 0 ? `${fmt(v / 1000, 2)} kW` : 'aus')],
  ['max_strom', 'Maximaler Strom', 'höchstens 16 A = 11 kW', 1, (v) => `${fmt(v, 0)} A`],
  ['ein', 'Einschalten nach', 'Minuten mit PV-Überschuss', 1, (v) => `${fmt(v, 0)} min`],
  ['aus', 'Ausschalten nach', 'Minuten ohne Überschuss', 1, (v) => `${fmt(v, 0)} min`],
];
// Ladeziel und Fahrzeug (gehören der App, stehen in settings.yaml unter car).
const CAR_FIELDS = [
  ['target_soc', 'Ladeziel', 'Akkustand, der erreicht werden soll', 5, 20, 100, (v) => `${fmt(v, 0)} %`],
  ['ready_by', 'Fertig bis', 'zur Abfahrt', 30, 0, 1410, (v) => v],
  ['battery_kwh', 'Akkugröße', 'nutzbar, für die Vorschau', 1, 10, 250, (v) => `${fmt(v, 0)} kWh`],
];

const toMin = (t) => { const [h, m] = String(t || '08:00').split(':').map(Number); return h * 60 + m; };
const toTime = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

// --- Ladevorschau ---------------------------------------------------------------------

/**
 * Rechnet nach den Regeln der Automation durch: Es wird in allen Zeiträumen mit Preis bis zur
 * Preisgrenze (oder bei Sofortladen immer) mit voller Leistung geladen, bis das Ziel erreicht ist.
 * PV-Überschuss und das Tibber-Bestpreisfenster sind nicht vorberechnet, sie kommen zusätzlich dazu.
 */
/** Werte eines Tages: heute = aktuelle Helfer, morgen = eigene Werte für morgen, sonst wie heute. */
export function dayVals(S, day) {
  const W = S.wallbox || {}, C = S.car || {}, ctl = W.ctl || {};
  const T = day === 1 ? (C.tomorrow || {}) : {};
  return {
    limit: T.max_preis != null ? Number(T.max_preis) : Number(ctl.max_preis?.state),
    amps: T.max_strom != null ? Number(T.max_strom) : Number(ctl.max_strom?.state),
    sofort: T.sofort != null ? !!T.sofort : ctl.sofort?.state === 'on',
    target: Number(T.target_soc ?? C.target_soc) || 80,
    ready_by: T.ready_by || C.ready_by,
  };
}

export function plan(S, now = Date.now()) {
  const W = S.wallbox || {}, C = S.car || {};
  const wbCap = Number(W.limit_a) > 0 ? Number(W.limit_a) : Infinity; // Begrenzung durch die Wallbox selbst
  const dv = [dayVals(S, 0), dayVals(S, 1)];
  dv.forEach((v) => { v.power = Math.min(MAX_KW, Math.min(Number.isFinite(v.amps) ? v.amps : 16, wbCap) * LOAD_KW); });
  const cap = Number(C.battery_kwh) || 77;
  const known = C.soc != null && C.soc > 0;
  const soc = known ? C.soc : 30;

  const midnight = new Date(now); midnight.setHours(0, 0, 0, 0);
  const t0 = midnight.getTime();
  const slots = [];
  [['today', 0], ['tomorrow', 24]].forEach(([key, off]) => {
    const arr = S.price?.[key] || [];
    if (arr.length < 24) return;
    const dur = 24 / arr.length;
    arr.forEach((p, i) => slots.push({ t: t0 + (off + i * dur) * 3600000, dur, p, day: off ? 1 : 0 }));
  });
  // Abfahrt: heute, solange die Uhrzeit noch nicht erreicht ist, sonst morgen (mit den Werten von morgen)
  const ready = new Date(now);
  let dayD = 0;
  let rm = toMin(dv[0].ready_by);
  ready.setHours(Math.floor(rm / 60), rm % 60, 0, 0);
  if (ready.getTime() <= now) {
    dayD = 1;
    rm = toMin(dv[1].ready_by);
    ready.setDate(ready.getDate() + 1);
    ready.setHours(Math.floor(rm / 60), rm % 60, 0, 0);
  }
  const deadline = ready.getTime();
  const target = dv[dayD].target;
  const need = Math.max(0, ((target - soc) / 100) * cap);

  const all = slots.filter((s) => s.t + s.dur * 3600000 > now);
  all.forEach((s) => {
    const v = dv[s.day];
    s.cheap = v.sofort || (Number.isFinite(v.limit) && s.p <= v.limit);
    s.share = 0;
  });
  const rows = all.filter((s) => s.t < deadline);
  let left = need;
  let cost = 0;
  rows.forEach((s) => {
    if (s.cheap && left > 1e-6) {
      const full = dv[s.day].power * s.dur;
      const e = Math.min(full, left);
      s.share = e / full;
      s.kwh = e;
      left -= e;
      cost += (e * s.p) / 100;
    }
  });
  const got = need - left;
  const complete = rows.length > 0 && rows[rows.length - 1].t + rows[rows.length - 1].dur * 3600000 >= deadline - 1;
  const D = dv[dayD];
  return { rows, all, dv, dayD, limit: D.limit, sofort: D.sofort, power: D.power, cap, target, soc, known, need, got, left, cost, deadline, complete, reached: Math.min(100, soc + (got / cap) * 100) };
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

function chart(P, rows, lim) {
  if (rows.length < 4) return '<div style="flex:1;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten für die Vorschau</div>';
  const prices = rows.map((r) => r.p);
  const hi = Math.max(...prices, lim || 0, 1), lo = Math.min(...prices, 0);
  const range = hi - lo || 1;
  const zero = ((0 - lo) / range) * 100;
  const bars = rows.map((s) => {
    const bottom = s.p >= 0 ? zero : ((s.p - lo) / range) * 100;
    const h = (Math.abs(s.p) / range) * 100;
    const col = s.share > 0 ? GREEN : s.cheap ? 'rgba(61,214,140,.28)' : '#3A4757';
    const op = s.share > 0 ? 0.45 + 0.55 * s.share : 1;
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
  const limitLine = Number.isFinite(lim) && lim <= hi ? `<div style="position:absolute;left:0;right:0;top:${(((hi - lim) / range) * 100).toFixed(2)}%;border-top:1px dashed ${GREEN};pointer-events:none"><span style="position:absolute;left:0;top:-13px;font-size:10px;color:${GREEN};white-space:nowrap">Preisgrenze ${fmt(lim, 1)} ct</span></div>` : '';
  return `<div style="position:relative;flex:1 1 0;min-height:0;margin:16px 0 0 34px">
<span style="position:absolute;right:100%;margin-right:6px;top:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(hi, 0)} ct</span>
<span style="position:absolute;right:100%;margin-right:6px;bottom:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(lo, 0)}</span>
<div style="position:absolute;inset:0;display:flex;gap:1px">${bars}</div>${limitLine}${deadlineLine}</div>
<div style="position:relative;height:12px;margin:2px 0 0 34px">${ticks.join('')}</div>`;
}

/** Heute und morgen als zwei Diagramme nebeneinander (auf dem Handy untereinander). */
function charts(P, ctx, S) {
  const days = [0, 1].map((d) => ({ d, rows: P.all.filter((s) => s.day === d) })).filter((x) => x.rows.length >= 4);
  if (!days.length) return chart(P, [], NaN);
  const col = ({ d, rows }) => {
    const v = P.dv[d];
    const own = d === 1 && S.car?.tomorrow;
    const sub = v.sofort ? 'Sofortladen' : `Preisgrenze ${Number.isFinite(v.limit) ? fmt(v.limit, 1) : '–'} ct · ${fmt(v.power, 1)} kW`;
    return `<div style="min-width:0;display:flex;flex-direction:column;gap:2px;${ctx.phone ? 'flex:0 0 190px' : 'flex:1 1 0;min-height:0'}"><div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b style="font-size:13px">${d ? 'Morgen' : 'Heute'}</b><span class="k">${sub}${own ? ' · eigene Werte' : ''}</span></div>${chart(P, rows, v.limit)}</div>`;
  };
  return `<div style="${ctx.phone ? 'flex:0 0 auto' : 'flex:1 1 0;min-height:0'};display:flex;flex-direction:${ctx.phone ? 'column' : 'row'};gap:${ctx.phone ? 10 : 18}px">${days.map(col).join('')}</div>`;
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
      : `Mit diesen Einstellungen nur ${fmt(P.reached, 0)} % von ${fmt(P.target, 0)} % bis ${hhmm(P.deadline)} Uhr${P.complete ? '' : ' (Preise für morgen fehlen noch)'} – Preisgrenze anheben oder Sofortladen nutzen.`;
  const assume = P.known ? '' : `<span class="pill" style="background:rgba(245,183,59,.14);color:#F5B73B">Annahme: Akku bei 30 %</span>`;
  const cost = P.got > 0 ? `<span>Kosten ca. <b class="num" style="color:var(--text)">${fmt(P.cost, 2)} €</b></span>` : '';
  const when = wins.length ? `<span>Laden: ${wins.slice(0, 5).join(', ')}${wins.length > 5 ? ' …' : ''} Uhr</span>` : '';
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:6px">
<div style="display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap"><span class="lbl">Ladevorschau bis zur Abfahrt</span>${assume}<span class="k" style="margin-left:auto">${P.sofort ? 'Sofortladen: lädt sofort' : `lädt mit ${fmt(P.power, 1)} kW in allen Zeiten bis ${Number.isFinite(P.limit) ? fmt(P.limit, 1) : '–'} ct`}${pvTom != null ? ` · PV-Prognose morgen ${fmt(pvTom, 1)} kWh` : ''}</span></div>
<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--soft)"><b style="color:${ok ? GREEN : '#F5B73B'}">${esc(result)}</b>${cost}${when}</div>
${charts(P, ctx, S)}
<div style="display:flex;gap:4px 16px;flex-wrap:wrap;font-size:11px;color:var(--soft);align-items:center"><span style="display:flex;align-items:center;gap:5px"><i style="width:9px;height:9px;border-radius:3px;background:${GREEN}"></i>Laden geplant</span><span style="display:flex;align-items:center;gap:5px"><i style="width:9px;height:9px;border-radius:3px;background:rgba(61,214,140,.28)"></i>günstig, nicht nötig</span><span style="display:flex;align-items:center;gap:5px"><i style="width:9px;height:9px;border-radius:3px;background:#3A4757"></i>zu teuer</span>${ctx.phone ? '' : '<span class="k" style="margin-left:auto">PV-Überschuss und das Tibber-Bestpreisfenster kommen zusätzlich dazu und sind hier nicht eingerechnet.</span>'}</div>
</section>`;
}

// --- Fahrzeug -------------------------------------------------------------------------

function carCard(S, U = {}, ctx = {}) {
  const W = S.wallbox || {}, C = S.car || {};
  const known = C.soc != null && C.soc > 0;
  const kw = S.power?.wallbox != null ? S.power.wallbox / 1000 : null;
  let pill;
  if (!W.plugged) pill = ['Kein Auto angesteckt', 'var(--tile)', 'var(--mute)'];
  else if (W.charging) pill = [`Lädt · ${fmt(kw, 1)} kW`, 'rgba(61,214,140,.14)', GREEN];
  else if (W.enabled) pill = ['Bereit · Freigabe erteilt', 'rgba(90,169,255,.14)', 'var(--accent)'];
  else pill = ['Angesteckt · wartet auf günstigen Strom', 'rgba(245,183,59,.14)', '#F5B73B'];
  const bar = known ? `<div style="height:6px;border-radius:3px;background:var(--track);overflow:hidden"><i style="display:block;height:100%;width:${Math.min(100, C.soc)}%;background:${GREEN}"></i></div>` : '<div style="height:6px;border-radius:3px;background:var(--track)"></div>';
  const tile = (label, value, sub) => `<div class="tile"><span class="k">${label}</span><b class="num" style="font-size:18px">${value}</b><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</span></div>`;
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:10px;padding:0;overflow:hidden">
<div style="position:relative;flex:0 0 ${ctx.phone ? 200 : 188}px;background:#050506"><img src="tavascan.webp" alt="${esc(C.name || 'Fahrzeug')}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:50% 50%;display:block">
<div style="position:absolute;left:14px;top:12px;display:flex;flex-direction:column;gap:4px"><b style="font-size:17px;color:#fff;text-shadow:0 1px 6px rgba(0,0,0,.7)">${esc(C.name || 'Fahrzeug')}</b></div>
<span class="pill" style="position:absolute;left:14px;bottom:12px;background:${pill[1]};color:${pill[2]};backdrop-filter:blur(6px)">${pill[0]}</span></div>
<div style="padding:0 16px 14px;display:flex;flex-direction:column;gap:10px;flex:1 1 0;min-height:0">
<div style="display:flex;flex-direction:column;gap:5px"><div style="display:flex;align-items:baseline;gap:8px"><b class="num" style="font-size:26px">${known ? `${fmt(C.soc, 0)} %` : '–'}</b><span class="k">${known ? `Akku · Ziel ${fmt(C.target_soc, 0)} %` : 'Akkustand kommt, sobald das Fahrzeug verbunden ist'}</span></div>${bar}</div>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${tile('Reichweite', C.range_km > 0 ? `${fmt(C.range_km, 0)} km` : '–', 'laut Fahrzeug')}${tile('Sitzung', W.session_kwh != null ? `${fmt(W.session_kwh, 1)} kWh` : '–', 'seit Anstecken')}${tile('Wallbox gesamt', W.total_kwh != null ? `${fmt(W.total_kwh, 0)} kWh` : '–', 'bisher geladen')}</div>
</div></section>`;
}

// --- Ladeeinstellungen ----------------------------------------------------------------

function switchHtml(act, on, label, locked) {
  return `<button type="button" data-act="${act}" ${locked ? 'disabled' : ''} role="switch" aria-checked="${on}" aria-label="${label}" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track)'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
}

const stepBtn = (act, ds, label, sign, dis) => `<button type="button" data-act="${act}" ${ds} ${dis} aria-label="${label}" class="nav3d" style="justify-content:center;padding:0;border-radius:10px;width:34px;height:34px;font-size:19px;color:var(--text)">${sign}</button>`;

function stepTile(kind, key, title, hint, value, dis) {
  return `<div style="display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px 10px;border-radius:12px;background:var(--tile)">
<span style="font-size:12px;font-weight:600">${title}</span>
<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">${stepBtn(`${kind}:step`, `data-key="${key}" data-dir="-1"`, `${title} weniger`, '−', dis)}<span class="num" style="font-size:16px;text-align:center">${value}</span>${stepBtn(`${kind}:step`, `data-key="${key}" data-dir="1"`, `${title} mehr`, '+', dis)}</div>
<span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${hint}</span></div>`;
}

const wbValue = (U, S, key) => {
  const c = S.wallbox?.ctl?.[key];
  if (!c) return null;
  return U.wbDraft?.[c.id] != null ? U.wbDraft[c.id] : Number(c.state);
};
const carValue = (U, S, key) => (U.carDraft?.[key] != null ? U.carDraft[key] : S.car?.[key]);
/** Wert für morgen: Entwurf, eigener Wert für morgen, sonst der von heute. */
const TOM_KEYS = ['max_preis', 'max_strom', 'target_soc', 'ready_by'];
const tomValue = (U, S, key) => {
  if (U.carDraft?.[`t_${key}`] != null) return U.carDraft[`t_${key}`];
  const own = S.car?.tomorrow?.[key];
  if (own != null) return own;
  return key === 'max_preis' || key === 'max_strom' ? wbValue(U, S, key) : S.car?.[key];
};

function settingsCard(S, U, ctx = {}) {
  const ctl = S.wallbox?.ctl || {};
  const locked = S.control?.enabled === false || !U.wsOpen;
  const dis = locked ? 'disabled' : '';
  const on = (k) => (U.wbDraft?.[ctl[k]?.id] != null ? !!U.wbDraft[ctl[k].id] : ctl[k]?.state === 'on');
  const autoOn = S.wallbox?.auto_on;
  const wbTiles = WB_FIELDS.map(([key, title, hint, , show]) => {
    const v = wbValue(U, S, key);
    const lim = Number(S.wallbox?.limit_a);
    const h = key === 'max_strom' && lim > 0 && lim < v ? `Wallbox max. ${fmt(lim, 1)} A (${fmt(lim * LOAD_KW, 1)} kW)` : hint;
    return v == null ? '' : stepTile('wb', key, title, h, show(v), dis);
  });
  const carTiles = CAR_FIELDS.map(([key, title, hint, , , , show]) => {
    const v = carValue(U, S, key);
    return stepTile('car', key, title, hint, show(v), dis);
  });
  const tomorrow = U.carDay === 'tomorrow';
  const tomTile = (key, title, hint, show) => stepTile('car', `t_${key}`, title, hint, show(tomValue(U, S, key)), dis);
  const tomTiles = [
    ctl.max_preis ? tomTile('max_preis', 'Preisgrenze', 'lädt mit voller Leistung bis', (v) => `${fmt(v, 1)} ct`) : '',
    ctl.max_strom ? tomTile('max_strom', 'Maximaler Strom', 'höchstens 16 A = 11 kW', (v) => `${fmt(v, 0)} A`) : '',
    tomTile('target_soc', 'Ladeziel', 'Akkustand für morgen früh', (v) => `${fmt(v, 0)} %`),
    tomTile('ready_by', 'Fertig bis', 'Abfahrt morgen', (v) => v),
  ].join('');
  const tiles = tomorrow ? tomTiles : [wbTiles[0], wbTiles[1], wbTiles[2], carTiles[0], wbTiles[3], wbTiles[4], carTiles[1], carTiles[2]].filter(Boolean).join('');
  const sw = (k, title, hint) => ctl[k] ? `<div style="display:flex;align-items:center;gap:12px">${switchHtml(`wb:toggle`, on(k), title, locked).replace('data-act="wb:toggle"', `data-act="wb:toggle" data-key="${k}"`)}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:14px">${title}</b><span class="k">${hint}</span></div></div>` : '';
  const seg = (id, label, on) => `<button type="button" class="nav3d" data-act="car:day" data-v="${id}" aria-pressed="${on}" style="justify-content:center;height:30px;padding:0 12px;border-radius:9px;font-size:12px;${on ? 'outline:2px solid var(--accent)' : ''}">${label}</button>`;
  const dayTabs = `<span style="display:flex;gap:6px">${seg('today', 'Heute', !tomorrow)}${seg('tomorrow', S.car?.tomorrow ? 'Morgen ●' : 'Morgen', tomorrow)}</span>`;
  const err = U.ctlErr && Date.now() - U.ctlErr.at < 15000 ? `<span style="font-size:12px;color:#EF5350">Nicht gespeichert: ${esc(U.ctlErr.text)}</span>` : '';
  const status = autoOn === false ? '<span class="pill" style="background:rgba(239,83,80,.14);color:#EF5350">Automation ausgeschaltet</span>' : '<span class="pill" style="background:rgba(61,214,140,.14);color:#3DD68C">Automation läuft</span>';
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap"><span class="lbl">Ladeeinstellungen</span>${dayTabs}${tomorrow ? '' : status}${err}<span class="k" style="margin-left:auto">${tomorrow ? 'Werden um Mitternacht übernommen' : 'Gelten sofort für die Lastmanagement-Automation'}</span></div>
<div style="display:flex;gap:28px;flex-wrap:wrap">${tomorrow
    ? `<div style="display:flex;align-items:center;gap:12px">${switchHtml('car:tsofort', (U.carDraft?.t_sofort ?? S.car?.tomorrow?.sofort ?? on('sofort')) === true, 'Sofortladen morgen', locked)}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:14px">Sofortladen morgen</b><span class="k">Preis egal, sofort mit voller Leistung</span></div></div>`
    : `${sw('aktiv', 'Lastmanagement', 'schaltet das automatische Laden')}${sw('sofort', 'Sofortladen', 'Preis egal, sofort mit voller Leistung')}`}</div>
<div style="display:grid;grid-template-columns:repeat(${ctx.phone ? 2 : 4},minmax(0,1fr));gap:8px">${tiles}</div>
${tomorrow ? `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><button type="button" class="nav3d" data-act="car:treset" ${dis || ''} ${S.car?.tomorrow ? '' : 'disabled'} style="height:34px;padding:0 14px;border-radius:10px;font-size:13px">Wie heute</button><span class="k">${S.car?.tomorrow ? 'Für morgen gelten eigene Werte. Nicht geänderte Felder übernehmen den Stand von heute.' : 'Noch nichts eingegeben, morgen gilt der Stand von heute. Ein Tipp auf + oder − legt eigene Werte an.'}</span></div>` : ''}
</section>`;
}

export function autoHtml(S, U, profile = 'tablet') {
  return gridHtml(profile, layoutFor(profile, 'auto'), (id, ctx) => {
    if (id === 'fahrzeug') return carCard(S, U, ctx);
    if (id === 'laden') return settingsCard(S, U, ctx);
    if (id === 'vorschau') return previewCard(S, ctx);
    return '';
  });
}

// --- Bedienung ------------------------------------------------------------------------

/** Tipp auf Schalter oder Plus/Minus bei den Wallbox-Helfern. send(id, wert, text) schaltet in Home Assistant. */
export function wbAction(U, S, op, ds, send) {
  const ctl = S.wallbox?.ctl || {};
  const c = ctl[ds.key];
  if (!c) return;
  if (op === 'toggle') {
    const was = U.wbDraft?.[c.id] != null ? !!U.wbDraft[c.id] : c.state === 'on';
    send(c.id, !was, `${c.label}: ${was ? 'aus' : 'an'}`);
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
  if (op === 'day') { U.carDay = ds.v; return; }
  if (op === 'treset') { U.carDraft = {}; send({ tomorrow: null }); return; }
  if (op === 'tsofort') {
    const was = (S.car?.tomorrow?.sofort ?? S.wallbox?.ctl?.sofort?.state === 'on') === true;
    U.carDraft = { ...(U.carDraft || {}), t_sofort: !was };
    send({ tomorrow: { sofort: !was } });
    return;
  }
  if (op !== 'step') return;
  if (ds.key?.startsWith('t_')) {
    const key = ds.key.slice(2);
    if (!TOM_KEYS.includes(key)) return;
    const ctl = S.wallbox?.ctl || {};
    const cur = tomValue(U, S, key);
    let next;
    if (key === 'ready_by') {
      next = toTime((toMin(cur) + Number(ds.dir) * 30 + 1440) % 1440);
    } else if (key === 'target_soc') {
      next = Math.min(100, Math.max(20, Math.round((Number(cur) + Number(ds.dir) * 5) / 5) * 5));
    } else {
      const f = WB_FIELDS.find((x) => x[0] === key);
      const c = ctl[key];
      if (!c) return;
      next = Math.min(c.max, Math.max(c.min, Math.round((Number(cur) + Number(ds.dir) * f[3]) / f[3]) * f[3]));
      next = Number(next.toFixed(f[3] < 1 ? 1 : 0));
    }
    if (next === cur) return;
    U.carDraft = { ...(U.carDraft || {}), [`t_${key}`]: next };
    send({ tomorrow: { [key]: next } });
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
