import { esc, fmt } from './util.js';
import { ico, card } from './start.js';
import { zMin, zMax, zNum } from './ziel.js';

// Sonnenautomatik der Rollos-Seite: alle Rollos nach Sonnenhöhe öffnen und schließen.
// Die Automatik läuft im Server; hier werden nur die Einstellungen angezeigt und geändert.

const COMPASS = ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'];
const dir = (az) => (az == null ? '' : COMPASS[Math.round(az / 45) % 8]);
const num = (v) => fmt(v, 1);

function when(ts) {
  if (!ts) return 'noch nie';
  const d = new Date(ts * 1000), now = new Date();
  const hm = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return days === 0 ? `heute ${hm}` : days === 1 ? `gestern ${hm}` : `${d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })} ${hm}`;
}

function gauge(s) {
  const lo = -15, hi = 45, p = (v) => `${Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100))}%`;
  const sun = s.sun;
  return `<div class="so-g"><div class="so-gt"><i class="z" style="left:0;width:${p(s.close_elevation)}"></i><i class="o" style="left:${p(s.open_elevation)};right:0"></i>
<span class="so-m" style="left:${p(s.close_elevation)}" title="Schließen"></span><span class="so-m" style="left:${p(s.open_elevation)}" title="Öffnen"></span>${sun ? `<b class="so-s" style="left:${p(sun.elevation)}">${ico('sun', 14)}</b>` : ''}</div>
<div class="so-gl"><span>Zu · unter ${num(s.close_elevation)}°</span><span>0°</span><span>Auf · ab ${num(s.open_elevation)}°</span></div></div>`;
}

function stepper(key, v, label, min, max, z) {
  return `<div class="rm-row"><span class="rm-rl">${label}</span><span class="rm-step"><button class="nav3d" data-act="sun:${key}" data-dir="-1" aria-label="${esc(label)} senken" ${v <= min ? 'disabled' : ''}>−</button><b ${zNum(z)}>${num(v)}<span class="rm-unit">°</span></b><button class="nav3d" data-act="sun:${key}" data-dir="1" aria-label="${esc(label)} erhöhen" ${v >= max ? 'disabled' : ''}>+</button></span></div>`;
}

const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const today = () => (new Date().getDay() + 6) % 7;   // Montag = 0, wie im Server
/** Wochentage als Reihe: Tippen schaltet den Tag. Mit withTime steht darunter die früheste Uhrzeit des Tages. */
function dayRow(s, op, withTime) {
  const days = new Set(s[`${op}_days`] || []);
  const cols = DAYS.map((n, i) => {
    const on = days.has(i);
    const t = (s.open_times || {})[String(i)] ?? s.open_not_before ?? '';
    return `<div class="so-d${on ? '' : ' off'}"><button class="so-dc${on ? ' on' : ''}${i === today() ? ' today' : ''}" aria-pressed="${on}" aria-label="${n} ${op === 'open' ? 'öffnen' : 'schließen'}" data-act="sun:${op}day" data-d="${i}">${n}</button>${withTime ? `<input class="so-dt" lang="de-DE" type="time" value="${esc(t)}" data-suntime="open_time" data-day="${i}" aria-label="${n} nicht öffnen vor" ${on ? '' : 'disabled'}>` : ''}</div>`;
  }).join('');
  return `<div class="so-days">${cols}</div>`;
}

const block = (op, title, on, body) => `<div class="rm-auto so-blk"><div class="rm-row"><span class="rm-rl" style="font-weight:600">${title} automatisch</span><button class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${title} automatisch" data-act="sun:${op}_enabled" data-val="${on ? 0 : 1}"></button></div><div class="rm-auto${on ? '' : ' dim'}">${body}</div></div>`;

/** Karte „Sonnenautomatik“. Öffnen und Schließen sind getrennt schaltbar. */
export function sonneCard(D, ui) {
  const s = D.sun_blinds;
  if (!s) return '';
  const sun = s.sun;
  const err = ui?.sunErr && Date.now() - ui.sunErr.at < 8000 ? `<div class="rm-err" role="alert">${esc(ui.sunErr.text)}</div>` : s.error ? `<div class="rm-err">${esc(s.error)}</div>` : '';
  const live = sun
    ? `<div class="so-live"><span class="rm-bi" style="width:38px;height:38px">${ico('sun', 20)}</span><span><b class="num" style="font-size:24px">${num(sun.elevation)}°</b><span class="k" style="display:block">Sonnenhöhe${sun.azimuth != null ? ` · ${dir(sun.azimuth)} ${sun.azimuth}°` : ''} · ${sun.rising ? 'steigt' : 'sinkt'}</span></span></div>`
    : '<div class="k">Sonnenstand nicht verfügbar (sun.sun)</div>';
  const on = s.open_on || s.close_on;
  let msg = 'Automatik ist aus';
  if (on && !sun) msg = 'Wartet auf den Sonnenstand';
  else if (on) {
    const td = today();
    if (sun.rising) msg = !s.open_on ? 'Öffnen ist aus' : !(s.open_days || []).includes(td) ? `Öffnen ist heute (${DAYS[td]}) aus` : s.open_now ? 'Öffnen-Bedingung erfüllt: Rollos sind offen oder wurden geöffnet' : `Öffnet ab ${num(s.open_elevation)}° Sonnenhöhe${s.open_not_before ? `, nicht vor ${s.open_not_before} Uhr` : ''}`;
    else msg = !s.close_on ? 'Schließen ist aus' : !(s.close_days || []).includes(td) ? `Schließen ist heute (${DAYS[td]}) aus` : s.close_now ? 'Schließen-Bedingung erfüllt: Rollos sind zu oder wurden geschlossen' : `Schließt unter ${num(s.close_elevation)}° Sonnenhöhe`;
  }
  const last = s.last || {};
  const lastLine = `<div class="k" style="font-size:11.5px">Zuletzt geöffnet: ${when(last.open?.at)}${last.open ? ` (${last.open.count})` : ''}<br>Zuletzt geschlossen: ${when(last.close?.at)}${last.close ? ` (${last.close.count})` : ''}</div>`;
  const roomName = (slug) => (D.rooms || []).find((r) => r.slug === slug)?.name || '';
  const full = (c) => [roomName(c.room), c.name].filter(Boolean).join(' · ');   // viele Rollos heißen gleich, erst der Raum unterscheidet sie
  const covers = D.covers.filter((c) => !c.group).sort((a, b) => full(a).localeCompare(full(b), 'de'));
  const exO = new Set(s.exclude_open || s.exclude || []), exC = new Set(s.exclude_close || s.exclude || []);
  const nEx = new Set([...exO, ...exC]).size;
  const sw = (on, id, act, name, what) => `<button class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(name)} ${what}" data-act="sun:${act}" data-id="${esc(id)}"></button>`;
  const exList = ui?.sunEx
    ? `<div class="so-ex"><div class="so-exr k" style="font-size:11px"><span></span><span style="display:flex;gap:14px"><span style="width:56px;text-align:center">Öffnen</span><span style="width:56px;text-align:center">Schließen</span></span></div>${covers.map((c) => `<div class="so-exr"><span><b style="font-weight:600">${esc(roomName(c.room) || c.name)}</b>${roomName(c.room) ? `<span class="k" style="margin-left:6px;font-size:11.5px">${esc(c.name)}</span>` : ''}</span><span style="display:flex;gap:14px;width:126px;justify-content:space-around">${sw(!exO.has(c.id), c.id, 'exclo', full(c), 'beim Öffnen mitmachen')}${sw(!exC.has(c.id), c.id, 'exclc', full(c), 'beim Schließen mitmachen')}</span></div>`).join('')}</div>`
    : '';
  const open = covers.some((c) => c.pos < 100), shut = covers.some((c) => c.pos > 0);
  return card('rm-card', `<div class="rm-h"><span class="rm-hi">${ico('sun', 18)}</span><span class="lbl" style="font-size:12px">Sonnenautomatik</span></div>
${live}${gauge(s)}
<div class="k so-msg">${esc(msg)}</div>
${block('open', 'Öffnen', s.open_on, `${stepper('open_elevation', s.open_elevation, 'Ab Sonnenhöhe', -10, 30, s.open_on ? zMin(sun?.elevation, s.open_elevation) : null)}
<div class="k" style="font-size:11px;margin-bottom:-4px">An diesen Tagen, nicht vor (leer = keine Grenze)</div>${dayRow(s, 'open', true)}`)}
${block('close', 'Schließen', s.close_on, `${stepper('close_elevation', s.close_elevation, 'Unter Sonnenhöhe', -20, 20, s.close_on ? zMax(sun?.elevation, s.close_elevation) : null)}
<div class="k" style="font-size:11px;margin-bottom:-4px">An diesen Tagen</div>${dayRow(s, 'close', false)}`)}
<div class="so-btns"><button class="nav3d" data-act="lst:all" data-do="allopen" ${open ? '' : 'disabled'}>Jetzt alle öffnen</button><button class="nav3d" data-act="lst:all" data-do="allclose" ${shut ? '' : 'disabled'}>Jetzt alle schließen</button></div>
<button class="nav3d so-exb" data-act="sun:exlist" aria-expanded="${!!ui?.sunEx}">Ausnahmen${nEx ? ` (${nEx})` : ''} ${ui?.sunEx ? '▴' : '▾'}</button>${exList}
${lastLine}${err}`, 'display:flex;flex-direction:column;gap:9px;padding:12px 16px;overflow-y:auto');
}

/** Einstellung ändern: sofort in der Anzeige, dann speichern. Bei einem Fehler zurück auf den alten Stand. */
export function sonneAction(ui, D, key, ds, draw) {
  const s = D.sun_blinds;
  if (!s) return;
  if (key === 'exlist') { ui.sunEx = !ui.sunEx; return; }
  const before = JSON.parse(JSON.stringify(s));
  let value;
  if (key === 'open_enabled' || key === 'close_enabled') { value = ds.val === '1'; s[key.replace('_enabled', '_on')] = value; }
  else if (key === 'exclo' || key === 'exclc') {
    const k = key === 'exclo' ? 'exclude_open' : 'exclude_close';
    const set = new Set(s[k] || s.exclude || []);
    if (set.has(ds.id)) set.delete(ds.id); else set.add(ds.id);
    value = [...set].sort();
    key = k;
  } else if (key === 'openday' || key === 'closeday') {
    const k = key === 'openday' ? 'open_days' : 'close_days';
    const set = new Set(s[k] || []);
    const d = Number(ds.d);
    if (set.has(d)) set.delete(d); else set.add(d);
    value = [...set].sort();
    key = k;
  } else if (key === 'open_time') {
    value = { ...(s.open_times || {}), [String(Number(ds.day))]: ds.val };
    key = 'open_times';
  } else if (ds.dir) {
    const lim = key === 'open_elevation' ? [-10, 30] : [-20, 20];
    value = Math.max(lim[0], Math.min(lim[1], s[key] + Number(ds.dir)));
  } else value = ds.val;
  s[key] = value;
  if (D.demo) return;
  ui.sunErr = null;
  fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sun_blinds: { [key]: value } }) })
    .then(async (r) => { if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`); } })
    .catch((e) => { Object.assign(s, before); ui.sunErr = { text: String(e.message || e), at: Date.now() }; setTimeout(draw, 8100); draw(); });
}
