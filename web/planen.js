// Energie · Planen: günstige Zeitfenster für Geräte und eine Karte mit Hinweisen, die Aufmerksamkeit brauchen.
// Alles wird im Browser aus dem aktuellen Stand berechnet (Tibber-Preise heute/morgen, PV-Prognose, Haus, Auto).
import { esc, fmt } from './util.js';
import { PO, priceColorer, nowColor } from './preisopts.js';
import { priceLevel } from './flow.js';
import { homeData } from './start.js';
import { fishing, riding } from './freizeit.js';

// Geräte für die Zeitfenster: Laufzeit (h) und Verbrauch (kWh) je Durchgang, typische Werte.
// Das Auto rechnet mit dem, was bis zum Ladeziel fehlt.
const APPLIANCES = [
  { id: 'wasch', name: 'Waschmaschine', icon: 'wash', h: 2, kwh: 1.0 },
  { id: 'spuel', name: 'Spülmaschine', icon: 'dish', h: 3, kwh: 1.1 },
];
const BASE_W = 400;        // Grundlast des Hauses, die PV-Strom zuerst verbraucht
const FEED_CT = 8;         // was eingespeister Strom bringt: PV-Strom selbst zu nutzen „kostet“ diese Einspeisevergütung
const WB_KW = 11;          // Ladeleistung der Wallbox (3 x 16 A)
const H = 3600e3;

const I = {
  wash: 'M4 3h16v18H4zM4 7h16M12 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8M7 5h.01M10 5h.01',
  dish: 'M4 3h16v18H4zM4 8h16M8 5.5h8M9 13h6M9 16h6',
  dry: 'M4 3h16v18H4zM4 7h16M12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8M10 13.5c1 .8 3 .8 4 0',
  car: 'M5 13l2-5a2 2 0 0 1 2-1h6a2 2 0 0 1 2 1l2 5M3 13h18v5H3zM7 18v2M17 18v2M7 15.5h.01M17 15.5h.01',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  window: 'M4 3h16v18H4zM12 3v18M4 12h16',
  bat: 'M3 8h15v8H3zM21 11v2M6 11v2',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  plug: 'M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4',
  ok: 'M5 12l5 5 9-11',
  fish: 'M2.5 12c3.5-5.5 10-6.5 14-1.5l5-3.5v10l-5-3.5c-4 5-10.5 4-14-1.5zM7.5 11h.01',
  moto: 'M5.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M18.5 13a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M5.5 16.5l4-6h5.5l3.5 6M9.5 10.5l3 6h-3M15 10.5L13.5 6H11M6 9h3.5',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
};
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const pad2 = (n) => String(n).padStart(2, '0');
const hm = (ms) => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
function dayWord(ms) {
  const d = new Date(ms), t = new Date();
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
  return diff === 0 ? 'heute' : diff === 1 ? 'morgen' : d.toLocaleDateString('de-DE', { weekday: 'long' });
}

/** Preise als Zeitabschnitte [{t, end, ct}] ab Tagesbeginn (heute und, wenn schon bekannt, morgen). Stunden- oder Viertelstundenwerte. */
export function priceSlots(S) {
  const P = S.price || {};
  const today = P.today || [], tomorrow = P.tomorrow || [];
  if (!today.length) return [];
  let t0 = P.t0;
  if (!t0) { const d = new Date(); d.setHours(0, 0, 0, 0); t0 = d.getTime(); }
  const out = [];
  [[today, t0], [tomorrow, t0 + 24 * H]].forEach(([list, start]) => {
    if (!list.length) return;
    const step = (24 * H) / list.length;
    list.forEach((ct, i) => out.push({ t: start + i * step, end: start + (i + 1) * step, ct }));
  });
  return out;
}

/** PV-Prognose in Watt zu einem Zeitpunkt (zwischen den Stützstellen linear). */
export function pvAt(S, ms) {
  const pts = S.forecast?.watts || [];
  if (!pts.length) return 0;
  let prev = null;
  for (const [ts, w] of pts) {
    const t = Date.parse(ts);
    if (t >= ms) {
      if (!prev) return t === ms ? w : 0;
      return prev[1] + ((w - prev[1]) * (ms - prev[0])) / Math.max(1, t - prev[0]);
    }
    prev = [t, w];
  }
  return 0;
}

/** Wirksamer Preis (ct/kWh) eines Abschnitts für ein Gerät mit kw Leistung: der Teil, den die Sonne deckt, kostet nur die entgangene Einspeisung. */
function effCt(S, slot, kw) {
  const mid = (slot.t + slot.end) / 2;
  const surplus = Math.max(0, pvAt(S, mid) - BASE_W) / 1000;
  const share = kw > 0 ? Math.min(1, surplus / kw) : 0;
  return { ct: slot.ct * (1 - share) + FEED_CT * share, share };
}

/** Bestes Fenster für ein Gerät: Laufzeit hours, Verbrauch kwh; Start frühestens jetzt, Ende spätestens bis (optional). */
export function bestWindow(S, hours, kwh, until = null, now = Date.now()) {
  const slots = priceSlots(S).filter((s) => s.end > now);
  if (!slots.length || hours <= 0) return null;
  const kw = kwh / hours;
  const lastEnd = slots[slots.length - 1].end;
  const dur = hours * H;
  // Mögliche Starts: jetzt und jeder Abschnittsbeginn danach
  const starts = [now, ...slots.map((s) => s.t).filter((t) => t > now)];
  const cost = (st) => {
    const en = st + dur;
    if (en > lastEnd || (until && en > until)) return null;
    let sum = 0, pv = 0;
    for (const s of slots) {
      const a = Math.max(st, s.t), b = Math.min(en, s.end);
      if (b <= a) continue;
      const e = effCt(S, s, kw);
      sum += e.ct * (b - a); pv += e.share * (b - a);
    }
    return { start: st, end: en, ct: sum / dur, pv: pv / dur };
  };
  const now0 = cost(now);
  let best = null;
  for (const st of starts) {
    const c = cost(st);
    if (c && (!best || c.ct < best.ct - 0.01)) best = c;
  }
  if (!best) return null;
  const save = now0 ? ((now0.ct - best.ct) * kwh) / 100 : null;
  return { ...best, now: now0, save, kwh, isNow: best.start - now < 15 * 60e3 };
}

/** Ladebedarf des Autos und Frist aus „fertig bis“. */
function carNeed(S) {
  const c = S.car || {};
  if (!c.battery_kwh) return null;
  const soc = c.soc ?? null, target = c.target_soc || 80;
  const kwh = soc == null ? c.battery_kwh * 0.3 : Math.max(0, (c.battery_kwh * (target - soc)) / 100);
  if (kwh < 1) return { kwh: 0 };
  const h = Math.ceil((kwh / WB_KW) * 4) / 4;
  let until = null;
  if (c.ready_by && /^\d{1,2}:\d{2}$/.test(c.ready_by)) {
    const [hh, mm] = c.ready_by.split(':').map(Number);
    const d = new Date(); d.setHours(hh, mm, 0, 0);
    if (d.getTime() < Date.now() + h * H) d.setDate(d.getDate() + 1);
    until = d.getTime();
  }
  return { kwh, h, until, soc, target };
}

// --- Karte: Günstige Zeitfenster --------------------------------------------------------------

function windowRow(name, icon, w, extra = '') {
  if (!w) return `<div class="pl-row"><span class="pl-i">${svg(I[icon] || I.bolt)}</span><div class="pl-t"><b>${esc(name)}</b><span class="k">Noch keine Preise für die nächsten Stunden</span></div></div>`;
  const when = w.isNow ? 'jetzt starten' : `${dayWord(w.start)} ${hm(w.start)}–${hm(w.end)}`;
  const save = w.save != null && w.save >= 0.05 ? `ca. ${fmt(w.save, 2)} € günstiger als jetzt` : w.isNow ? 'jetzt ist am günstigsten' : '';
  const sun = w.pv >= 0.25 ? `<span class="pl-sun" title="Ein Teil kommt von der eigenen PV-Anlage">${svg(I.sun, 14)}${fmt(w.pv * 100, 0)} % Sonne</span>` : '';
  return `<div class="pl-row${w.isNow ? ' now' : ''}"><span class="pl-i">${svg(I[icon] || I.bolt)}</span><div class="pl-t"><b>${esc(name)}</b><span class="k">${extra}Ø ${fmt(w.ct, 1)} ct/kWh${save ? ` · ${save}` : ''}</span></div>${sun}<span class="pl-when">${esc(when)}</span></div>`;
}

/** Preisband der nächsten Stunden mit den gefundenen Fenstern darunter. */
function strip(S, wins, ctx) {
  const now = Date.now();
  const slots = priceSlots(S).filter((s) => s.end > now).slice(0, 96);
  if (!slots.length) return '';
  const t0 = Math.max(now, slots[0].t), t1 = slots[slots.length - 1].end, span = t1 - t0;
  const W = Math.max(200, (ctx.w || 600) - 40), x = (t) => ((t - t0) / span) * W;
  const col = priceColorer(slots.map((s) => s.ct));
  const bars = slots.map((s, i) => `<rect x="${x(Math.max(s.t, t0)).toFixed(1)}" y="0" width="${Math.max(1, x(s.end) - x(Math.max(s.t, t0)) - 0.6).toFixed(1)}" height="14" rx="2" style="fill:${i === 0 && PO.now_label ? nowColor() : col(s.ct)}" opacity=".85"><title>${hm(s.t)} · ${fmt(s.ct, 1)} ct</title></rect>`).join('');
  const marks = wins.filter((w) => w.w).map((w, i) => `<rect x="${x(w.w.start).toFixed(1)}" y="${20 + i * 7}" width="${Math.max(3, x(w.w.end) - x(w.w.start)).toFixed(1)}" height="4" rx="2" fill="var(--text)" opacity=".75"><title>${esc(w.name)}</title></rect>`).join('');
  const ticks = [];
  for (let t = Math.ceil(t0 / (6 * H)) * 6 * H; t < t1; t += 6 * H) ticks.push(`<text x="${x(t).toFixed(1)}" y="${30 + wins.length * 7}" font-size="10" fill="var(--mute)" text-anchor="middle">${hm(t)}</text>`);
  const hgt = 34 + wins.length * 7;
  return `<svg width="${W}" height="${hgt}" viewBox="0 0 ${W} ${hgt}" role="img" aria-label="Strompreis der nächsten Stunden mit den vorgeschlagenen Zeitfenstern" style="display:block;overflow:visible">${bars}${marks}${ticks.join('')}</svg>`;
}

/** Günstigstes Zeitfenster je Gerät: {key, name, icon, w, extra}. Das Auto fehlt, wenn es nichts zu laden gibt. */
function deviceWindows(S) {
  const wins = APPLIANCES.map((a) => ({ key: a.id, name: a.name, icon: a.icon, w: bestWindow(S, a.h, a.kwh), extra: `${fmt(a.h, 0)} h · ` }));
  const need = carNeed(S);
  if (need && need.kwh > 0) wins.push({ key: 'auto', name: 'Auto laden', icon: 'car', w: bestWindow(S, need.h, need.kwh, need.until), extra: `${fmt(need.kwh, 0)} kWh bis ${need.target} %${need.until ? ` bis ${hm(need.until)}` : ''} · ` });
  return wins;
}

/** Zeitfenster für den Ruhemodus: nur die dort gewählten Geräte (home.hints.idle_…), fertig beschriftet, dazu das Preisband. */
export function idleWindows(S, width) {
  const C = hintCfg(S);
  const wins = deviceWindows(S).filter((d) => C[`idle_${d.key}`]);
  return {
    strip: C.idle_band ? strip(S, wins, { w: width + 40 }) : '',
    stripH: 34 + wins.length * 7,
    rows: wins.map(({ name, icon, w, extra }) => ({
      name, icon, now: !!w?.isNow,
      when: !w ? 'noch keine Preise' : w.isNow ? 'jetzt starten' : `${dayWord(w.start)} ${hm(w.start)}–${hm(w.end)}`,
      sub: w ? `${extra}Ø ${fmt(w.ct, 1)} ct/kWh` : '',
    })),
  };
}

/** Dieselben Zeitfenster als Zeilen für die Hinweisliste im Ruhemodus. Fürs Auto reicht „Auto nicht eingesteckt“, da steht die Zeit schon dabei. */
export function idleWindowHints(S, list) {
  const C = hintCfg(S);
  if (!C.idle_inlist) return [];
  return deviceWindows(S).filter((d) => C[`idle_${d.key}`] && d.w && !(d.key === 'auto' && list.some((h) => h.icon === 'plug'))).map(({ name, icon, w, extra }) => ({
    level: w.isNow ? 'good' : 'info', icon, text: w.isNow ? (icon === 'car' ? 'Auto jetzt laden' : `${name} jetzt starten`) : `${name} ${dayWord(w.start)} ${hm(w.start)}–${hm(w.end)}`, sub: `${extra}Ø ${fmt(w.ct, 1)} ct/kWh`,
  }));
}

export function fensterCard(S, ctx = {}) {
  const wins = deviceWindows(S);
  const need = carNeed(S);
  let carRow = '';
  if (need && !need.kwh) carRow = `<div class="pl-row"><span class="pl-i">${svg(I.car)}</span><div class="pl-t"><b>Auto laden</b><span class="k">Ladeziel erreicht</span></div></div>`;
  const rows = wins.map((w) => windowRow(w.name, w.icon, w.w, w.extra)).join('') + carRow;
  const lvl = priceLevel(S);
  return `<section class="card pl-card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Günstige Zeitfenster</span>${S.price?.now != null ? `<span class="pill" style="background:${lvl.bg};color:${lvl.color}">jetzt ${fmt(S.price.now, 1)} ct/kWh</span>` : ''}<span class="k" style="margin-left:auto">Tibber-Preis und PV-Prognose</span></div>
<div style="flex:none">${strip(S, wins, ctx)}</div>
<div class="pl-list">${rows}</div>
<span class="k" style="flex:none">Sonnenstrom ist mit der entgangenen Einspeisung (${FEED_CT} ct/kWh) eingerechnet.</span>
</section>`;
}

// --- Hinweise ---------------------------------------------------------------------------------

const MORNING_H = 10;   // ganztägige Termine (Abfuhr) bleiben am Tag selbst bis 10 Uhr als Hinweis stehen

/** Kommt das Stichwort im Termintitel vor? „müll“ meint die Abfuhr (Müll, Restmüll, Mülltonne), nicht den Nachnamen Müller. */
const hasWord = (title, word) => (word.endsWith('müll') ? title.split(word).slice(1).some((rest) => !rest.startsWith('er')) : title.includes(word));

/** Erinnerungen aus dem Kalender: Termin enthält ein Stichwort einer Regel -> Hinweis ab „lead“ Stunden vor Beginn. */
export function calendarHints(D, now = Date.now()) {
  const rules = D.reminders || [];
  if (!rules.length) return [];
  const out = [], seen = new Set();
  (D.calendar || []).forEach((ev) => {
    const title = String(ev.title || '');
    const low = title.toLowerCase();
    const rule = rules.find((r) => r.word && hasWord(low, r.word));
    if (!rule) return;
    // Ganztägig ("2026-12-29"): Beginn ist Mitternacht in Ortszeit, nicht UTC
    const start = ev.all_day || /^\d{4}-\d{2}-\d{2}$/.test(ev.start) ? new Date(`${String(ev.start).slice(0, 10)}T00:00:00`).getTime() : Date.parse(ev.start);
    if (!Number.isFinite(start)) return;
    const until = ev.all_day || /^\d{4}-\d{2}-\d{2}$/.test(ev.start) ? start + MORNING_H * H : start;
    if (now < start - rule.lead * H || now > until) return;
    const key = `${low}|${start}`;
    if (seen.has(key)) return;
    seen.add(key);
    const day = dayWord(start);
    const at = ev.all_day || /^\d{4}-\d{2}-\d{2}$/.test(ev.start) ? '' : ` um ${hm(start)}`;
    out.push({ level: 'info', icon: 'cal', href: '#/kalender', text: rule.say ? `${title} ${rule.say}` : `${title} ${day}${at}`, sub: `${day[0].toUpperCase()}${day.slice(1)}${at}${ev.cal ? ` · ${ev.cal}` : ''}` });
  });
  return out;
}

const WALLBOX_OFF_MIN = 5;   // so lange darf die Wallbox schweigen, bevor ein Hinweis kommt

// Vorgaben, solange der Server nichts schickt (Beispielmodus). Muss zu home.hints in app/settings.py passen.
const HINT_DEF = { wallbox: true, window: true, battery: true, price: true, snow: true, car: true, fishing: true, riding: true, window_min: 10, price_h: 2, ride_temp: 10, idle_max: 3, idle_wasch: true, idle_spuel: true, idle_auto: true, idle_band: true, idle_inlist: true };
export const hintCfg = (S) => ({ ...HINT_DEF, ...(homeData(S)?.hints || {}) });

/** Liste der Hinweise: {level: 'warn'|'info'|'good', icon, text, sub, href}. */
export function hints(S, now = Date.now()) {
  const D = homeData(S) || {};
  const C = hintCfg(S);
  const out = [];
  const roomName = (slug) => (D.rooms || []).find((r) => r.slug === slug)?.name || '';
  // 0. Wallbox antwortet nicht: dann lädt sie im Failsafe ohne Lastmanagement und ihre Leistung fehlt im Energiefluss.
  //    Erst nach ein paar Minuten melden, damit ein kurzer Aussetzer oder ein Neustart keinen Alarm auslöst.
  const wbOff = S.wallbox?.offline_since;
  if (C.wallbox && wbOff != null) {
    const t = Date.parse(wbOff);
    const mins = Number.isFinite(t) ? (now - t) / 60e3 : Infinity;
    if (mins >= WALLBOX_OFF_MIN) {
      out.push({ level: 'warn', icon: 'car', href: '#/auto', text: 'Wallbox antwortet nicht',
        sub: `${Number.isFinite(t) ? `seit ${dayWord(t) === 'heute' ? '' : `${dayWord(t)} `}${hm(t)} Uhr · ` : ''}Lastmanagement wirkt nicht, Ladeleistung fehlt im Energiefluss` });
    }
  }
  // 1. Fenster offen, während der Raum heizt (oder draußen kalt ist und die Wärmepumpe heizt)
  const cold = (S.heatpump?.outdoor_temp ?? 99) < 15;
  const hpHeats = /heiz|heat/i.test(String(S.heatpump?.activity || ''));
  (C.window ? D.contacts || [] : []).filter((c) => c.type === 'window' && c.open).forEach((c) => {
    const room = (D.rooms || []).find((r) => r.slug === c.room);
    const mins = c.since ? Math.round((now - Date.parse(c.since)) / 60e3) : null;
    if (mins != null && mins < C.window_min) return;
    if (!(room?.heating || (cold && hpHeats))) return;
    out.push({ level: 'warn', icon: 'window', href: `#/raum/${c.room}`,
      text: `${c.name || 'Fenster'} offen${room?.heating ? ', Heizung läuft' : ''}`,
      sub: `${roomName(c.room)}${mins != null ? ` · seit ${mins >= 120 ? `${Math.round(mins / 60)} h` : `${mins} min`}` : ''}${S.heatpump?.outdoor_temp != null ? ` · draußen ${fmt(S.heatpump.outdoor_temp, 0)} °C` : ''}` });
  });
  // 2. Termine mit Stichwort (Müllabfuhr und eigene Regeln aus den Einstellungen)
  out.push(...calendarHints(D, now));
  // 3. Schwache Batterien
  const low = (D.batteries || []).filter((b) => b.pct <= (D.battery_low ?? 20)).sort((a, b) => a.pct - b.pct);
  if (C.battery && low.length) out.push({ level: 'warn', icon: 'bat', href: '#/liste/batterien', text: `${low.length} Batterie${low.length === 1 ? '' : 'n'} schwach`, sub: low.slice(0, 3).map((b) => `${b.name} ${b.pct} %`).join(' · ') + (low.length > 3 ? ' …' : '') });
  // 3. Strom wird bald teuer (in den nächsten Stunden ein Abschnitt im oberen Drittel des Tages, jetzt noch nicht)
  const slots = priceSlots(S);
  const day = (S.price?.today || []).slice().sort((a, b) => a - b);
  if (C.price && day.length >= 8 && S.price?.now != null) {
    const hi = day[Math.floor((day.length * 2) / 3)];
    const nowHigh = S.price.now >= hi;
    const soon = slots.find((s) => s.t > now && s.t < now + C.price_h * H && s.ct >= hi);
    if (!nowHigh && soon) {
      let end = soon.end;
      for (const s of slots) if (s.t >= soon.t && s.t === end && s.ct >= hi) end = s.end;
      const peak = Math.max(...slots.filter((s) => s.t >= soon.t && s.end <= end).map((s) => s.ct));
      out.push({ level: 'info', icon: 'bolt', href: '#/uebersicht', text: `Strom wird ab ${hm(soon.t)} teuer`, sub: `bis ${hm(end)}, bis zu ${fmt(peak, 1)} ct/kWh · jetzt ${fmt(S.price.now, 1)} ct` });
    } else if (nowHigh) {
      const next = slots.find((s) => s.t > now && s.ct < hi);
      out.push({ level: 'info', icon: 'bolt', href: '#/uebersicht', text: `Strom ist gerade teuer (${fmt(S.price.now, 1)} ct/kWh)`, sub: next ? `günstiger ab ${hm(next.t)}` : 'heute bleibt es teuer' });
    }
  }
  // Schnee auf den Modulen, jetzt oder in den nächsten zwei Tagen (geschätzt in app/pv_forecast.py)
  const pf = C.snow ? S.pv_forecast : null;
  const at = (t) => `${dayWord(t)} ${hm(t)}`;
  if (pf?.snow) out.push({ level: 'info', icon: 'sun', href: '#/uebersicht', text: 'Schnee auf den Modulen', sub: `Ertrag voraussichtlich gering${pf.snow_until ? ` · frei etwa ab ${at(pf.snow_until)}` : ''}` });
  else if (pf?.snow_from) out.push({ level: 'info', icon: 'sun', href: '#/uebersicht', text: 'Schnee auf den Modulen erwartet', sub: `etwa ab ${at(pf.snow_from)} · morgen ${fmt(S.energy?.pv_forecast_tomorrow, 1)} statt ${fmt(pf.plain_tomorrow, 1)} kWh` });
  // 4. Auto nicht eingesteckt, obwohl bald ein günstiges Ladefenster kommt
  const need = carNeed(S);
  if (C.car && S.car?.limit > 0 && S.car.limit < S.car.target_soc) out.push({ level: 'info', icon: 'car', href: '#/auto', text: `Auto lädt nur bis ${fmt(S.car.limit, 0)} %`, sub: `im Auto eingestellt · dein Ladeziel ist ${fmt(S.car.target_soc, 0)} %` });
  if (C.car && S.wallbox?.plugged === false && !S.car?.charging && need && need.kwh >= 3) {
    const w = bestWindow(S, need.h, need.kwh, need.until, now);
    if (w && w.start - now < 12 * H) out.push({ level: 'info', icon: 'plug', href: '#/auto', text: 'Auto nicht eingesteckt', sub: `günstig laden ${w.isNow ? 'jetzt' : `${dayWord(w.start)} ab ${hm(w.start)}`} · Ø ${fmt(w.ct, 1)} ct/kWh · ${fmt(need.kwh, 0)} kWh fehlen` });
  }
  // 5. Draußen: Angeln und Motorrad, zuletzt, weil nichts zu tun ist
  if (C.fishing) out.push(fishing(S, now));
  if (C.riding) out.push(riding(S, C.ride_temp, now));
  return out.filter(Boolean);
}

/** Fuß der Karte auf der Seite Energie: Prognose und Schalter „Wetter einbeziehen“. */
function pvRow(S, U) {
  const pf = S.pv_forecast;
  if (!pf?.ready) return '';
  const on = U.pvDraft ?? pf.adjust;
  const err = U.pvErr || (on ? pf.error : '');
  const sub = err ? esc(err) : on && pf.active ? `aus Wettervorhersage und Schnee, gelernt aus ${pf.days} Tagen` : on ? 'wird berechnet' : 'ohne Wetterdaten der App';
  return `<div style="flex:none;display:flex;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:10px"><div class="pl-t"><b>Solarprognose: heute ${fmt(S.energy?.pv_forecast_today, 1)} · morgen ${fmt(S.energy?.pv_forecast_tomorrow, 1)} kWh</b><span class="k">${sub}</span></div>
<button type="button" class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="Wetter und Schnee in die Solarprognose einbeziehen" data-act="pvadj:${on ? 0 : 1}"${U.wsOpen && !U.pvBusy ? '' : ' disabled'} style="margin-left:auto"></button></div>`;
}

/** Schalter der Solarprognose. */
export async function pvAdjust(ui, on, draw) {
  ui.pvDraft = on; ui.pvBusy = true; ui.pvErr = ''; draw();
  try {
    const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pv_forecast: { adjust: on } }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    ui.pvErr = String(e.message || e);
  }
  ui.pvBusy = false;
  setTimeout(() => { delete ui.pvDraft; draw(); }, 2000);
  draw();
}

export const hintIcon = (h, size) => svg(I[h.icon] || I.bolt, size);

export function hinweiseCard(S, ctx = {}, U = null) {
  const list = hints(S);
  const body = list.length
    ? list.map((h) => `<a class="pl-hint ${h.level}" href="${esc(h.href || '#')}"><span class="pl-i">${svg(I[h.icon] || I.bolt)}</span><span class="pl-t"><b>${esc(h.text)}</b>${h.sub ? `<span class="k">${esc(h.sub)}</span>` : ''}</span><svg class="pl-go" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></a>`).join('')
    : `<div class="pl-empty">${svg(I.ok, 26)}<b>Alles in Ordnung</b><span class="k">Gerade gibt es nichts, worum du dich kümmern musst.</span></div>`;
  return `<section class="card pl-card" style="flex:1 1 0;min-height:0;display:flex;flex-direction:column;gap:10px">
<div style="display:flex;align-items:center;gap:10px"><span class="lbl">Hinweise</span>${list.length ? `<span class="pill" style="background:rgba(245,183,59,.16);color:#F5B73B">${list.length}</span>` : ''}</div>
<div class="pl-list">${body}</div>${U ? pvRow(S, U) : ''}
</section>`;
}
