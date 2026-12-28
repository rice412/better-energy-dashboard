// Ruhemodus: was er zeigt, ist eine eigene Seite im Layout-Raster ("ruhe"). Die Elemente lassen sich wie auf jeder
// Seite anordnen (Bearbeiten), die Liste aller Elemente steht im Fach „+ Karte“. Die Seite #/ruhe zeigt eine Vorschau.
import { esc, fmt } from './util.js';
import { gridHtml, layoutFor } from './layout.js';
import { priceLevel } from './flow.js';
import { homeData } from './start.js';
import { priceSlots } from './planen.js';

/** Alle Elemente, die der Ruhemodus zeigen kann. Muss zu app/settings.py (LAYOUT_PAGES["ruhe"]) passen. */
export const RUHE_ITEMS = {
  uhr: 'Uhrzeit', datum: 'Datum', preis: 'Strompreis', haus: 'Hausverbrauch', solar: 'Solarleistung',
  batterie: 'Hausbatterie', netz: 'Netz', kosten: 'Kosten heute', aussen: 'Außentemperatur', auto: 'Auto',
  termin: 'Nächster Termin', preisband: 'Strompreis nächste Stunden',
};

const pad = (n) => String(n).padStart(2, '0');
const hm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** Schriftgröße, die in die Fläche passt: höchstens 55 % der Höhe, und der Text (chars Zeichen) muss in die Breite passen. */
const fit = (ctx, chars, hShare = 0.55) => Math.max(14, Math.min((ctx.h || 100) * hShare, ((ctx.w || 200) / Math.max(1, chars)) * 1.75));

/** Kennzahl: Beschriftung, Wert mit Einheit, Zusatz. */
function value(ctx, label, v, unit, color = '', sub = '') {
  const txt = `${v}${unit ? ` ${unit}` : ''}`;
  const f = fit(ctx, txt.length, 0.42);
  return `<div class="rh-v"><span class="rh-l">${esc(label)}</span><b class="num" style="font-size:${f.toFixed(0)}px${color ? `;color:${color}` : ''}">${esc(v)}${unit ? `<small> ${esc(unit)}</small>` : ''}</b>${sub ? `<span class="rh-s">${sub}</span>` : ''}</div>`;
}

const kw = (w) => (w == null ? '–' : fmt(w / 1000, 2));

export function ruheCard(id, S, ctx) {
  const P = S.power || {};
  const d = new Date();
  switch (id) {
    case 'uhr': return `<div class="rh-c"><span class="num rh-time" style="font-size:${fit(ctx, 5, 0.85).toFixed(0)}px">${pad(d.getHours())}:${pad(d.getMinutes())}</span></div>`;
    case 'datum': return `<div class="rh-c"><span class="rh-date" style="font-size:${Math.min(fit(ctx, 26, 0.5), 30).toFixed(0)}px">${esc(d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }))}</span></div>`;
    case 'preis': {
      const l = priceLevel(S);
      return value(ctx, 'Strompreis', S.price?.now == null ? '–' : fmt(S.price.now, 1), 'ct/kWh', l.color, l.text ? `<span class="rh-pill" style="color:${l.color};background:${l.bg}">${esc(l.text)}</span>` : '');
    }
    case 'haus': return value(ctx, 'Haus', kw(P.house), 'kW');
    case 'solar': return value(ctx, 'Solar', kw(P.pv), 'kW', '#F5B73B', S.energy?.pv_today != null ? `heute ${fmt(S.energy.pv_today, 1)} kWh` : '');
    case 'batterie': {
      const soc = S.battery?.soc;
      const st = (P.battery_charge || 0) > 50 ? 'lädt' : (P.battery_discharge || 0) > 50 ? 'entlädt' : 'bereit';
      return value(ctx, 'Speicher', soc == null ? '–' : fmt(soc, 0), '%', '#3DD68C', st);
    }
    case 'netz': {
      const imp = P.grid_import || 0, exp = P.grid_export || 0;
      return value(ctx, exp > imp ? 'Einspeisung' : 'Netzbezug', kw(exp > imp ? exp : imp), 'kW', exp > imp ? '#3DD68C' : '#5AA9FF');
    }
    case 'kosten': return value(ctx, 'Kosten heute', S.energy?.cost_today == null ? '–' : fmt(S.energy.cost_today, 2), '€');
    case 'aussen': return value(ctx, 'Außen', S.heatpump?.outdoor_temp == null ? '–' : fmt(S.heatpump.outdoor_temp, 1), '°C');
    case 'auto': {
      const c = S.car || {};
      const sub = [c.range_km != null ? `${fmt(c.range_km, 0)} km` : '', S.wallbox?.charging ? 'lädt' : S.wallbox?.plugged ? 'eingesteckt' : ''].filter(Boolean).join(' · ');
      return value(ctx, c.name || 'Auto', c.soc == null ? '–' : fmt(c.soc, 0), '%', '#5AA9FF', esc(sub));
    }
    case 'termin': {
      const now = Date.now();
      const ev = (homeData(S)?.calendar || []).map((e) => ({ ...e, t: Date.parse(e.start) })).filter((e) => e.t && (Date.parse(e.end) || e.t) > now).sort((a, b) => a.t - b.t)[0];
      if (!ev) return `<div class="rh-v"><span class="rh-l">Nächster Termin</span><span class="rh-s">keiner in Sicht</span></div>`;
      const day = new Date(ev.t).toDateString() === d.toDateString() ? 'heute' : new Date(ev.t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
      const f = Math.min(fit(ctx, (ev.title || '').length + 2, 0.36), 40);
      return `<div class="rh-v"><span class="rh-l">Nächster Termin</span><b style="font-size:${f.toFixed(0)}px;font-weight:500">${esc(ev.title || 'Termin')}</b><span class="rh-s">${esc(day)}${ev.all_day ? '' : ` · ${hm(ev.t)}`}</span></div>`;
    }
    case 'preisband': {
      const now = Date.now();
      const slots = priceSlots(S).filter((s) => s.end > now).slice(0, 48);
      if (!slots.length) return '<div class="rh-v"><span class="rh-l">Strompreis</span><span class="rh-s">keine Preise</span></div>';
      const t0 = Math.max(now, slots[0].t), t1 = Math.min(slots[slots.length - 1].end, now + 12 * 3600e3);
      const W = Math.max(100, (ctx.w || 300) - 20), Hh = Math.max(20, (ctx.h || 80) - 46);
      const x = (t) => ((t - t0) / (t1 - t0)) * W;
      const vis = slots.filter((s) => s.t < t1);
      const lo = Math.min(...vis.map((s) => s.ct)), hi = Math.max(...vis.map((s) => s.ct));
      const col = (ct) => { const f = hi > lo ? (ct - lo) / (hi - lo) : 0; return f < 0.33 ? '#3DD68C' : f < 0.66 ? '#5AA9FF' : '#F5B73B'; };
      const bars = vis.map((s) => { const a = x(Math.max(s.t, t0)), b = x(Math.min(s.end, t1)); const h = hi > lo ? 0.25 + 0.75 * ((s.ct - lo) / (hi - lo)) : 0.6; return `<rect x="${a.toFixed(1)}" y="${(Hh * (1 - h)).toFixed(1)}" width="${Math.max(1, b - a - 1).toFixed(1)}" height="${(Hh * h).toFixed(1)}" rx="2" fill="${col(s.ct)}"/>`; }).join('');
      const ticks = [0, 4, 8, 12].map((h) => t0 + h * 3600e3).filter((t) => t <= t1).map((t) => `<text x="${Math.min(W - 14, Math.max(14, x(t))).toFixed(1)}" y="${Hh + 14}" font-size="11" fill="rgba(255,255,255,.5)" text-anchor="middle">${hm(t)}</text>`).join('');
      return `<div class="rh-v" style="align-items:stretch"><span class="rh-l" style="text-align:center">Preis · 12 Stunden</span><svg width="${W}" height="${Hh + 18}" viewBox="0 0 ${W} ${Hh + 18}" aria-hidden="true">${bars}${ticks}</svg></div>`;
    }
    default: return '';
  }
}

/** Raster des Ruhemodus (für das Overlay und die Vorschauseite). */
export function ruheGridHtml(S, profile) {
  return gridHtml(profile, layoutFor(profile, 'ruhe'), (id, ctx) => ruheCard(id, S, ctx));
}

/** Seite #/ruhe: Vorschau mit Knöpfen zum Anordnen. */
export function ruhePageHtml(S, profile) {
  return `<div class="rh-page">${ruheGridHtml(S, profile)}
<div class="rh-bar" role="toolbar" aria-label="Ruhemodus gestalten"><span>Vorschau Ruhemodus</span>
<button type="button" class="nav3d" data-rh="edit">Anordnen und Elemente wählen</button>
<button type="button" class="nav3d" data-rh="show">Jetzt zeigen</button>
<a class="nav3d" href="#/einstellungen">Fertig</a></div></div>`;
}
