// Hinweise für draußen: wann sich Angeln lohnt (Luftdruck) und wann Motorradwetter ist. Rechnet mit S.weather (app/weather.py).
import { fmt } from './util.js';

const H = 3600e3;
const MIN_H = { fish: 2, calm: 3, ride: 2 };   // kürzere Zeiträume lohnen den Weg nicht
const FISH_GUST = 60, RIDE_GUST = 55;          // Böen in km/h
const DRY_P = 30;                              // bis zu dieser Regenwahrscheinlichkeit gilt es als trocken

const wet = (h) => h.mm >= 0.05 || h.p > DRY_P;
const storm = (h) => /lightning|hail/.test(h.c || '');

/** Änderung des Luftdrucks um eine Stunde herum, in hPa je 3 Stunden (gleiches Maß wie auf der Wetterseite). */
export function pressChange(hours, i) {
  const a = Math.max(0, i - 2), b = Math.min(hours.length - 1, i + 2);
  if (b === a || hours[a].hp == null || hours[b].hp == null) return null;
  return ((hours[b].hp - hours[a].hp) * 3 * H) / (hours[b].t - hours[a].t);
}

/** Zusammenhängende Stunden, für die ok(Stunde, Index) gilt: [{t, end, rows}]. */
function runs(hours, ok, min, now) {
  const out = [];
  let cur = null;
  hours.forEach((h, i) => {
    if (h.t + H <= now) return;
    if (!ok(h, i)) { cur = null; return; }
    if (cur && cur.end === h.t) { cur.end += H; cur.rows.push(h); } else { cur = { t: h.t, end: h.t + H, rows: [h] }; out.push(cur); }
  });
  return out.filter((r) => r.end - Math.max(r.t, now) >= min * H);
}

const day = (ms, now) => {
  const d = new Date(ms), t = new Date(now);
  const n = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
  return n === 0 ? 'heute' : n === 1 ? 'morgen' : d.toLocaleDateString('de-DE', { weekday: 'long' });
};
const span = (r, now) => (r.t <= now ? `jetzt bis ${new Date(r.end).getHours()} Uhr` : `${day(r.t, now)} ${new Date(r.t).getHours()} bis ${new Date(r.end).getHours()} Uhr`);
/** Der erste Zeitraum an einem späteren Tag. */
const later = (list, now) => list.find((x) => day(x.t, now) !== day(list[0].t, now));
const top = (rows, k) => Math.max(...rows.map((h) => h[k] ?? 0));

/** Der erste gute Zeitraum am Wasser. Faustregel: Langsam fallender Druck ist am besten, gleichbleibender ordentlich,
 *  steigender oder stark fallender schlecht. Nur bei Tageslicht, ohne kräftigen Regen, Sturm und Gewitter. */
export function fishing(S, now = Date.now()) {
  const hours = S.weather?.hours || [];
  const d = hours.map((_, i) => pressChange(hours, i));
  const out = (h) => !h.dark && h.mm < 1 && (h.g ?? 0) <= FISH_GUST && !storm(h);
  const falls = (i) => d[i] != null && d[i] <= -1 && d[i] > -3;
  const good = runs(hours, (h, i) => out(h) && falls(i), MIN_H.fish, now), best = good[0];
  const r = best || runs(hours, (h, i) => out(h) && d[i] != null && Math.abs(d[i]) < 1, MIN_H.calm, now)[0];
  if (!r) return null;
  const next = best && later(good, now);
  const hp = r.rows.at(-1).hp;
  return { level: 'good', icon: 'fish', href: '#/wetter', text: `${best ? 'Gutes' : 'Ordentliches'} Angelwetter ${span(r, now)}`,
    sub: `Luftdruck ${best ? 'fällt langsam auf' : 'gleichbleibend bei'} ${Math.round(hp)} hPa${next ? ` · auch ${span(next, now)}` : ''} · ${fmt(top(r.rows, 'temp'), 0)} °C${r.rows[0].g != null ? ` · Böen ${fmt(top(r.rows, 'g'), 0)} km/h` : ''}` };
}

/** Motorradwetter: Sonne, trocken (auch in der Stunde davor, sonst ist die Straße nass), warm genug und kein starker Wind.
 *  Die Stundenwerte reichen zwei Tage weit, danach zählen die Tageswerte. */
export function riding(S, minTemp = 10, now = Date.now()) {
  const W = S.weather || {}, hours = W.hours || [];
  const sunny = (c) => c === 'sunny' || c === 'partlycloudy';
  const list = runs(hours, (h, i) => !h.dark && sunny(h.c) && !wet(h) && !(i && wet(hours[i - 1])) && h.temp >= minTemp && (h.g ?? 0) <= RIDE_GUST, MIN_H.ride, now);
  const r = list[0];
  if (r) {
    const next = later(list, now);
    return { level: 'good', icon: 'moto', href: '#/wetter', text: `Motorradwetter ${span(r, now)}`,
      sub: `sonnig und trocken · bis ${fmt(top(r.rows, 'temp'), 0)} °C${next ? ` · auch ${span(next, now)}` : ''}` };
  }
  const end = hours.length ? hours.at(-1).t : now;
  const d = (W.days || []).find((x) => x.d > now && x.d + 15 * H > end && sunny(x.c) && x.mm < 0.2 && x.p <= DRY_P && x.max >= minTemp && (x.g ?? 0) <= RIDE_GUST && x.sure !== 'unsicher');
  return d ? { level: 'good', icon: 'moto', href: '#/wetter', text: `Motorradwetter am ${new Date(d.d).toLocaleDateString('de-DE', { weekday: 'long' })}`, sub: `voraussichtlich sonnig und trocken · bis ${fmt(d.max, 0)} °C` } : null;
}
