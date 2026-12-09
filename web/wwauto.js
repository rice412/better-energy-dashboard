import { esc, fmt } from './util.js';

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
  ['base_temp', 'Normal', 'Solltemperatur sonst', 1, 35, 60, (v) => `${fmt(v, 0)} °C`],
  ['boost_temp', 'Boost', 'Solltemperatur beim Heizen', 1, 40, 65, (v) => `${fmt(v, 0)} °C`],
];

const btn = 'border:0;border-radius:10px;font-weight:600;white-space:nowrap';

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

function chart(rows, A, limit, boostT, baseT, on) {
  if (rows.length < 24) return '<div style="flex:1;display:flex;align-items:center;justify-content:center;color:var(--mute);font-size:13px">Keine Preisdaten für die Vorschau</div>';
  const prices = rows.map((r) => r.p);
  const hi = Math.max(...prices, Number.isFinite(limit) ? limit : 0, 1), lo = Math.min(...prices, 0);
  const range = hi - lo || 1;
  const zero = ((0 - lo) / range) * 100;
  const bars = rows.map((s) => {
    const bottom = s.p >= 0 ? zero : ((s.p - lo) / range) * 100;
    const h = (Math.abs(s.p) / range) * 100;
    const col = s.code === 2 ? GREEN : s.code === 1 ? 'rgba(61,214,140,.55)' : '#3A4757';
    const op = s.past ? 0.4 : 1;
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
  const nowLine = nowT ? `<div style="position:absolute;top:-4px;bottom:0;left:${x(nowT)}%;border-left:2px solid var(--accent);pointer-events:none"><span style="position:absolute;top:-14px;left:5px;font-size:10px;font-weight:600;color:var(--accent);white-space:nowrap">jetzt ${hhmm(nowT)}</span></div>` : '';
  const limitLine = Number.isFinite(limit) && limit <= hi && limit >= lo
    ? `<div style="position:absolute;left:0;right:0;top:${(((hi - limit) / range) * 100).toFixed(2)}%;border-top:1px dashed ${GREEN};pointer-events:none"><span style="position:absolute;right:4px;top:-13px;font-size:10px;color:${GREEN};white-space:nowrap">Preisgrenze ${fmt(limit, 1)} ct</span></div>` : '';
  return `<div style="position:relative;flex:1 1 0;min-height:0;margin:18px 0 0 34px">
<span style="position:absolute;right:100%;margin-right:6px;top:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(hi, 0)} ct</span>
<span style="position:absolute;right:100%;margin-right:6px;bottom:-2px;font-size:10px;color:var(--mute);white-space:nowrap">${fmt(lo, 0)}</span>
<div style="position:absolute;inset:0;display:flex;gap:1px">${bars}</div>${dayLine}${limitLine}${nowLine}</div>
<div style="position:relative;height:12px;margin:2px 0 0 34px">${ticks.join('')}</div>
<div style="position:relative;display:flex;align-items:center;margin:4px 0 0 34px;height:16px"><span style="position:absolute;right:100%;margin-right:6px;font-size:10px;color:var(--mute);white-space:nowrap">Soll</span><div style="flex:1;height:100%;display:flex;gap:1px;border-radius:4px;overflow:hidden">${strip}</div></div>
<div style="display:flex;justify-content:space-between;margin:2px 0 0 34px;font-size:10px;color:var(--mute)"><span>Balken: Strompreis je Viertelstunde</span><span>Unten: Solltemperatur ${fmt(boostT, 0)} °C beim Heizen (blau), sonst ${fmt(baseT, 0)} °C</span></div>`;
}

export function autoCard(S, U) {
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
        ? `<span class="pill" style="background:var(--tile);color:var(--soft)">Normal · Soll ${fmt(A.target, 0)} °C</span>`
        : '<span class="pill" style="background:var(--tile);color:var(--mute)">Automatik aus</span>';
  const sw = `<button type="button" data-act="ww:toggle" ${dis} role="switch" aria-checked="${on}" aria-label="Warmwasser-Automatik" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track, rgba(255,255,255,.14))'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
  const sb = `${btn};width:34px;height:34px;font-size:19px;background:var(--inner);color:var(--text)`;
  const fields = FIELDS.map(([key, title, hint, , , , show]) => `<div style="display:flex;flex-direction:column;gap:3px;min-width:0;padding:7px 10px;border-radius:12px;background:var(--tile)">
<span style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${title}</span>
<div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><button type="button" data-act="ww:step" data-key="${key}" data-dir="-1" ${dis} aria-label="${title} weniger" style="${sb}">−</button><span class="num" style="font-size:16px;text-align:center">${show(Number(val(key)))}</span><button type="button" data-act="ww:step" data-key="${key}" data-dir="1" ${dis} aria-label="${title} mehr" style="${sb}">+</button></div>
<span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${hint}</span></div>`).join('');

  const rows = wwRows(S);
  const now = Date.now();
  const dayEnd = new Date(now); dayEnd.setHours(24, 0, 0, 0);
  const dayEnd2 = dayEnd.getTime() + 86400000;
  const wToday = windows(rows, now, dayEnd.getTime());
  const wTom = windows(rows, dayEnd.getTime(), dayEnd2);
  const tomKnown = rows.some((r) => r.t >= dayEnd.getTime());
  const heatH = (from, to) => rows.filter((r) => r.code > 0 && r.end > from && r.t < to).reduce((a, r) => a + r.dur, 0);
  const plan = `Heute noch: ${wToday.length ? wToday.join(', ') + ' Uhr' : 'kein Heizen geplant'}${wToday.length ? ` (${fmt(heatH(now, dayEnd.getTime()), 1)} h)` : ''} · Morgen: ${tomKnown ? (wTom.length ? wTom.join(', ') + ' Uhr' : 'kein Heizen geplant') : 'Preise kommen am Nachmittag'}`;
  const reason = on && A.reason ? esc(A.reason) + (A.hold_left ? ` · Umschalten frühestens in ${A.hold_left} min` : '') : `Automatik aus: die Solltemperatur bleibt, wie sie ist. Beim Einschalten gilt „Normal“ (${fmt(val('base_temp'), 0)} °C).`;
  const err = A.error ? `<span style="font-size:12px;color:#EF5350">Nicht gesetzt: ${esc(A.error)}</span>` : '';
  const ctlErr = U.wwErr && Date.now() - U.wwErr.at < 15000 ? `<span style="font-size:12px;color:#EF5350">Nicht gespeichert: ${esc(U.wwErr.text)}</span>` : '';
  const legend = `<span style="display:flex;gap:14px;font-size:11px;color:var(--soft);flex-wrap:wrap"><span style="display:flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:3px;background:${GREEN}"></span>günstigste Stunden</span><span style="display:flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:3px;background:rgba(61,214,140,.55)"></span>unter Preisgrenze</span><span style="display:flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:3px;background:#3A4757"></span>kein Heizen</span></span>`;
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:12px">${sw}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:15px">Warmwasser nach Strompreis</b><span class="k">Hebt die Solltemperatur in günstigen Zeiten an und senkt sie danach wieder auf Normal.</span></div>${legend}<span style="margin-left:auto">${pill}</span></div>
${chart(rows, A, Number(val('limit_ct')), Number(val('boost_temp')), Number(val('base_temp')), on)}
<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--soft)"><span style="color:var(--text);font-weight:600">${plan}</span>${err}${ctlErr}<span style="margin-left:auto">${reason}</span></div>
<div style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px">${fields}</div>
</section>`;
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
