import { esc, fmt } from './util.js';
import { clock } from './charts.js';

// Warmwasser nach Strompreis: Karte im Reiter "Warmwasser" mit Schalter und vier Einstellwerten.

const FIELDS = [
  // key, Titel, Hinweis, Schritt, min, max, Anzeige
  ['limit_ct', 'Preisgrenze', 'günstig bis', 0.5, -5, 80, (v) => `${fmt(v, 1)} ct`],
  ['pv_surplus_w', 'PV-Überschuss', 'auch bei Einspeisung ab', 250, 0, 10000, (v) => (v > 0 ? `${fmt(v / 1000, 2)} kW` : 'aus')],
  ['base_temp', 'Normal', 'Solltemperatur sonst', 1, 35, 60, (v) => `${fmt(v, 0)} °C`],
  ['boost_temp', 'Boost', 'Solltemperatur bei günstigem Strom', 1, 40, 65, (v) => `${fmt(v, 0)} °C`],
];

const btn = 'border:0;border-radius:10px;font-weight:600;white-space:nowrap';

/** Zeitfenster, in denen der Preis höchstens die Grenze erreicht, als Text. */
export function cheapWindows(arr, limit) {
  const n = arr?.length || 0;
  if (n < 24) return null;
  const out = [];
  let start = null;
  for (let i = 0; i <= n; i++) {
    const ok = i < n && arr[i] <= limit;
    if (ok && start == null) start = i;
    if (!ok && start != null) { out.push(`${clock(start, n)}–${i === n ? '24:00' : clock(i, n)}`); start = null; }
  }
  return out;
}

const windowsText = (S, limit) => {
  const part = (label, arr) => {
    const w = cheapWindows(arr, limit);
    return w == null ? null : `${label}: ${w.length ? w.join(', ') + ' Uhr' : 'kein Preis unter der Grenze'}`;
  };
  return [part('Heute günstig', S.price?.today), part('Morgen', S.price?.tomorrow)].filter(Boolean).join(' · ') || 'Keine Preisdaten';
};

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
    ? `<span class="pill" style="background:rgba(61,214,140,.14);color:#3DD68C">Boost aktiv · ${fmt(A.target, 0)} °C</span>`
    : mode === 'normal'
      ? `<span class="pill" style="background:var(--tile);color:var(--soft)">Normal · ${fmt(A.target, 0)} °C</span>`
      : '<span class="pill" style="background:var(--tile);color:var(--mute)">Automatik aus</span>';
  const sw = `<button type="button" data-act="ww:toggle" ${dis} role="switch" aria-checked="${on}" aria-label="Warmwasser-Automatik" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track, rgba(255,255,255,.14))'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
  const sb = `${btn};width:34px;height:34px;font-size:19px;background:var(--tile);color:var(--text)`;
  const fields = FIELDS.map(([key, title, hint, , , , show]) => `<div style="display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px 10px;border-radius:12px;background:var(--tile)">
<span style="font-size:12px;font-weight:600">${title}</span>
<div style="display:flex;align-items:center;justify-content:space-between;gap:6px"><button type="button" data-act="ww:step" data-key="${key}" data-dir="-1" ${dis} aria-label="${title} weniger" style="${sb};background:var(--inner)">−</button><span class="num" style="font-size:16px;text-align:center">${show(val(key))}</span><button type="button" data-act="ww:step" data-key="${key}" data-dir="1" ${dis} aria-label="${title} mehr" style="${sb};background:var(--inner)">+</button></div>
<span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${hint}</span></div>`).join('');
  const reason = on && A.reason ? esc(A.reason) + (A.hold_left ? ` · Umschalten frühestens in ${A.hold_left} min` : '') : `Aus: die Solltemperatur bleibt, wie sie ist. Beim Einschalten gilt „Normal“ (${fmt(val('base_temp'), 0)} °C) als Solltemperatur.`;
  const err = A.error ? `<span style="font-size:12px;color:#EF5350">Nicht gesetzt: ${esc(A.error)}</span>` : '';
  const ctlErr = U.wwErr && Date.now() - U.wwErr.at < 15000 ? `<span style="font-size:12px;color:#EF5350">Nicht gespeichert: ${esc(U.wwErr.text)}</span>` : '';
  return `<section class="card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:12px">${sw}<div style="display:flex;flex-direction:column;min-width:0"><b style="font-size:15px">Warmwasser nach Strompreis</b><span class="k">Hebt die Solltemperatur bei günstigem Strom an und senkt sie danach wieder auf Normal.</span></div><span style="margin-left:auto">${pill}</span></div>
<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px">${fields}</div>
<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--soft)"><span>${reason}</span>${err}${ctlErr}<span style="margin-left:auto">${windowsText(S, Number(val('limit_ct')))}</span></div>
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
