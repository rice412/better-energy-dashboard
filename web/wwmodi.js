import { esc, fmt } from './util.js';
import { MODI, row, btn } from './steuerung.js';

// Reiter "WW-Modi": Temperaturen für Komfort, ECO und ECO+, dazu Sonstiges und Hysterese.

const pad = (n) => String(n).padStart(2, '0');
const stamp = (s) => {
  if (!s) return '';
  const d = new Date(s * 1000);
  const old = Date.now() - s * 1000 > 20 * 3600 * 1000;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}${old ? ` (${pad(d.getDate())}.${pad(d.getMonth() + 1)}.)` : ''}`;
};

/** Welche Ausschalttemperatur entspricht dem aktuellen Ziel? Nur als Hinweis, nicht als Aussage über den Modus. */
function targetHint(H, byId) {
  const t = H.ww_target;
  if (t == null) return '';
  if (!t) return 'Kein Ladevorgang aktiv, daher kein Ziel.';
  const hits = [['Komfort', 'number.boiler_wwcomfoff'], ['ECO', 'number.boiler_wwecooff'], ['ECO+', 'number.boiler_wwecoplusoff']]
    .filter(([, id]) => Number(byId[id]?.state) === t).map(([n]) => n);
  return hits.length ? `Entspricht der Ausschalttemperatur von ${hits.join(' / ')}.` : 'Entspricht keiner der drei Ausschalttemperaturen.';
}

export function modiHtml(S, U) {
  const H = S.hp || {};
  const list = H.controls || [];
  const byId = Object.fromEntries(list.map((c) => [c.id, c]));
  const enabled = S.control?.enabled !== false;
  const locked = !enabled || !U.wsOpen;
  const comfort = byId['select.boiler_wwcomfort1'];
  const cards = MODI.map(([title, rows], gi) => {
    const items = rows.filter(([id]) => byId[id]).map(([id, label, hint]) => row(byId[id], U, locked, { label, hint })).join('');
    if (!items) return '';
    const place = ['grid-column:1;grid-row:1', 'grid-column:1;grid-row:2', 'grid-column:2;grid-row:1', 'grid-column:3;grid-row:1/3', 'grid-column:2;grid-row:2'][gi];
    return `<section class="card" style="${place};display:flex;flex-direction:column;gap:2px;min-height:0;overflow:hidden"><span class="lbl" style="margin-bottom:4px">${title}</span>${items}</section>`;
  }).join('');
  const mode = comfort
    ? (comfort.options || []).map((o) => {
      const on = o === comfort.state;
      return `<button type="button" data-act="ctl:pick" data-id="${comfort.id}" data-val="${esc(o)}" ${locked || U.ctlBusy === comfort.id ? 'disabled' : ''} aria-pressed="${on}" style="${btn};height:32px;padding:0 12px;font-size:12px;background:${on ? 'var(--accent)' : 'var(--tile)'};color:${on ? '#08121c' : 'var(--soft)'}">${esc(o)}</button>`;
    }).join('')
    : '';
  const tile = (title, value, sub) => `<div style="display:flex;flex-direction:column;gap:3px;padding:9px 12px;border-radius:12px;background:var(--tile);min-width:0"><span class="k">${title}</span><b class="num" style="font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${value}</b><span class="k" style="line-height:1.3">${sub}</span></div>`;
  const target = H.ww_target == null ? '–' : H.ww_target ? `${fmt(H.ww_target, 0)} °C` : 'kein Ladevorgang';
  const status = `<section class="card" style="flex:0 0 auto;display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;gap:10px;align-items:stretch">
<div style="display:flex;flex-direction:column;gap:6px;padding:9px 12px;border-radius:12px;background:var(--tile)"><span class="k">Komfort-Modus (Einstellung der Wärmepumpe)</span><div style="display:flex;gap:6px;flex-wrap:wrap">${mode || '<span class="k">nicht freigegeben</span>'}</div><span class="k">${comfort && comfort.upd ? `Wert von HA seit ${stamp(comfort.upd)}` : ''}</span></div>
${tile('Aktuelles Ziel', target, esc(targetHint(H, byId)))}
${tile('Speicher', H.ww_temp == null ? '–' : `${fmt(H.ww_temp, 1)} °C`, H.ww_charging ? 'lädt gerade' : 'lädt nicht')}
${tile('Betriebsart Regler', esc(H.ww_program || '–'), 'Warmwasser-Programm am Regler')}
</section>`;
  const banner = !enabled ? '<div style="padding:10px 14px;border-radius:12px;background:rgba(245,183,59,.12);color:#F5B73B;font-size:13px">Die Steuerung ist ausgeschaltet. Die Werte werden nur angezeigt.</div>' : '';
  const note = '<span class="k" style="padding:0 4px">Ob gerade Komfort, ECO oder ECO+ läuft, meldet die Wärmepumpe nicht als eigenen Wert. „Aktuelles Ziel“ zeigt, bis wohin der laufende Ladevorgang heizt.</span>';
  return `<div style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:12px">${banner}${status}
<div style="flex:1 1 0;min-height:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:14px">${cards}</div>${note}</div>`;
}
