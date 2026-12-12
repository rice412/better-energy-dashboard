import { esc, fmt, kw } from './util.js';

const ON = 50; // ab so vielen Watt gilt ein Fluss als aktiv
const TRACK = 'style="stroke:var(--track,rgba(255,255,255,.09))"';

/** Einordnung des aktuellen Preises gegen den Tagesverlauf (unteres/oberes Drittel). */
export function priceLevel(S) {
  const now = S.price?.now;
  const day = S.price?.today || [];
  if (now == null) return { text: 'kein Preis', color: '#8FA0B3', bg: 'rgba(255,255,255,.06)' };
  if (day.length < 8) return { text: '', color: '#5AA9FF', bg: 'rgba(90,169,255,.14)' };
  const sorted = [...day].sort((a, b) => a - b);
  const lo = sorted[Math.floor(sorted.length / 3)];
  const hi = sorted[Math.floor((sorted.length * 2) / 3)];
  if (now <= lo) return { text: 'günstig', color: '#3DD68C', bg: 'rgba(61,214,140,.14)' };
  if (now >= hi) return { text: 'teuer', color: '#F5B73B', bg: 'rgba(245,183,59,.14)' };
  return { text: 'normal', color: '#5AA9FF', bg: 'rgba(90,169,255,.14)' };
}

function seg(x, y, len, vertical, forward, color, on, label) {
  const w = vertical ? 8 : len;
  const h = vertical ? len : 8;
  const d = vertical
    ? (forward ? `M4 0 L4 ${len}` : `M4 ${len} L4 0`)
    : (forward ? `M0 4 L${len} 4` : `M${len} 4 L0 4`);
  const aria = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  const top = `<path d="${d}" ${TRACK} stroke-width="4"/>`;
  // Aktiv: durchgehende Linie in Flussfarbe plus ein Lichtstrahl, der in Flussrichtung läuft.
  // pathLength=100 macht die Strahllänge unabhängig von der Segmentlänge (ca. 34 px).
  const beam = Math.max(14, Math.min(70, Math.round((34 / len) * 100)));
  const flow = on
    ? `<path d="${d}" stroke="${color}" stroke-width="4" opacity=".38"/>`
      + `<g class="beam" style="--p:${beam}">`
      + `<path pathLength="100" d="${d}" stroke="${color}" stroke-width="11" opacity=".22"/>`
      + `<path pathLength="100" d="${d}" stroke="${color}" stroke-width="5"/>`
      + `<path pathLength="100" d="${d}" stroke="#fff" stroke-width="1.8" opacity=".85"/></g>`
    : '';
  return `<svg ${aria} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:visible;fill:none;stroke-linecap:round">${top}${flow}</svg>`;
}

const icon = (name, size) => ICON[name].replace(/width="(\d+)" height="(\d+)"/, (_, w, h) => `width="${Math.round((w * size) / h)}" height="${size}"`);

/** Quer: Symbol links, Text rechts (Quellen oben). */
function nodeWide(x, y, w, h, rgb, label, value, sub, ic) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;padding:0 14px;display:flex;align-items:center;gap:12px;border-radius:18px;background:linear-gradient(135deg,rgba(${rgb},.16),rgba(255,255,255,.03));border:1px solid rgba(${rgb},.42)">${ic}<span style="line-height:1.25;min-width:0"><span style="font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mute2)">${label}</span><br><b class="num" style="font-size:28px">${value}</b> <span style="font-size:13px;color:var(--mute2)">kW</span><br><span style="font-size:12px;color:var(--mute2);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</span></span></div>`;
}

/** Hoch: Symbol oben, Text darunter (Verbraucher unten). */
function nodeTall(x, y, w, h, rgb, label, value, sub, ic) {
  return `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;box-sizing:border-box;padding:8px 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;border-radius:18px;background:linear-gradient(135deg,rgba(${rgb},.16),rgba(255,255,255,.03));border:1px solid rgba(${rgb},.42)">${ic}<span style="font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--mute2);max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${label}</span><span style="line-height:1.1"><b class="num" style="font-size:24px">${value}</b> <span style="font-size:12px;color:var(--mute2)">kW</span></span><span style="font-size:11px;color:var(--mute2);max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</span></div>`;
}

const ICON = {
  pv: '<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style="flex:none"><circle cx="17" cy="15" r="7" fill="#F5B73B"/><path d="M17 3v3M17 24v3M5 15h3M26 15h3M9 7l2 2M25 7l-2 2M9 23l2-2" stroke="#F5B73B" stroke-width="2" stroke-linecap="round"/><path d="M10 51L17 31H52L45 51Z" fill="#17324F" stroke="#5AA9FF" stroke-width="1.5" stroke-linejoin="round"/><path d="M14 41H49M28 31L24 51M40 31L36 51" stroke="#5AA9FF" stroke-width="1"/></svg>',
  grid: '<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style="flex:none" fill="none" stroke="#5AA9FF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M28 5L17 51M28 5L39 51M23 27H33M20 39H36M10 15H46M15 24H41M17 51H39"/><circle cx="10" cy="15" r="2" fill="#5AA9FF"/><circle cx="46" cy="15" r="2" fill="#5AA9FF"/></svg>',
  wp: '<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style="flex:none"><path d="M14 11c-3 2 3 4 0 6M28 8c-3 2 3 4 0 6M42 11c-3 2 3 4 0 6" fill="none" stroke="#FF7A59" stroke-width="2" stroke-linecap="round"/><rect x="6" y="20" width="44" height="32" rx="6" fill="#2B1A16" stroke="#FF7A59" stroke-width="2.2"/><circle cx="28" cy="36" r="11" fill="none" stroke="#FF7A59" stroke-width="1.8"/><path d="M28 36V27M28 36L35.8 40.5M28 36L20.2 40.5" stroke="#FF7A59" stroke-width="3" stroke-linecap="round"/><circle cx="28" cy="36" r="2.5" fill="#FF7A59"/></svg>',
  bat: '<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style="flex:none"><rect x="5" y="15" width="42" height="28" rx="6" fill="#0F2A22" stroke="#3DD68C" stroke-width="2.5"/><rect x="47" y="24" width="5" height="10" rx="2" fill="#3DD68C"/><rect x="10" y="20" width="6" height="18" rx="2.5" fill="#3DD68C"/><path d="M30 22l-6 8h5l-2 7 7-9h-5z" fill="#3DD68C" opacity=".55"/></svg>',
  car: '<svg width="64" height="56" viewBox="0 0 64 50" aria-hidden="true" style="flex:none"><path d="M4 37V33Q4 29 9 28L16 26L24 17Q27 14 32 14H42Q46 14 49 18L55 26L58 28Q61 29 61 33V37Q61 39 59 39H6Q4 39 4 37Z" fill="#0F3532" stroke="#2DD4BF" stroke-width="2" stroke-linejoin="round"/><path d="M22 26L27 19Q29 17 32 17H41Q43 17 45 20L49 26Z" fill="#2DD4BF" fill-opacity=".28"/><path d="M58 31h3M4 31h3" stroke="#2DD4BF" stroke-width="2.5" stroke-linecap="round"/><circle cx="17" cy="39" r="6" fill="var(--bg)" stroke="#2DD4BF" stroke-width="2.5"/><circle cx="48" cy="39" r="6" fill="var(--bg)" stroke="#2DD4BF" stroke-width="2.5"/></svg>',
  rest: '<svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true" style="flex:none" fill="none" stroke="#A78BFA" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M28 7a13 13 0 0 0-7 24v6h14v-6A13 13 0 0 0 28 7z"/><path d="M22 43h12M24 49h8M24 20l4 6 4-6"/></svg>',
  house: '<svg width="40" height="40" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 23L24 7L43 23M10 20V41H38V20M20 41V30H28V41"/></svg>',
};

/** Innerer Teil des Energieflusses auf einer Fläche von 580 x 580 (Quellen oben, Haus in der Mitte, Verbraucher unten). */
export function flowHtml(S) {
  const P = S.power || {};
  const n = (v) => v || 0;
  const pv = n(P.pv), imp = n(P.grid_import), exp = n(P.grid_export);
  const chg = n(P.battery_charge), dis = n(P.battery_discharge);
  const house = n(P.house), hp = n(P.heatpump), wb = n(P.wallbox), rest = n(P.rest);

  const gridIn = imp >= exp;
  const gridW = gridIn ? imp : exp;
  const pvOn = pv > ON;
  const gridOn = gridW > ON;
  const batOn = chg > ON || dis > ON;
  const charging = chg >= dis;

  const trunkUpOn = hp > ON || batOn;
  const trunkUpOut = hp + chg >= dis; // Richtung: vom Haus weg
  const trunkDownOn = wb > ON || rest > ON;

  // Ring: Anteile an der Versorgung
  const supply = pv + imp + dis;
  let ring = 'conic-gradient(rgba(255,255,255,.12) 0 100%)';
  if (supply > 0) {
    const a = (pv / supply) * 100;
    const b = a + (dis / supply) * 100;
    ring = `conic-gradient(#F5B73B 0 ${a.toFixed(1)}%,#3DD68C ${a.toFixed(1)}% ${b.toFixed(1)}%,#5AA9FF ${b.toFixed(1)}% 100%)`;
  }
  const autarky = house > 0 ? Math.max(0, Math.min(100, Math.round((1 - imp / house) * 100))) : null;

  const lvl = priceLevel(S);
  const price = S.price?.now;
  const carName = S.car?.soc > 0 ? `Tavascan · ${fmt(S.car.soc, 0)} %` : 'Tavascan';
  const wbSub = wb > ON ? 'lädt' : S.wallbox?.plugged ? 'eingesteckt, wartet' : S.wallbox?.plugged === false ? 'nicht eingesteckt' : 'keine Daten';
  const batSub = `${P.battery == null && S.battery?.soc == null ? '–' : fmt(S.battery?.soc, 0)} % · ${chg > ON ? 'lädt' : dis > ON ? 'entlädt' : 'bereit'}`;

  const parts = [];
  const CX = 290, CY = 252; // Mitte des Hauses
  const RING = 172;
  const consumers = [
    { cx: 68, rgb: '255,122,89', color: '#FF7A59', label: 'Wärmepumpe', w: hp, sub: esc(S.heatpump?.activity || 'bereit'), ic: 'wp', fwd: true, on: hp > ON, aria: `Haus versorgt die Wärmepumpe mit ${kw(hp)} kW` },
    { cx: 216, rgb: '61,214,140', color: '#3DD68C', label: 'Batterie', w: batOn ? (charging ? chg : dis) : 0, sub: batSub, ic: 'bat', fwd: charging, on: batOn, aria: charging ? `Haus lädt die Batterie mit ${kw(chg)} kW` : `Batterie liefert ${kw(dis)} kW` },
    { cx: 364, rgb: '45,212,191', color: '#2DD4BF', label: carName, w: wb, sub: wbSub, ic: 'car', fwd: true, on: wb > ON, aria: wb > ON ? `Wallbox lädt mit ${kw(wb)} kW` : 'Wallbox lädt gerade nicht' },
    { cx: 512, rgb: '167,139,250', color: '#A78BFA', label: 'Restliches Haus', w: rest, sub: 'Grundlast', ic: 'rest', fwd: true, on: rest > ON, aria: `Restliches Haus braucht ${kw(rest)} kW` },
  ];

  // Quellen: Leitungen von oben zum Haus (PV links, Netz rechts)
  parts.push(seg(136, 94, CY - 94, true, true, '#F5B73B', pvOn, `Photovoltaik liefert ${kw(pv)} kW ins Haus`));
  parts.push(seg(140, CY - 4, CX - RING / 2 - 140, false, true, '#F5B73B', pvOn));
  parts.push(seg(436, 94, CY - 94, true, gridIn, '#5AA9FF', gridOn, gridIn ? `Netz liefert ${kw(imp)} kW ins Haus` : `Haus speist ${kw(exp)} kW ins Netz ein`));
  parts.push(seg(CX + RING / 2, CY - 4, 440 - (CX + RING / 2), false, !gridIn, '#5AA9FF', gridOn));
  // Verbraucher: Stamm nach unten, Sammelschiene, Abzweige
  const anyOut = consumers.some((c) => c.on);
  const trunkOut = hp + chg + wb + rest >= dis;
  parts.push(seg(CX - 4, CY + RING / 2, 424 - (CY + RING / 2), true, trunkOut, '#8DB8F0', anyOut));
  parts.push(seg(consumers[0].cx, 420, consumers[3].cx - consumers[0].cx, false, true, '#8DB8F0', false));
  consumers.forEach((c) => parts.push(seg(c.cx - 4, 424, 36, true, c.fwd, c.color, c.on, c.aria)));

  parts.push(`<div style="position:absolute;left:${CX - 118}px;top:${CY - 118}px;width:236px;height:236px;border-radius:50%;background:radial-gradient(circle,rgba(90,169,255,.20),rgba(90,169,255,0) 68%)"></div>`);
  parts.push(`<div style="position:absolute;left:${CX - RING / 2}px;top:${CY - RING / 2}px;width:${RING}px;height:${RING}px;border-radius:50%;background:${ring};-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 10px),#000 calc(100% - 9px));mask:radial-gradient(farthest-side,transparent calc(100% - 10px),#000 calc(100% - 9px))"></div>`);
  parts.push(`<div style="position:absolute;left:${CX - 72}px;top:${CY - 72}px;width:144px;height:144px;border-radius:50%;background:var(--inner);border:1px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;text-align:center">${ICON.house}<span style="line-height:1.15"><b class="num" style="font-size:30px">${kw(house)}</b> <span style="font-size:13px;color:var(--mute2)">kW</span><br><span style="font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mute2)">Haus</span></span></div>`);

  parts.push(nodeWide(0, 0, 280, 92, '245,183,59', 'Photovoltaik', kw(pv), `${fmt(S.system?.pv_kwp, 1)} kWp`, icon('pv', 50)));
  parts.push(nodeWide(300, 0, 280, 92, '90,169,255', 'Netz', kw(gridW), `${gridIn ? 'Bezug' : 'Einspeisung'}${price != null ? ' · ' + fmt(price, 1) + ' ct/kWh' : ''}`, icon('grid', 50)));
  consumers.forEach((c) => parts.push(nodeTall(c.cx - 68, 460, 136, 120, c.rgb, c.label, kw(c.w), c.sub, icon(c.ic, 38))));

  if (price != null) {
    parts.push(`<div style="position:absolute;left:${CX - 95}px;top:112px;width:190px;height:30px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:${lvl.bg};color:${lvl.color};font-size:13px;font-weight:600;white-space:nowrap">${fmt(price, 1)} ct/kWh${lvl.text ? ' · ' + lvl.text : ''}</div>`);
  }
  if (autarky != null) {
    parts.push(`<div style="position:absolute;left:${CX + 18}px;top:352px;width:206px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:var(--tile);color:var(--soft);font-size:12px;white-space:nowrap">Autarkie ${autarky} % · Netz ${100 - autarky} %</div>`);
  }
  return parts.join('');
}

/** Energiefluss als Liste (für schmale Karten, z. B. Smartphone): Zeile je Quelle und Verbraucher mit Pfeil und Leistung. */
export function flowListHtml(S) {
  const P = S.power || {};
  const n = (v) => v || 0;
  const pv = n(P.pv), imp = n(P.grid_import), exp = n(P.grid_export);
  const chg = n(P.battery_charge), dis = n(P.battery_discharge);
  const gridIn = imp >= exp, gridW = gridIn ? imp : exp;
  const wb = n(P.wallbox);
  const row = (rgb, color, label, w, sub, arrow, on) => `<div style="display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 10px;border-radius:12px;background:linear-gradient(90deg,rgba(${rgb},${on ? '.16' : '.06'}),transparent 80%)">
<span style="width:6px;align-self:stretch;border-radius:3px;background:${on ? color : 'var(--track)'}"></span>
<div style="display:flex;flex-direction:column;min-width:0;flex:1"><b style="font-size:14px">${esc(label)}</b><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</span></div>
<span style="font-size:15px;color:${on ? color : 'var(--mute)'}">${on ? arrow : '·'}</span><b class="num" style="font-size:17px;min-width:72px;text-align:right">${kw(w)} <small style="font-size:11px;color:var(--mute);font-weight:500">kW</small></b></div>`;
  const price = S.price?.now;
  const house = n(P.house), supply = pv + imp + dis;
  const autarky = house > 0 ? Math.max(0, Math.min(100, Math.round((1 - imp / house) * 100))) : null;
  const rows = [
    row('245,183,59', '#F5B73B', 'Photovoltaik', pv, `${fmt(S.system?.pv_kwp, 1)} kWp`, '→ Haus', pv > ON),
    row('90,169,255', '#5AA9FF', 'Netz', gridW, `${gridIn ? 'Bezug' : 'Einspeisung'}${price != null ? ' · ' + fmt(price, 1) + ' ct/kWh' : ''}`, gridIn ? '→ Haus' : 'Haus →', gridW > ON),
    row('167,139,250', '#A78BFA', 'Haus gesamt', house, autarky != null ? `Autarkie ${autarky} %` : 'Verbrauch', '', house > ON),
    row('255,122,89', '#FF7A59', 'Wärmepumpe', n(P.heatpump), S.heatpump?.activity || 'bereit', 'Haus →', n(P.heatpump) > ON),
    row('61,214,140', '#3DD68C', 'Batterie', chg >= dis ? chg : dis, `${fmt(S.battery?.soc, 0)} % · ${chg > ON ? 'lädt' : dis > ON ? 'entlädt' : 'bereit'}`, chg >= dis ? 'Haus →' : '→ Haus', chg > ON || dis > ON),
    row('45,212,191', '#2DD4BF', 'Wallbox', wb, wb > ON ? 'lädt' : S.wallbox?.plugged ? 'eingesteckt, wartet' : 'nicht eingesteckt', 'Haus →', wb > ON),
    row('167,139,250', '#A78BFA', 'Restliches Haus', n(P.rest), 'Grundlast', 'Haus →', n(P.rest) > ON),
  ];
  void supply;
  return `<div style="display:flex;flex-direction:column;gap:4px;flex:1 1 0;min-height:0;justify-content:space-between">${rows.join('')}</div>`;
}

// --- Frei anordenbarer Energiefluss ------------------------------------------------------------
// Jedes Element sitzt auf einem Raster aus 12 x 12 Zellen innerhalb der Karte. Die Leitungen zum Haus
// werden aus den Positionen berechnet. Eigene Anordnung steht in settings.yaml (display.flow).

export const FLOW_COLS = 12;
export const FLOW_ROWS = 12;
export const FLOW_NODES = { pv: 'Photovoltaik', netz: 'Netz', haus: 'Haus', wp: 'Wärmepumpe', bat: 'Batterie', auto: 'Auto', rest: 'Restliches Haus' };
const N = (id, x, y, w, h) => ({ id, x, y, w, h });
export const FLOW_DEFAULT = {
  // breite, flache Karte: Quellen links, Haus in der Mitte, Verbraucher rechts
  wide: [N('pv', 1, 3, 3, 3), N('netz', 1, 7, 3, 3), N('haus', 5, 3, 4, 7), N('wp', 10, 1, 3, 3), N('bat', 10, 4, 3, 3), N('auto', 10, 7, 3, 3), N('rest', 10, 10, 3, 3)],
  // hohe oder quadratische Karte: Quellen oben, Haus in der Mitte, Verbraucher unten
  tall: [N('pv', 1, 1, 6, 3), N('netz', 7, 1, 6, 3), N('haus', 4, 5, 6, 4), N('wp', 1, 10, 3, 3), N('bat', 4, 10, 3, 3), N('auto', 7, 10, 3, 3), N('rest', 10, 10, 3, 3)],
};

let customFlow = null;
export function setCustomFlow(v) { customFlow = Array.isArray(v) && v.length ? v : null; }
export const hasCustomFlow = () => !!customFlow;
/** Eigene Anordnung, sonst Standard passend zur Form der Karte (w, h in px). */
export function flowNodes(w, h) {
  if (customFlow) return customFlow;
  return w / Math.max(1, h) >= 1.45 ? FLOW_DEFAULT.wide : FLOW_DEFAULT.tall;
}
export function flowShape(w, h) { return w / Math.max(1, h) >= 1.45 ? 'wide' : 'tall'; }

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const GAPPX = 8;

function flowInfo(S) {
  const P = S.power || {};
  const n = (v) => v || 0;
  const pv = n(P.pv), imp = n(P.grid_import), exp = n(P.grid_export);
  const chg = n(P.battery_charge), dis = n(P.battery_discharge);
  const house = n(P.house), hp = n(P.heatpump), wb = n(P.wallbox), rest = n(P.rest);
  const gridIn = imp >= exp, gridW = gridIn ? imp : exp;
  const batOn = chg > ON || dis > ON, charging = chg >= dis;
  const price = S.price?.now;
  const carName = S.car?.soc > 0 ? `Tavascan · ${fmt(S.car.soc, 0)} %` : 'Tavascan';
  const wbSub = wb > ON ? 'lädt' : S.wallbox?.plugged ? 'eingesteckt, wartet' : S.wallbox?.plugged === false ? 'nicht eingesteckt' : 'keine Daten';
  const batSub = `${P.battery == null && S.battery?.soc == null ? '–' : fmt(S.battery?.soc, 0)} % · ${chg > ON ? 'lädt' : dis > ON ? 'entlädt' : 'bereit'}`;
  const supply = pv + imp + dis;
  let ring = 'conic-gradient(rgba(255,255,255,.12) 0 100%)';
  if (supply > 0) {
    const a = (pv / supply) * 100;
    const b = a + (dis / supply) * 100;
    ring = `conic-gradient(#F5B73B 0 ${a.toFixed(1)}%,#3DD68C ${a.toFixed(1)}% ${b.toFixed(1)}%,#5AA9FF ${b.toFixed(1)}% 100%)`;
  }
  return {
    house, ring,
    autarky: house > 0 ? Math.max(0, Math.min(100, Math.round((1 - imp / house) * 100))) : null,
    nodes: {
      pv: { rgb: '245,183,59', color: '#F5B73B', label: 'Photovoltaik', w: pv, sub: `${fmt(S.system?.pv_kwp, 1)} kWp`, ic: 'pv', toHouse: true, on: pv > ON, aria: `Photovoltaik liefert ${kw(pv)} kW ins Haus` },
      netz: { rgb: '90,169,255', color: '#5AA9FF', label: 'Netz', w: gridW, sub: `${gridIn ? 'Bezug' : 'Einspeisung'}${price != null ? ' · ' + fmt(price, 1) + ' ct/kWh' : ''}`, ic: 'grid', toHouse: gridIn, on: gridW > ON, aria: gridIn ? `Netz liefert ${kw(imp)} kW ins Haus` : `Haus speist ${kw(exp)} kW ins Netz ein` },
      wp: { rgb: '255,122,89', color: '#FF7A59', label: 'Wärmepumpe', w: hp, sub: esc(S.heatpump?.activity || 'bereit'), ic: 'wp', toHouse: false, on: hp > ON, aria: `Haus versorgt die Wärmepumpe mit ${kw(hp)} kW` },
      bat: { rgb: '61,214,140', color: '#3DD68C', label: 'Batterie', w: batOn ? (charging ? chg : dis) : 0, sub: batSub, ic: 'bat', toHouse: !charging, on: batOn, aria: charging ? `Haus lädt die Batterie mit ${kw(chg)} kW` : `Batterie liefert ${kw(dis)} kW ins Haus` },
      auto: { rgb: '45,212,191', color: '#2DD4BF', label: carName, w: wb, sub: wbSub, ic: 'car', toHouse: false, on: wb > ON, aria: wb > ON ? `Wallbox lädt mit ${kw(wb)} kW` : 'Wallbox lädt gerade nicht' },
      rest: { rgb: '167,139,250', color: '#A78BFA', label: 'Restliches Haus', w: rest, sub: 'Grundlast', ic: 'rest', toHouse: false, on: rest > ON, aria: `Restliches Haus braucht ${kw(rest)} kW` },
    },
  };
}

function rectOf(n, cw, ch) {
  return { x: (n.x - 1) * cw + GAPPX / 2, y: (n.y - 1) * ch + GAPPX / 2, w: n.w * cw - GAPPX, h: n.h * ch - GAPPX };
}

/** Leitung vom Haus zu einem Element als Punktliste (rechtwinklig, bei gleicher Seite gemeinsame Sammelschiene). */
function route(H, R, r) {
  const hx = H.x + H.w / 2, hy = H.y + H.h / 2, rad = Math.min(H.w, H.h) / 2;
  const above = r.y + r.h <= H.y + 2, below = r.y >= H.y + H.h - 2;
  if (above || below) {
    const s = [hx, hy + (above ? -rad : rad)];
    const e = [r.x + r.w / 2, above ? r.y + r.h : r.y];
    const my = (s[1] + e[1]) / 2;
    return [s, [hx, my], [e[0], my], e];
  }
  const right = r.x + r.w / 2 > hx;
  const s = [hx + (right ? rad : -rad), hy];
  const e = [right ? r.x : r.x + r.w, r.y + r.h / 2];
  const mx = (s[0] + e[0]) / 2;
  return [s, [mx, hy], [mx, e[1]], e];
}

function lineSvg(pts, info) {
  const clean = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.5);
  const ordered = info.toHouse ? [...clean].reverse() : clean;
  const d = `M${ordered.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' L')}`;
  let len = 0;
  for (let i = 1; i < ordered.length; i += 1) len += Math.hypot(ordered[i][0] - ordered[i - 1][0], ordered[i][1] - ordered[i - 1][1]);
  const beam = Math.max(14, Math.min(70, Math.round((34 / Math.max(len, 1)) * 100)));
  const track = `<path d="${d}" ${TRACK} stroke-width="4"/>`;
  const flow = info.on
    ? `<path d="${d}" stroke="${info.color}" stroke-width="4" opacity=".38"/><g class="beam" style="--p:${beam}">`
      + `<path pathLength="100" d="${d}" stroke="${info.color}" stroke-width="11" opacity=".22"/>`
      + `<path pathLength="100" d="${d}" stroke="${info.color}" stroke-width="5"/>`
      + `<path pathLength="100" d="${d}" stroke="#fff" stroke-width="1.8" opacity=".85"/></g>`
    : '';
  return `<g role="img" aria-label="${esc(info.aria)}">${track}${flow}</g>`;
}

function nodeBox(r, info, id) {
  const rowMode = r.w >= r.h * 1.5;
  const val = clamp(Math.min(r.h * (rowMode ? 0.36 : 0.26), r.w * 0.17), 13, 30);
  const lab = clamp(val * 0.42, 9, 13);
  const icSize = clamp(rowMode ? r.h * 0.55 : r.h * 0.34, 16, 50);
  const showSub = r.h >= 46;
  const text = `<span style="line-height:1.2;min-width:0;${rowMode ? '' : 'text-align:center;'}display:flex;flex-direction:column;${rowMode ? '' : 'align-items:center;'}">`
    + `<span style="font-size:${lab.toFixed(1)}px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--mute2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${esc(info.label)}</span>`
    + `<span><b class="num" style="font-size:${val.toFixed(1)}px">${kw(info.w)}</b> <span style="font-size:${lab.toFixed(1)}px;color:var(--mute2)">kW</span></span>`
    + (showSub ? `<span style="font-size:${(lab * 0.92).toFixed(1)}px;color:var(--mute2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">${info.sub}</span>` : '')
    + '</span>';
  return `<div data-fn="${id}" style="position:absolute;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;box-sizing:border-box;padding:4px 10px;display:flex;flex-direction:${rowMode ? 'row' : 'column'};align-items:center;justify-content:center;gap:${rowMode ? 10 : 2}px;border-radius:${clamp(r.h * 0.16, 8, 18).toFixed(0)}px;background:linear-gradient(135deg,rgba(${info.rgb},.16),rgba(255,255,255,.03));border:1px solid rgba(${info.rgb},.42);overflow:hidden">${icon(info.ic, icSize)}${text}</div>`;
}

function houseBox(r, f, id) {
  const d = Math.max(60, Math.min(r.w, r.h));
  const x = r.x + (r.w - d) / 2, y = r.y + (r.h - d) / 2;
  const inner = d * 0.8;
  const val = clamp(d * 0.17, 14, 32);
  const ic = clamp(d * 0.2, 16, 40);
  return `<div data-fn="${id}" style="position:absolute;left:${x}px;top:${y}px;width:${d}px;height:${d}px;border-radius:50%;background:${f.ring};-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 10px),#000 calc(100% - 9px));mask:radial-gradient(farthest-side,transparent calc(100% - 10px),#000 calc(100% - 9px))"></div>`
    + `<div style="position:absolute;left:${x + (d - inner) / 2}px;top:${y + (d - inner) / 2}px;width:${inner}px;height:${inner}px;border-radius:50%;background:var(--inner);border:1px solid var(--line);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;overflow:hidden">`
    + `<span style="display:flex;color:var(--text)">${icon('house', ic)}</span>`
    + `<span style="line-height:1.15"><b class="num" style="font-size:${val.toFixed(1)}px">${kw(f.house)}</b> <span style="font-size:${clamp(val * 0.45, 9, 13).toFixed(1)}px;color:var(--mute2)">kW</span></span>`
    + `<span style="font-size:${clamp(val * 0.4, 9, 12).toFixed(1)}px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mute2)">Haus${f.autarky != null && d > 130 ? ` · ${f.autarky} %` : ''}</span></div>`;
}

/** Fläche W x H px mit Elementen und Leitungen. nodes: [{id, x, y, w, h}] im 12 x 12 Raster. */
export function flowGridHtml(S, W, H, nodes) {
  const f = flowInfo(S);
  const cw = W / FLOW_COLS, ch = H / FLOW_ROWS;
  const house = nodes.find((n) => n.id === 'haus');
  const lines = [];
  const boxes = [];
  const HR = house ? rectOf(house, cw, ch) : null;
  nodes.forEach((n) => {
    const r = rectOf(n, cw, ch);
    if (n.id === 'haus') boxes.push(houseBox(r, f, n.id));
    else if (f.nodes[n.id]) {
      if (HR) lines.push(lineSvg(route(HR, null, r), f.nodes[n.id]));
      boxes.push(nodeBox(r, f.nodes[n.id], n.id));
    }
  });
  return `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0;overflow:visible;fill:none;stroke-linecap:round;stroke-linejoin:round" aria-hidden="false">${lines.join('')}</svg>${boxes.join('')}`;
}
