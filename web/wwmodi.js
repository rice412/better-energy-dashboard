import { layoutFor, gridHtml } from './layout.js';
import { innerGrid } from './inner.js';
import { esc, fmt } from './util.js';
import { MODI, row } from './steuerung.js';
import { zMin, zNum } from './ziel.js';
import { helpBtn } from './hilfe.js';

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

export function modiHtml(S, U, profile = 'tablet') {
  const H = S.hp || {};
  const list = H.controls || [];
  const byId = Object.fromEntries(list.map((c) => [c.id, c]));
  const enabled = S.control?.enabled !== false;
  const locked = !enabled || !U.wsOpen;
  const comfort = byId['select.boiler_wwcomfort1'];
  const cards = {};
  MODI.forEach(([title, rows], gi) => {
    const parts = { kopf: `<span class="lbl" style="margin-bottom:4px">${title}</span>` };
    rows.forEach(([id, label, hint], i) => { if (byId[id]) parts[`z${i}`] = row(byId[id], U, locked, { label, hint }, H); });
    if (Object.keys(parts).length < 2) return;
    cards[`m${gi}`] = (ctx) => {
      const own = innerGrid(`wp-modi.m${gi}`, parts, ctx);
      return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow:${profile === 'phone' ? 'visible' : 'hidden'}">${own || Object.values(parts).join('')}</section>`;
    };
  });
  const mode = comfort
    ? (comfort.options || []).map((o) => {
      const on = o === comfort.state;
      return `<button type="button" data-act="ctl:pick" data-id="${comfort.id}" data-val="${esc(o)}" ${locked || U.ctlBusy === comfort.id ? 'disabled' : ''} aria-pressed="${on}" class="nav3d" style="justify-content:center;border-radius:10px;height:34px;padding:0 14px;font-size:12px">${esc(o)}</button>`;
    }).join('')
    : '';
  const tile = (title, value, sub, z = null) => `<div style="display:flex;flex-direction:column;gap:3px;padding:9px 12px;border-radius:12px;background:var(--tile);min-width:0"><span class="k">${title}</span><b ${zNum(z)} style="font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${value}</b><span class="k" style="line-height:1.3">${sub}</span></div>`;
  const target = H.ww_target == null ? '–' : H.ww_target ? `${fmt(H.ww_target, 0)} °C` : 'kein Ladevorgang';
  const banner = !enabled ? '<div style="padding:10px 14px;border-radius:12px;background:rgba(245,183,59,.12);color:#F5B73B;font-size:13px">Die Steuerung ist ausgeschaltet. Die Werte werden nur angezeigt.</div>' : '';
  const note = '<span class="k" style="padding:0 4px">Ob gerade Komfort, ECO oder ECO+ läuft, meldet die Wärmepumpe nicht als eigenen Wert. „Aktuelles Ziel“ zeigt, bis wohin der laufende Ladevorgang heizt.</span>';
  const sp = {
    komfort: `<div style="display:flex;flex-direction:column;gap:6px;padding:9px 12px;border-radius:12px;background:var(--tile)"><span class="k">Komfort-Modus (Einstellung der Wärmepumpe)${comfort ? helpBtn(comfort.id, 'Komfort-Modus') : ''}</span><div style="display:flex;gap:6px;flex-wrap:wrap">${mode || '<span class="k">nicht freigegeben</span>'}</div><span class="k">${comfort && comfort.upd ? `Wert von HA seit ${stamp(comfort.upd)}` : ''}</span></div>`,
    ziel: tile('Aktuelles Ziel', target, esc(targetHint(H, byId))),
    speicher: tile('Speicher', H.ww_temp == null ? '–' : `${fmt(H.ww_temp, 1)} °C`, H.ww_charging ? 'lädt gerade' : 'lädt nicht', zMin(H.ww_temp, H.ww_target || H.ww_setpoint)),
    regler: tile('Betriebsart Regler', esc(H.ww_program || '–'), 'Warmwasser-Programm am Regler'),
    banner: banner || '',
    hinweis: note,
  };
  cards.modus = (ctx) => {
    const own = innerGrid('wp-modi.modus', sp, ctx, 4);
    return `<section class="card" style="flex:1 1 0;display:grid;grid-template-columns:${profile === 'phone' ? '1fr 1fr' : '1.25fr 1fr 1fr 1fr'};gap:10px;align-items:stretch;align-content:start">${own || `${sp.komfort}${sp.ziel}${sp.speicher}${sp.regler}${banner ? `<div style="grid-column:1/-1">${banner}</div>` : ''}<div style="grid-column:1/-1">${note}</div>`}</section>`;
  };
  return gridHtml(profile, layoutFor(profile, 'wp-modi'), (id, ctx) => (typeof cards[id] === 'function' ? cards[id](ctx) : cards[id]) || '', { inner: true, rows: 12 });
}
