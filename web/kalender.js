import { layoutFor, gridHtml } from './layout.js';
// Termine: kleine Karte für die Startseite und die Kalenderseite (Monatsansicht mit Tagesliste).
// Die Termine liefert der Server als D.calendar: {title, start, end, all_day, cal, place}. Datum ohne Uhrzeit = ganztägig.
import { esc } from './util.js';
import { innerGrid } from './inner.js';

const COLORS = ['#5AA9FF', '#F5B73B', '#3DD68C', '#E86AB5', '#9B7BFF', '#2EC4D6', '#FF8A5B', '#A3B1C6'];
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return iso(d); };
const color = (ev) => COLORS[(ev.cal || 0) % COLORS.length];

/** Alle Kalendertage, an denen ein Termin liegt (mehrtägige ganztägige über alle Tage, höchstens 31). */
function days(ev) {
  if (ev.all_day) {
    const first = ev.start.slice(0, 10);
    const last = addDays(ev.end.slice(0, 10), -1);
    const out = [first];
    for (let d = first; d < last && out.length < 31;) { d = addDays(d, 1); out.push(d); }
    return out;
  }
  return [iso(new Date(ev.start))];
}

function timeText(ev) {
  if (ev.all_day) return 'ganztägig';
  const f = (s) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(new Date(s));
  return `${f(ev.start)}${ev.end && ev.end !== ev.start ? `–${f(ev.end)}` : ''}`;
}

function dayLabel(day, today) {
  if (day === today) return 'Heute';
  if (day === addDays(today, 1)) return 'Morgen';
  const d = parseDay(day);
  return `${WD[d.getDay()]} ${d.getDate()}.`;
}

/** Nächste Termine ab jetzt, je Termin ab seinem ersten noch offenen Tag. */
function upcoming(D) {
  const now = new Date();
  const today = iso(now);
  const out = [];
  (D.calendar || []).forEach((ev) => {
    const ds = days(ev);
    const day = ds.find((x) => x >= today);
    if (!day) return;
    if (!ev.all_day && day === today && new Date(ev.end) < now) return; // heute schon vorbei
    out.push({ ev, day });
  });
  out.sort((a, b) => a.day.localeCompare(b.day) || (b.ev.all_day - a.ev.all_day) || a.ev.start.localeCompare(b.ev.start));
  return { today, list: out };
}

/** Karte für die Startseite. Ein Klick öffnet die Kalenderseite. */
export function kalenderCard(D, ctx, card) {
  const n = Math.max(1, Math.floor((ctx.h - 54) / 37));
  const { today, list } = upcoming(D);
  const rows = list.slice(0, n).map(({ ev, day }) => `<div class="st-ev"><span class="st-evd" style="--c:${color(ev)}">${esc(dayLabel(day, today))}</span><span class="st-evt"><b>${esc(ev.title)}</b><span class="k">${esc(timeText(ev))}</span></span></div>`).join('');
  const kopf = '<span class="lbl">Termine</span>';
  const liste = `<div class="st-evs">${rows || '<span class="k">Keine Termine</span>'}</div>`;
  const link = '<a class="st-maplink" href="#/kalender" aria-label="Kalender öffnen"></a>';
  const own = innerGrid('start.kalender', { kopf, liste }, ctx);
  if (own) return card('st-custom', `${own}${link}`, 'display:flex;flex-direction:column;padding:10px 14px;position:relative');
  return card('st-cal', `${kopf}${liste}${link}`,
    'display:flex;flex-direction:column;gap:6px;padding:10px 14px;position:relative');
}

/** Kalenderseite: Monatsraster links, Termine des gewählten Tages rechts. */
export function kalenderHtml(D, ui, profile = 'tablet') {
  const todayD = new Date();
  const today = iso(todayD);
  const month = ui.calMonth || today.slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7)); // Montag der ersten Woche
  const byDay = {};
  (D.calendar || []).forEach((ev) => days(ev).forEach((d) => { (byDay[d] ||= []).push(ev); }));
  Object.values(byDay).forEach((l) => l.sort((a, b) => (b.all_day - a.all_day) || a.start.localeCompare(b.start)));
  const sel = ui.calDay && ui.calDay.slice(0, 7) === month ? ui.calDay : (month === today.slice(0, 7) ? today : `${month}-01`);

  const heads = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((w) => `<span class="st-ch">${w}</span>`).join('');
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start); d.setDate(start.getDate() + i);
    const key = iso(d);
    const evs = byDay[key] || [];
    const chips = evs.slice(0, 3).map((ev) => `<span class="st-cc" style="--c:${color(ev)}">${esc(ev.title)}</span>`).join('');
    const more = evs.length > 3 ? `<span class="k st-cm">+${evs.length - 3}</span>` : '';
    cells.push(`<button class="st-cd${d.getMonth() === m - 1 ? '' : ' off'}${key === today ? ' today' : ''}${key === sel ? ' sel' : ''}" data-act="cal:d${key}"><b>${d.getDate()}</b>${chips}${more}</button>`);
  }
  const prevOk = month > today.slice(0, 7);
  const lastMonth = iso(new Date(todayD.getTime() + 62 * 864e5)).slice(0, 7);
  const nextOk = month < lastMonth;
  const nav = (act, label, ok, path) => `<button class="nav3d st-cn" data-act="cal:${act}" aria-label="${label}" ${ok ? '' : 'disabled'}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg></button>`;

  const dayEvs = byDay[sel] || [];
  const sd = parseDay(sel);
  const list = dayEvs.map((ev) => `<div class="st-t" style="--c:${color(ev)}"><i class="st-kd" style="background:${color(ev)}"></i><span class="st-tt"><b>${esc(ev.title)}</b><span class="k">${esc(timeText(ev))}${ev.place ? ` · ${esc(ev.place)}` : ''}</span></span></div>`).join('');
  const legend = (D.calendar_names || []).map((n, i) => `<span class="k st-cl"><i class="st-kd" style="background:${COLORS[i % COLORS.length]}"></i>${esc(n)}</span>`).join('');
  const back = '<a class="nav3d" href="#/start" style="height:36px;padding:0 12px 0 8px;border-radius:12px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Start</a>';
  const phone = profile === 'phone';
  const head = `<div class="st-lhead" style="display:flex;align-items:center;gap:12px;flex:none">${back}<b style="font-size:20px">Kalender</b>${D.demo ? '<span class="k" style="opacity:.7">· Beispieldaten</span>' : ''}<span style="margin-left:auto;display:flex;align-items:center;gap:8px">${legend}</span></div>`;
  const parts = {
    monat: `<section class="card st-calm" style="flex:2.3 1 0;min-width:0;display:flex;flex-direction:column;gap:8px;padding:12px 14px"><div style="display:flex;align-items:center;gap:8px">${nav('prev', 'Vorheriger Monat', prevOk, 'M15 18l-6-6 6-6')}<b style="font-size:16px;min-width:140px;text-align:center">${MONTHS[m - 1]} ${y}</b>${nav('next', 'Nächster Monat', nextOk, 'M9 18l6-6-6-6')}<button class="nav3d" data-act="cal:today" style="height:36px;padding:0 12px;border-radius:12px;margin-left:auto">Heute</button></div><div class="st-cg">${heads}${cells.join('')}</div></section>`,
    tag: `<section class="card st-lcol" style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px"><div style="display:flex;align-items:center;gap:8px"><span class="lbl">${WD[sd.getDay()]}, ${sd.getDate()}. ${MONTHS[sd.getMonth()]}</span><span class="pill" style="background:var(--tile)">${dayEvs.length}</span></div><div class="st-tiles" style="grid-template-columns:1fr">${list || '<span class="k">Keine Termine</span>'}</div></section>`,
  };
  const grid = gridHtml(profile, layoutFor(profile, 'kalender'), (id) => parts[id] || '', { inner: true });
  return `<main class="st-lmain" style="flex:${phone ? '0 0 auto' : '1'};display:flex;flex-direction:column;gap:${phone ? 12 : 14}px;padding:${phone ? 12 : 14}px;min-height:0">${head}${grid}</main>`;
}

export function calAction(ui, id) {
  const today = iso(new Date());
  const month = ui.calMonth || today.slice(0, 7);
  const shift = (n) => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  if (id === 'prev') { ui.calMonth = shift(-1); ui.calDay = null; }
  else if (id === 'next') { ui.calMonth = shift(1); ui.calDay = null; }
  else if (id === 'today') { ui.calMonth = today.slice(0, 7); ui.calDay = today; }
  else if (id.startsWith('d')) { ui.calDay = id.slice(1); ui.calMonth = ui.calDay.slice(0, 7); }
}
