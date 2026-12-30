import { layoutFor, gridHtml } from './layout.js';
import { innerGrid } from './inner.js';
import { esc, fmt } from './util.js';
import { wwState, zMin, zCls, zNum } from './ziel.js';
import { helpBtn } from './hilfe.js';
import { PO, priceColorer, priceLegend, nowColor, priceOverlay } from './preisopts.js';

// Reiter "Warmwasser": großes Vorschau-Diagramm (Strompreis und geplante Boost-Zeiten) mit Schalter und Einstellwerten.
// Die Planung rechnet der Server (app/ww_auto.py, S.ww_auto.plan). Hier wird sie nur gezeichnet.

const GREEN = '#3DD68C';
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

const FIELDS = [
  // key, Titel, Hinweis, Schritt, min, max, Anzeige
  ['plan_hours', 'Günstigste Stunden', 'je Tag zusätzlich heizen', 0.5, 0, 12, (v) => (v > 0 ? `${fmt(v, 1)} h` : 'aus')],
  ['limit_ct', 'Preisgrenze', 'immer heizen bis', 0.5, -5, 80, (v) => `${fmt(v, 1)} ct`],
  ['pv_surplus_w', 'PV-Überschuss', 'auch bei Einspeisung ab', 250, 0, 10000, (v) => (v > 0 ? `${fmt(v / 1000, 2)} kW` : 'aus')],
  ['base_temp', 'Sonst', 'heizt bis', 1, 35, 60, (v) => `${fmt(v, 0)} °C`],
  ['boost_temp', 'Bei günstigem Strom', 'heizt dann bis', 1, 40, 65, (v) => `${fmt(v, 0)} °C`],
  ['hold_min', 'Pause beim Wechseln', 'mindestens so lange', 5, 5, 180, (v) => `${fmt(v, 0)} min`],
];

/** Preisfelder von heute und morgen mit Plan-Code: 2 = günstigste Stunden, 1 = unter der Preisgrenze, 0 = nichts. */
export function wwRows(S, now = Date.now()) {
  const A = S.ww_auto || {};
  const codes = A.plan?.codes || '';
  const t0 = A.plan?.t0;
  const rows = [];
  if (!codes || t0 == null) return rows;
  let off = 0;
  [S.price?.today || [], S.price?.tomorrow || []].forEach((arr, day) => {
    if (arr.length < 24) return;
    const dur = 24 / arr.length;
    arr.forEach((p, i) => {
      const code = Number(codes[off + i] ?? 0);
      const t = t0 + day * 86400000 + i * dur * 3600000;
      rows.push({ t, end: t + dur * 3600000, dur, p, code, past: t + dur * 3600000 <= now, now: t <= now && now < t + dur * 3600000 });
    });
    off += arr.length;
  });
  return rows;
}

/** Zusammenhängende Heizzeiträume (ab jetzt) als Text. */
function windows(rows, from, to) {
  const out = [];
  let cur = null;
  rows.forEach((r) => {
    if (r.code > 0 && r.end > from && r.t < to) {
      if (cur && Math.abs(cur.end - r.t) < 1000) cur.end = r.end;
      else { cur = { start: Math.max(r.t, from), end: r.end }; out.push(cur); }
    } else cur = null;
  });
  return out.map((w) => `${hhmm(w.start)}–${hhmm(w.end)}`);
}

function chart(rows, A, limit, boostT, baseT, on, ctx = {}) {
  if (rows.length < 24) return '<div style="flex:1;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten für die Vorschau</div>';
  const prices = rows.map((r) => r.p);
  const hi = Math.max(...prices, Number.isFinite(limit) ? limit : 0, 1), lo = Math.min(...prices, 0);
  const range = hi - lo || 1;
  const zero = ((0 - lo) / range) * 100;
  const color = priceColorer(prices);
  const top = (i) => ((hi - Math.max(0, prices[i])) / range) * 100;
  const nowI = rows.findIndex((r) => r.t <= Date.now() && Date.now() < r.t + r.dur * 3600000);
  const bars = rows.map((s, i) => {
    const bottom = s.p >= 0 ? zero : ((s.p - lo) / range) * 100;
    const h = (Math.abs(s.p) / range) * 100;
    const col = i === nowI && PO.now_label ? nowColor() : color(s.p);
    const op = (s.code === 2 ? 1 : s.code === 1 ? 0.75 : 0.42) * (s.past ? 0.45 : 1); // kräftig = es wird geheizt, blass = nicht
    return `<div style="flex:1 1 0;min-width:0;position:relative;height:100%"><div style="position:absolute;left:0;right:0;bottom:${bottom.toFixed(2)}%;height:${h.toFixed(2)}%;min-height:2px;border-radius:2px;background:${col};opacity:${op}"></div></div>`;
  }).join('');
  const strip = rows.map((s) => `<div style="flex:1 1 0;min-width:0;height:100%;background:${s.code > 0 ? 'var(--accent)' : 'var(--tile)'};opacity:${s.past ? 0.35 : on ? 1 : 0.45}"></div>`).join('');
  const first = rows[0].t, last = rows[rows.length - 1].end, span = last - first;
  const x = (t) => (((t - first) / span) * 100).toFixed(2);
  const ticks = [];
  const stepH = span > 30 * 3600000 ? 4 : 2;
  const tk = new Date(first);
  tk.setMinutes(0, 0, 0);
  tk.setHours(tk.getHours() + 1);
  while (tk.getHours() % stepH) tk.setHours(tk.getHours() + 1);
  for (; tk.getTime() < last; tk.setHours(tk.getHours() + stepH)) {
    ticks.push(`<span style="position:absolute;left:${x(tk.getTime())}%;font-size:10px;color:var(--mute);transform:translateX(-50%)">${pad(tk.getHours())}</span>`);
  }
  const mid = new Date(first);
  mid.setHours(24, 0, 0, 0);
  const dayLine = mid.getTime() < last
    ? `<div style="position:absolute;top:0;bottom:0;left:${x(mid.getTime())}%;border-left:1px dashed var(--line);pointer-events:none"><span style="position:absolute;top:-13px;left:6px;font-size:10px;color:var(--mute)">Morgen</span></div>` : '';
  const nowRow = rows.find((r) => r.now);
  const nowT = nowRow ? Date.now() : null;
  // Das Schild „jetzt … ct“ steht schon über dem Balken, dann zeigt die Linie keine Uhrzeit
  const nowLine = nowT && PO.now_line ? `<div style="position:absolute;top:-4px;bottom:0;left:${x(nowT)}%;border-left:2px solid var(--accent);pointer-events:none">${PO.now_label ? '' : `<span style="position:absolute;top:-14px;left:5px;font-size:10px;font-weight:600;color:var(--accent);white-space:nowrap">jetzt ${hhmm(nowT)}</span>`}</div>` : '';
  const limitLine = Number.isFinite(limit) && limit <= hi && limit >= lo
    ? `<div style="position:absolute;left:0;right:0;top:${(((hi - limit) / range) * 100).toFixed(2)}%;border-top:1px dashed ${GREEN};pointer-events:none"><span style="position:absolute;right:4px;top:-13px;font-size:10px;color:${GREEN};white-space:nowrap">Preisgrenze ${fmt(limit, 1)} ct</span></div>` : '';
  return `<div style="position:relative;flex:1 1 0;min-height:0;margin:${PO.now_label || PO.labels === 'auto' ? 26 : 18}px 0 0 34px">
<span style="position:absolute;right:100%;margin-right:6px;top:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(hi, 0)} ct</span>
<span style="position:absolute;right:100%;margin-right:6px;bottom:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(lo, 0)}</span>
<div style="position:absolute;inset:0;display:flex;gap:1px">${bars}</div>${dayLine}${limitLine}${nowLine}${priceOverlay(prices, top, nowI, (ctx.w || 800) - 70, ((hi - prices.reduce((a, b) => a + b, 0) / prices.length) / range) * 100)}</div>
<div style="position:relative;height:12px;margin:2px 0 0 34px">${ticks.join('')}</div>
<div style="position:relative;display:flex;align-items:center;margin:4px 0 0 34px;height:16px"><span style="position:absolute;right:100%;margin-right:6px;font-size:10px;color:var(--mute);white-space:nowrap">Soll</span><div style="flex:1;height:100%;display:flex;gap:1px;border-radius:4px;overflow:hidden">${strip}</div></div>`;
}

const deg = (v, d = 1) => (v == null ? '–' : `${fmt(v, d)} °C`);

function tankSvg(temp, base, boost, charging) {
  // Füllstand = Temperatur zwischen 20 °C und Boost-Temperatur, nur zur Anschauung.
  const hi = Math.max(boost || 55, 40);
  const frac = temp == null ? 0 : Math.min(1, Math.max(0.05, (temp - 20) / (hi - 20)));
  const top = 24 + (1 - frac) * 92;
  const hot = temp != null && temp >= (base || 48);
  const col = hot ? '#FF7A59' : '#5AA9FF';
  return `<svg viewBox="0 0 120 150" height="100%" role="img" aria-label="Warmwasserspeicher" style="display:block;height:100%">
<defs><linearGradient id="wt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".95"/><stop offset="1" stop-color="#5AA9FF" stop-opacity=".55"/></linearGradient><clipPath id="wc"><rect x="22" y="20" width="76" height="104" rx="14"/></clipPath></defs>
<ellipse cx="60" cy="141" rx="44" ry="5" fill="#000" opacity=".3"/>
<rect x="22" y="20" width="76" height="104" rx="14" fill="var(--inner)" stroke="var(--mute)" stroke-opacity=".6" stroke-width="1.6"/>
<g clip-path="url(#wc)"><rect x="22" y="${top.toFixed(1)}" width="76" height="${(124 - top).toFixed(1)}" fill="url(#wt)"/><path d="M22 ${top.toFixed(1)}q10 -5 19 0t19 0t19 0t19 0" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1.5"/></g>
<rect x="22" y="20" width="76" height="104" rx="14" fill="none" stroke="var(--mute)" stroke-opacity=".6" stroke-width="1.6"/>
<rect x="30" y="124" width="10" height="9" rx="2" fill="var(--mute)" opacity=".6"/><rect x="80" y="124" width="10" height="9" rx="2" fill="var(--mute)" opacity=".6"/>
<path d="M44 20V8h8M76 20V8h-8" fill="none" stroke="var(--mute)" stroke-opacity=".7" stroke-width="3" stroke-linecap="round"/>
${charging ? '<path d="M60 52c9 11 13 18 13 26a13 13 0 0 1-26 0c0-8 4-15 13-26z" fill="#fff" fill-opacity=".85"/>' : ''}
</svg>`;
}

function tankCard(S, U, ctx = {}) {
  const H = S.hp || {}, A = S.ww_auto || {};
  const val = (k) => (U.wwDraft?.[k] != null ? U.wwDraft[k] : A[k]);
  const temp = H.ww_temp;
  const boost = Number(val('boost_temp')) || 55;
  const base = Number(val('base_temp')) || 48;
  const pct = temp == null ? 0 : Math.min(100, Math.max(0, ((temp - 20) / (boost - 20)) * 100));
  const mark = Math.min(100, Math.max(0, ((base - 20) / (boost - 20)) * 100));
  let pill;
  if (H.ww_charging) pill = ['Heizt gerade · Warmwasser', 'rgba(61,214,140,.14)', GREEN];
  else pill = ['Speicher lädt nicht', 'var(--tile)', 'var(--mute)'];
  const tile = (label, value, sub) => `<div class="tile"><span class="k">${label}</span><b class="num" style="font-size:18px">${value}</b><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</span></div>`;
  const tp = {
    bild: `<div style="position:relative;flex:0 0 138px;background:#050506;display:flex;align-items:center;justify-content:${ctx.phone ? 'flex-end;padding-right:24px' : 'center'}"><div style="height:130px">${tankSvg(temp, base, boost, !!H.ww_charging)}</div>
<div style="position:absolute;left:14px;top:12px"><b style="font-size:17px;color:#fff;text-shadow:0 1px 6px rgba(0,0,0,.7)">Warmwasserspeicher</b></div>
<span class="pill" style="position:absolute;left:14px;bottom:12px;background:${pill[1]};color:${pill[2]};backdrop-filter:blur(6px)">${pill[0]}</span></div>`,
    akku: `<div style="display:flex;flex-direction:column;gap:5px"><div style="display:flex;align-items:baseline;gap:8px"><b ${zNum(zMin(temp, H.ww_setpoint))} style="font-size:26px">${deg(temp)}</b><span class="k">Speicher (TW1) · Soll ${H.ww_setpoint == null ? '–' : `${fmt(H.ww_setpoint, 0)} °C`}</span></div>
<div style="position:relative;height:6px;border-radius:3px;background:var(--track);overflow:visible"><i style="display:block;height:100%;width:${pct.toFixed(1)}%;border-radius:3px;background:${GREEN}"></i><b style="position:absolute;left:${mark.toFixed(1)}%;top:-3px;width:2px;height:12px;background:var(--text);opacity:.6" title="Normal ${fmt(base, 0)} °C"></b></div></div>`,
    intern: tile('Intern', deg(H.ww_temp_internal), 'Temperatur im Gerät'),
    zusatz: tile('Zusatzheizer', H.aux ? esc(H.aux) : '–', 'Heizstab'),
    strom: tile('Strom Warmwasser', H.energy?.ww == null ? '–' : `${fmt(H.energy.ww, 0)} kWh`, 'Kompressor, gesamt'),
  };
  tp.temp = tp.akku;
  delete tp.akku;
  const own = innerGrid('wp-ww.tank', tp, ctx);
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:8px;padding:0;overflow:hidden">
${own || `${tp.bild}
<div style="padding:0 16px 12px;display:flex;flex-direction:column;gap:8px;flex:1 1 0;min-height:0">
${tp.temp}
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px">${tp.intern}${tp.zusatz}${tp.strom}</div>
</div>`}</section>`;
}

function settingsCard(S, U, ctx = {}) {
  const A = S.ww_auto || {};
  const locked = S.control?.enabled === false || !U.wsOpen;
  const dis = locked ? 'disabled' : '';
  const val = (k) => (U.wwDraft?.[k] != null ? U.wwDraft[k] : A[k]);
  const on = !!A.enabled;
  const mode = A.mode || 'off';
  const pill = mode === 'wait'
    ? '<span class="pill" style="background:var(--tile);color:var(--soft)">startet …</span>'
    : mode === 'boost'
      ? `<span class="pill" style="background:rgba(61,214,140,.14);color:${GREEN}">Heizt · Soll ${fmt(A.target, 0)} °C</span>`
      : mode === 'normal'
        ? `<span class="pill" style="background:rgba(61,214,140,.14);color:${GREEN}">Automatik läuft · Soll ${fmt(A.target, 0)} °C</span>`
        : '<span class="pill" style="background:var(--tile);color:var(--mute)">Automatik aus</span>';
  const sw = `<button type="button" data-act="ww:toggle" ${dis} role="switch" aria-checked="${on}" aria-label="Warmwasser-Automatik" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track)'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
  const sb = 'justify-content:center;padding:0;border-radius:10px;width:34px;height:34px;font-size:19px;color:var(--text)';
  const Z = wwState(S, val, wwRows(S).find((r) => r.now)?.code);
  const tileList = FIELDS.map(([key, title, hint, , , , show]) => `<div class="${zCls(Z[key], true)}" style="display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px 10px;border-radius:12px;background:var(--tile)">
<span style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${title}${helpBtn(`ww-${key}`, title)}</span>
<div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><button type="button" class="nav3d" data-act="ww:step" data-key="${key}" data-dir="-1" ${dis} aria-label="${title} weniger" style="${sb}">−</button><span ${zNum(Z[key])} style="font-size:16px;text-align:center">${show(Number(val(key)))}</span><button type="button" class="nav3d" data-act="ww:step" data-key="${key}" data-dir="1" ${dis} aria-label="${title} mehr" style="${sb}">+</button></div>
<span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${hint}</span></div>`);
  const err = A.error ? `<span style="font-size:12px;color:#EF5350">Nicht gesetzt: ${esc(A.error)}</span>` : '';
  const ctlErr = U.wwErr && Date.now() - U.wwErr.at < 15000 ? `<span style="font-size:12px;color:#EF5350">Nicht gespeichert: ${esc(U.wwErr.text)}</span>` : '';
  const reason = on && A.reason ? esc(A.reason) + (A.hold_left ? ` · Umschalten frühestens in ${A.hold_left} min` : '') : 'Aus: die Solltemperatur bleibt, wie sie ist';
  const parts = { kopf: `<div style="display:flex;align-items:center;gap:4px 12px;flex-wrap:wrap"><span class="lbl">Warmwasser nach Strompreis</span>${pill}${err}${ctlErr}<span class="k" style="margin-left:auto">Gelten sofort</span></div>`, schalter: `<div style="display:flex;align-items:center;gap:12px">${sw}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:14px">Warmwasser nach Strompreis${helpBtn('ww-enabled', 'Warmwasser nach Strompreis')}</b><span class="k">${reason}</span></div></div>` };
  tileList.forEach((t, i) => { parts[`t${i}`] = t; });
  const own = innerGrid('wp-ww.einst', parts, ctx);
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">
${own || `${parts.kopf}
${parts.schalter}
<div style="display:grid;grid-template-columns:repeat(${ctx.phone ? 2 : 3},minmax(0,1fr));gap:8px">${tileList.join('')}</div>`}
</section>`;
}

function previewCard(S, U, ctx = {}) {
  const A = S.ww_auto || {};
  const val = (k) => (U.wwDraft?.[k] != null ? U.wwDraft[k] : A[k]);
  const on = !!A.enabled;
  const rows = wwRows(S);
  const now = Date.now();
  const dayEnd = new Date(now); dayEnd.setHours(24, 0, 0, 0);
  const wToday = windows(rows, now, dayEnd.getTime());
  const wTom = windows(rows, dayEnd.getTime(), dayEnd.getTime() + 86400000);
  const tomKnown = rows.some((r) => r.t >= dayEnd.getTime());
  const heatH = (from, to) => rows.filter((r) => r.code > 0 && r.end > from && r.t < to).reduce((a, r) => a + r.dur, 0);
  const todayTxt = wToday.length ? `${wToday.slice(0, 4).join(', ')}${wToday.length > 4 ? ' …' : ''} Uhr (${fmt(heatH(now, dayEnd.getTime()), 1)} h)` : 'kein Heizen geplant';
  const tomTxt = tomKnown ? (wTom.length ? `${wTom.slice(0, 4).join(', ')}${wTom.length > 4 ? ' …' : ''} Uhr (${fmt(heatH(dayEnd.getTime(), dayEnd.getTime() + 86400000), 1)} h)` : 'kein Heizen geplant') : 'Preise kommen am Nachmittag';
  const hours = Number(val('plan_hours')) || 0;
  const rule = `${hours > 0 ? `heizt in den günstigsten ${fmt(hours, 1)} h je Tag und ` : 'heizt '}in allen Zeiten bis ${fmt(Number(val('limit_ct')), 1)} ct${Number(val('pv_surplus_w')) > 0 ? ` oder bei Einspeisung ab ${fmt(Number(val('pv_surplus_w')) / 1000, 2)} kW` : ''}`;
  const pvTom = S.energy?.pv_forecast_tomorrow;
  const dot = (c) => `<i style="width:9px;height:9px;border-radius:3px;background:${c}"></i>`;
  const chartHtml = chart(rows, A, Number(val('limit_ct')), Number(val('boost_temp')), Number(val('base_temp')), on, ctx);
  const parts = {
    kopf: `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span class="lbl">Warmwasservorschau · heute und morgen</span>${on ? '' : '<span class="pill" style="background:rgba(245,183,59,.14);color:#F5B73B">Automatik aus: nur Vorschau</span>'}<span class="k" style="margin-left:auto;${ctx.phone ? 'flex:1 1 100%' : ''}">${rule}${pvTom != null ? ` · PV-Prognose morgen ${fmt(pvTom, 1)} kWh` : ''}</span></div>`,
    zeile: `<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--soft)"><b style="color:${GREEN}">Heute noch: ${todayTxt}</b><span>Morgen: ${tomTxt}</span></div>`,
    diagramm: `<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column">${chartHtml}</div>`,
    legende: `<div style="display:flex;gap:${ctx.phone ? 10 : 16}px;font-size:11px;color:var(--soft);align-items:center;flex-wrap:wrap">${priceLegend()}<span>kräftig: Heizen geplant (am kräftigsten in den günstigsten Stunden) · blass: kein Heizen</span><span class="k" style="margin-left:auto;${ctx.phone ? 'flex:1 1 100%' : ''}">Streifen „Soll“: ${fmt(Number(val('boost_temp')), 0)} °C beim Heizen (hell), sonst ${fmt(Number(val('base_temp')), 0)} °C · PV-Überschuss und Umschaltsperre nicht eingerechnet</span></div>`,
  };
  const own = innerGrid('wp-ww.vorschau', parts, ctx);
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:6px">
${own || `${parts.kopf}
${parts.zeile}
${chartHtml}
${parts.legende}`}
</section>`;
}

/** Ganzer Reiter Warmwasser: Speicher, Einstellungen und Vorschau (gleicher Aufbau wie die Seite Auto). */
export function wwHtml(S, U, profile = 'tablet') {
  return gridHtml(profile, layoutFor(profile, 'wp-ww'), (id, ctx) => {
    if (id === 'tank') return tankCard(S, U, ctx);
    if (id === 'einst') return settingsCard(S, U, ctx);
    if (id === 'vorschau') return previewCard(S, U, ctx);
    return '';
  }, { inner: true, rows: 12 });
}

/** Tipp auf Schalter oder Plus/Minus. send(patch) speichert in den Einstellungen (ww_auto). */
export function autoAction(U, S, op, ds, send) {
  const A = S.ww_auto || {};
  if (op === 'toggle') { send({ enabled: !A.enabled }); return; }
  if (op !== 'step') return;
  const f = FIELDS.find((x) => x[0] === ds.key);
  if (!f) return;
  const [key, , , step, lo, hi] = f;
  const cur = U.wwDraft?.[key] != null ? U.wwDraft[key] : A[key];
  const dec = step < 1 ? 1 : 0;
  const next = Number(Math.min(hi, Math.max(lo, Math.round((Number(cur) + Number(ds.dir) * step) / step) * step)).toFixed(dec));
  // Boost darf nie unter Normal liegen: Normal zieht Boost nach oben mit, Boost stoppt bei Normal.
  const base = key === 'base_temp' ? next : (U.wwDraft?.base_temp ?? A.base_temp);
  const boost = key === 'boost_temp' ? Math.max(next, base) : (U.wwDraft?.boost_temp ?? A.boost_temp);
  const patch = { [key]: key === 'boost_temp' ? boost : next };
  if (key === 'base_temp' && boost < base) patch.boost_temp = base;
  U.wwDraft = { ...(U.wwDraft || {}), ...patch };
  send(patch);
}
