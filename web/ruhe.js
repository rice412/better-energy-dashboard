// Ruhemodus: was er zeigt, ist eine eigene Seite im Layout-Raster ("ruhe"). Die Elemente lassen sich wie auf jeder
// Seite anordnen (Bearbeiten), die Liste aller Elemente steht im Fach „+ Karte“. Die Seite #/ruhe zeigt eine Vorschau.
import { esc, fmt } from './util.js';
import { gridHtml, layoutFor } from './layout.js';
import { batColor, icon, priceLevel } from './flow.js';
import { homeData } from './start.js';
import { hintCfg, hintIcon, hints, idleWindowHints, idleWindows, priceSlots } from './planen.js';
import { axisOf } from './charts.js';
import { PO, priceColorer, nowColor } from './preisopts.js';

/** Alle Elemente, die der Ruhemodus zeigen kann. Muss zu app/settings.py (LAYOUT_PAGES["ruhe"]) passen. */
export const RUHE_ITEMS = {
  uhr: 'Uhrzeit', datum: 'Datum', preis: 'Strompreis', haus: 'Hausverbrauch', solar: 'Solarleistung',
  batterie: 'Hausbatterie', netz: 'Netz', kosten: 'Kosten heute', monat: 'Kosten im Monat', aussen: 'Außentemperatur', auto: 'Auto',
  termin: 'Nächster Termin', preisband: 'Strompreis-Diagramm', hinweise: 'Hinweise',
  fenster: 'Günstige Zeitfenster',
};

const pad = (n) => String(n).padStart(2, '0');
const hm = (ms) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** Schriftgröße, die in die Fläche passt: höchstens 55 % der Höhe, und der Text (chars Zeichen) muss in die Breite passen. */
const fit = (ctx, chars, hShare = 0.55) => Math.max(14, Math.min((ctx.h || 100) * hShare, ((ctx.w || 200) / Math.max(1, chars)) * 1.75));

// Symbole, die der Energiefluss nicht hat, in derselben Strichstärke
const line = (d, color) => (h) => `<svg width="${h}" height="${h}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="${d}"/></svg>`;
const TAG = 'M3 12.5V4h8.5L21 13.5 13.5 21zM7.5 8.5h.01';
const EURO = 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.8a4.5 4.5 0 1 0 0 6.4M7 11h6M7 13h5';
const THERMO = 'M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0zM12 9v8.5';
const CAL = 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4';

/** Kennzahl: Symbol, Beschriftung, Wert mit Einheit, Zusatz. ic(Höhe) liefert das Symbol, wide sein Verhältnis Breite zu Höhe. */
function value(ctx, ic, wide, label, v, unit, color = '', sub = '') {
  // Breite in Schriftgrößen: Symbol und Abstand, Ziffern, kleine Einheit
  const em = wide * 0.95 + 0.28 + v.length * 0.6 + (unit ? (unit.length + 1) * 0.24 : 0);
  const f = Math.max(14, Math.min((ctx.h || 100) * 0.42, ((ctx.w || 200) - 12) / em));
  return `<div class="rh-v"><span class="rh-l">${esc(label)}</span><span class="rh-n" style="gap:${(f * 0.28).toFixed(0)}px">${ic(Math.round(f * 0.95))}<b class="num" style="font-size:${f.toFixed(0)}px${color ? `;color:${color}` : ''}">${esc(v)}${unit ? `<small> ${esc(unit)}</small>` : ''}</b></span>${sub ? `<span class="rh-s">${sub}</span>` : ''}</div>`;
}

const flow = (name) => (h) => icon(name, h);
const kw = (w) => (w == null ? '–' : fmt(w / 1000, 2));

export function ruheCard(id, S, ctx) {
  const P = S.power || {};
  const d = new Date();
  switch (id) {
    case 'uhr': return `<div class="rh-c"><span class="num rh-time" style="font-size:${fit(ctx, 5, 0.85).toFixed(0)}px">${pad(d.getHours())}:${pad(d.getMinutes())}</span></div>`;
    case 'datum': return `<div class="rh-c"><span class="rh-date" style="font-size:${Math.min(fit(ctx, 26, 0.5), 30).toFixed(0)}px">${esc(d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }))}</span></div>`;
    case 'preis': {
      const l = priceLevel(S);
      return value(ctx, line(TAG, l.color || '#fff'), 1, 'Strompreis', S.price?.now == null ? '–' : fmt(S.price.now, 1), 'ct/kWh', l.color, l.text ? `<span class="rh-pill" style="color:${l.color};background:${l.bg}">${esc(l.text)}</span>` : '');
    }
    case 'haus': return value(ctx, flow('house'), 1, 'Haus', kw(P.house), 'kW');
    case 'solar': return value(ctx, flow('pv'), 1, 'Solar', kw(P.pv), 'kW', '#F5B73B', S.energy?.pv_today != null ? `heute ${fmt(S.energy.pv_today, 1)} kWh` : '');
    case 'batterie': {
      const soc = S.battery?.soc;
      const st = (P.battery_charge || 0) > 50 ? 'lädt' : (P.battery_discharge || 0) > 50 ? 'entlädt' : 'bereit';
      return value(ctx, flow(`bat:${soc ?? ''}:${st === 'lädt' ? 1 : 0}`), 1.5, 'Speicher', soc == null ? '–' : fmt(soc, 0), '%', batColor(soc), st);
    }
    case 'netz': {
      const imp = P.grid_import || 0, exp = P.grid_export || 0;
      return value(ctx, flow('grid'), 1, exp > imp ? 'Einspeisung' : 'Netzbezug', kw(exp > imp ? exp : imp), 'kW', exp > imp ? '#3DD68C' : '#5AA9FF');
    }
    case 'kosten': return value(ctx, line(EURO, '#F5B73B'), 1, 'Kosten heute', S.energy?.cost_today == null ? '–' : fmt(S.energy.cost_today, 2), '€');
    case 'monat': return value(ctx, line(EURO, '#F5B73B'), 1, `Kosten ${d.toLocaleDateString('de-DE', { month: 'long' })}`, S.energy?.cost_month == null ? '–' : fmt(S.energy.cost_month, 2), '€');
    case 'aussen': return value(ctx, line(THERMO, '#7CC4FF'), 1, 'Außen', S.heatpump?.outdoor_temp == null ? '–' : fmt(S.heatpump.outdoor_temp, 1), '°C');
    case 'auto': {
      const c = S.car || {};
      const sub = [c.range_km != null ? `${fmt(c.range_km, 0)} km` : '', S.wallbox?.charging ? 'lädt' : S.wallbox?.plugged ? 'eingesteckt' : c.charging ? 'lädt unterwegs' : ''].filter(Boolean).join(' · ');
      return value(ctx, flow('car'), 1.28, c.name || 'Auto', c.soc == null ? '–' : fmt(c.soc, 0), '%', '#2DD4BF', esc(sub));
    }
    case 'termin': {
      const now = Date.now();
      const ev = (homeData(S)?.calendar || []).map((e) => ({ ...e, t: Date.parse(e.start) })).filter((e) => e.t && (Date.parse(e.end) || e.t) > now).sort((a, b) => a.t - b.t)[0];
      if (!ev) return `<div class="rh-v"><span class="rh-l">Nächster Termin</span><span class="rh-s">keiner in Sicht</span></div>`;
      const day = new Date(ev.t).toDateString() === d.toDateString() ? 'heute' : new Date(ev.t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
      const f = Math.min(fit(ctx, (ev.title || '').length + 5, 0.36), 40);
      return `<div class="rh-v"><span class="rh-l">Nächster Termin</span><span class="rh-n" style="gap:${(f * 0.35).toFixed(0)}px">${line(CAL, '#A9B8FF')(Math.round(f))}<b style="font-size:${f.toFixed(0)}px;font-weight:500">${esc(ev.title || 'Termin')}</b></span><span class="rh-s">${esc(day)}${ev.all_day ? '' : ` · ${hm(ev.t)}`}</span></div>`;
    }
    case 'hinweise': {
      // Warnungen zuerst, sonst fällt bei wenigen Zeilen gerade das Wichtige weg
      const list = hints(S), rank = (h) => (h.level === 'warn' ? 0 : h.icon === 'fish' || h.icon === 'moto' ? 3 : 1);
      // Günstige Zeiten nach den echten Hinweisen, aber vor Angel- und Motorradwetter. Steht das eigene Element daneben, nicht doppelt zeigen
      const own = layoutFor(ctx.phone ? 'phone' : 'tablet', 'ruhe').some((c) => c.id === 'fenster');
      const all = [...list.map((h) => [rank(h), h]), ...(own ? [] : idleWindowHints(S, list)).map((h) => [2, h])].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      if (!all.length) return '<div class="rh-v"><span class="rh-l">Hinweise</span><span class="rh-s">nichts zu tun</span></div>';
      const room = Math.max(24, (ctx.h || 120) - 34), MINH = 24;
      const n = Math.max(1, Math.min(hintCfg(S).idle_max, all.length, Math.floor(room / MINH)));
      const rowH = Math.min(room / n, 60), two = rowH >= 42, f = Math.min(two ? rowH * 0.4 : rowH * 0.62, 21);
      const color = { warn: '#F5B73B', info: '#5AA9FF', good: '#3DD68C' };
      const more = all.length - n;
      return `<div class="rh-v"><span class="rh-l">Hinweise${more ? ` · ${more} weitere${more === 1 ? 'r' : ''}` : ''}</span><div class="rh-hs">${all.slice(0, n).map((h) => `<div class="rh-h" style="height:${rowH.toFixed(0)}px"><span style="color:${color[h.level]};display:flex">${hintIcon(h, Math.round(f * (two ? 1.5 : 1.15)))}</span><span class="rh-ht"><b style="font-size:${f.toFixed(1)}px">${esc(h.text)}</b>${two && h.sub ? `<span class="rh-s">${esc(h.sub)}</span>` : ''}</span></div>`).join('')}</div></div>`;
    }
    case 'fenster': {
      const W = Math.max(200, Math.min((ctx.w || 400) - 20, 760));
      const { strip, stripH, rows } = idleWindows(S, W);
      if (!rows.length) return '<div class="rh-v"><span class="rh-l">Günstige Zeitfenster</span><span class="rh-s">gerade nichts einzuplanen</span></div>';
      const MINH = 24, space = (ctx.h || 160) - 30;
      // Die Zeiten sind wichtiger als das Preisband: reicht die Höhe nicht für beides, entfällt das Band
      const band = strip && space - stripH - 6 >= rows.length * MINH;
      const room = Math.max(MINH, space - (band ? stripH + 6 : 0));
      const n = Math.max(1, Math.min(rows.length, Math.floor(room / MINH)));
      const rowH = Math.min(room / n, 60), two = rowH >= 42, f = Math.min(two ? rowH * 0.4 : rowH * 0.62, 21, W / 20);
      return `<div class="rh-v"><span class="rh-l">Günstige Zeitfenster</span>${band ? `<div class="rh-band">${strip}</div>` : ''}<div class="rh-hs" style="width:${W}px">${rows.slice(0, n).map((r) => `<div class="rh-h" style="height:${rowH.toFixed(0)}px"><span style="color:${r.now ? '#3DD68C' : '#A9B8FF'};display:flex">${hintIcon(r, Math.round(f * (two ? 1.5 : 1.15)))}</span><span class="rh-ht"><b style="font-size:${f.toFixed(1)}px">${esc(r.name)}</b>${two && r.sub ? `<span class="rh-s">${esc(r.sub)}</span>` : ''}</span><b class="num rh-when" style="font-size:${f.toFixed(1)}px;color:${r.now ? '#3DD68C' : '#8DB4FF'}">${esc(W < 420 ? r.when.replace('heute ', '') : r.when)}</b></div>`).join('')}</div></div>`;
    }
    case 'preisband': {
      // Stundenbalken ab der aktuellen Stunde, Preise je nach Einstellung über den Balken und/oder an einer Achse
      const now = Date.now(), HR = 3600e3;
      const slots = priceSlots(S).filter((s) => s.end > now);
      const h0 = new Date(now).setMinutes(0, 0, 0);
      const hrs = [];
      for (let k = 0; k < PO.ruhe_hours; k++) {
        const t = h0 + k * HR, g = slots.filter((s) => s.t < t + HR && s.end > t);
        if (!g.length) break;
        hrs.push({ t, ct: g.reduce((a, s) => a + s.ct, 0) / g.length });
      }
      if (!hrs.length) return '<div class="rh-v"><span class="rh-l">Strompreis</span><span class="rh-s">keine Preise</span></div>';
      const lab = PO.ruhe_labels, onBars = lab === 'balken' || lab === 'beides', axis = lab === 'achse' || lab === 'beides';
      const AXW = axis ? 34 : 0;
      const W = Math.max(100, (ctx.w || 300) - 20), plotW = W - AXW;
      const top = onBars ? 18 : 6, Hh = Math.max(30, (ctx.h || 120) - 54);
      const vals = hrs.map((h) => h.ct);
      const ax = axisOf(Math.min(0, ...vals), Math.max(...vals));
      const y = (v) => top + ((ax.max - v) / (ax.max - ax.min)) * Hh;
      const bw = plotW / hrs.length, color = priceColorer(vals);
      const step = onBars ? Math.max(1, Math.ceil(26 / bw)) : 0;
      const nowP = S.price?.now ?? hrs[0].ct;
      const bars = hrs.map((h, i) => {
        const x = AXW + i * bw, yt = y(Math.max(0, h.ct)), yb = y(Math.min(0, h.ct));
        const fill = i === 0 ? nowColor() : color(h.ct);
        const txt = onBars && i % step === 0 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(yt - 5).toFixed(1)}" font-size="${bw >= 34 ? 13 : 11}" text-anchor="middle" style="fill:${i === 0 ? '#fff' : 'rgba(255,255,255,.75)'};font-weight:${i === 0 ? 700 : 400}">${fmt(h.ct, 0)}</text>` : '';
        return `<rect x="${(x + 1).toFixed(1)}" y="${yt.toFixed(1)}" width="${Math.max(1, bw - 3).toFixed(1)}" height="${Math.max(2, yb - yt).toFixed(1)}" rx="3" style="fill:${fill}"/>${txt}`;
      }).join('');
      const grid = axis ? ax.ticks.map((v) => `<line x1="${AXW}" x2="${W}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="rgba(255,255,255,${v === 0 ? 0.3 : 0.1})"/><text x="${AXW - 6}" y="${(y(v) + 4).toFixed(1)}" font-size="11" text-anchor="end" style="fill:rgba(255,255,255,.5)">${fmt(v, ax.step < 1 ? 1 : 0)}</text>`).join('') : '';
      const every = bw >= 40 ? 1 : bw >= 20 ? 2 : bw >= 13 ? 3 : 4;
      const ticks = hrs.map((h, i) => (i % every ? '' : `<text x="${(AXW + i * bw + bw / 2).toFixed(1)}" y="${(top + Hh + 16).toFixed(1)}" font-size="11" text-anchor="middle" style="fill:rgba(255,255,255,.5)">${i ? hm(h.t) : 'jetzt'}</text>`)).join('');
      return `<div class="rh-v" style="align-items:stretch;gap:2px"><span class="rh-l" style="text-align:center">Strompreis · jetzt ${fmt(nowP, 1)} ct</span><svg width="${W}" height="${top + Hh + 20}" viewBox="0 0 ${W} ${top + Hh + 20}" role="img" aria-label="Strompreis der nächsten ${hrs.length} Stunden">${grid}${bars}${ticks}${axis ? `<text x="${AXW - 6}" y="${Math.max(10, top - 6)}" font-size="10" text-anchor="end" style="fill:rgba(255,255,255,.45)">ct</text>` : ''}</svg></div>`;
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
