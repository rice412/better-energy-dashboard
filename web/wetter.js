// Wetter: Karte für die Startseite und die Seite #/wetter. Der Server (app/weather.py) mischt die Quellen zu S.weather.
import { esc, fmt, snAttr } from './util.js';
import { gridHtml, layoutFor } from './layout.js';
import { helpBtn } from './hilfe.js';
import { WX } from './eigene.js';

const svg = (d, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const TONE = { sunny: '#F5B73B', partlycloudy: '#F5B73B', 'clear-night': '#A9B8FF', cloudy: '#A3B1C6', fog: '#A3B1C6', lightning: '#F5B73B', 'lightning-rainy': '#F5B73B' };
const icon = (c, size) => `<span class="wx-i" style="color:${TONE[c] || '#5AA9FF'}">${svg((WX[c] || WX.cloudy)[1], size)}</span>`;
const text = (c) => (WX[c] || [c || '–'])[0];
const deg = (v, d = 0) => (v == null ? '–' : `${fmt(v, d).replace(/^-(0(,0)?)$/, '$1')}°`);
const day = (ms, i) => (i === 0 ? 'Heute' : i === 1 ? 'Morgen' : new Date(ms).toLocaleDateString('de-DE', { weekday: 'long' }));
const short = (ms, i) => (i === 0 ? 'Heute' : new Date(ms).toLocaleDateString('de-DE', { weekday: 'short' }));
const hh = (ms) => String(new Date(ms).getHours()).padStart(2, '0');
const box = (inner, extra = '') => `<section class="card wx-card" style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:8px;${extra}">${inner}</section>`;
const empty = (S) => `<div class="wx-empty"><span class="k">${esc(S.weather?.error || (S.weather ? 'Vorhersage wird berechnet …' : 'In Home Assistant ist kein Wetter eingerichtet.'))}</span></div>`;

/** Wann es in den nächsten zwölf Stunden regnet, in einem Satz. */
function rainText(W) {
  const wet = (h) => h.p >= 50 && h.mm >= 0.05;
  const hrs = W.hours.slice(0, 13);
  if (!hrs.length) return '';
  const now = wet(hrs[0]);
  const next = hrs.find((h) => wet(h) !== now);
  if (now) return next ? `Niederschlag bis etwa ${hh(next.t)} Uhr` : 'Niederschlag in den nächsten Stunden';
  return next ? `Niederschlag ab etwa ${hh(next.t)} Uhr` : 'In den nächsten 12 Stunden meist trocken';
}

/** Startseite: jetzt und die nächsten Tage, so viele wie hineinpassen. Ein Tipp öffnet die Seite. */
export function wetterCard(S, ctx = {}) {
  const W = S.weather, link = '<a class="st-maplink" href="#/wetter" aria-label="Wetter öffnen"></a>';
  if (!W?.ready) return box(`<span class="lbl">Wetter</span>${empty(S)}${link}`, 'position:relative;padding:10px 14px');
  const w = ctx.w || 300, h = ctx.h || 160;
  const n = Math.max(3, Math.min(W.days.length, Math.floor((w - 28) / 62)));
  const big = h < 130 ? 26 : 34;
  const now = `<div class="wx-now">${icon(W.now.c, big + 6)}<b class="num" style="font-size:${big}px">${deg(W.now.temp, 1)}</b><span class="wx-t"><b>${esc(text(W.now.c))}</b><span class="k">${esc(rainText(W))}</span></span></div>`;
  const list = h < 120 ? '' : `<div class="wx-row">${W.days.slice(0, n).map((d, i) => `<div class="wx-d"><span class="k">${esc(short(d.d, i))}</span>${h < 170 ? '' : icon(d.c, 22)}<b class="num">${deg(d.max)}</b><span class="k num">${deg(d.min)}</span></div>`).join('')}</div>`;
  return box(`${now}${list}${link}`, 'position:relative;padding:10px 14px;justify-content:space-evenly');
}

function jetzt(S, ctx) {
  const W = S.weather, N = W.now, D = W.days[0];
  const row = (k, v) => `<div class="wx-kv"><span class="k">${k}</span><b class="num">${v}</b></div>`;
  const flat = (ctx.h || 300) < 240;
  return box(`<div class="wx-now big"${N.measured ? snAttr([W.sensor], 'Außentemperatur') : ''}>${icon(N.c, flat ? 48 : 64)}<span class="wx-t"><b class="num" style="font-size:${flat ? 36 : 46}px;line-height:1.05">${deg(N.temp, 1)}</b><span class="k">${esc(text(N.c))}${N.measured ? ' · gemessen' : ''}</span></span></div>
<b style="font-size:15px">${esc(rainText(W))}</b>
<div class="wx-kvs">${D ? row('Heute', `${deg(D.min)} bis ${deg(D.max)}`) : ''}${N.w != null ? row('Wind', `${fmt(N.w, 0)} km/h`) : ''}${N.g != null ? row('Böen', `${fmt(N.g, 0)} km/h`) : ''}${D ? row('Regen heute noch', `${fmt(D.mm, 1)} mm`) : ''}</div>`, flat ? '' : 'justify-content:space-between');
}

/** Temperaturkurve mit Spanne der Quellen, darunter Regenbalken mit eigener Zeile, damit es nur eine Skala je Bild gibt. */
function stunden(S, ctx) {
  const phone = (ctx.w || 800) < 500;
  const H = S.weather.hours.slice(0, phone ? 24 : 48);
  const w = Math.max(260, (ctx.w || 800) - 32), h = Math.max(150, (ctx.h || 300) - 62);
  const L = 12, R = 12, step = (w - L - R) / Math.max(1, H.length - 1);
  const rainH = Math.min(46, h * 0.2), t0 = 48, t1 = h - rainH - 40, r1 = h - 20;
  const lo = Math.min(...H.map((x) => x.lo)) - 0.5, hi = Math.max(...H.map((x) => x.hi)) + 0.5;
  const x = (i) => L + i * step, y = (v) => t1 - ((v - lo) / Math.max(1, hi - lo)) * (t1 - t0);
  const pts = (k) => H.map((p, i) => `${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`);
  const top = Math.max(2, ...H.map((p) => p.mm));
  const every = Math.max(1, Math.ceil(46 / step / 3)) * 3;
  let s = `<polygon points="${pts('hi').concat(pts('lo').reverse()).join(' ')}" fill="#F5B73B" opacity=".16"/><polyline points="${pts('temp').join(' ')}" fill="none" stroke="#F5B73B" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/><line x1="${L}" x2="${w - R}" y1="${r1}" y2="${r1}" stroke="var(--line)"/>`;
  H.forEach((p, i) => {
    if (p.mm >= 0.05) { const b = Math.max(3, (p.mm / top) * rainH); s += `<rect x="${(x(i) - step * 0.35).toFixed(1)}" y="${(r1 - b).toFixed(1)}" width="${(step * 0.7).toFixed(1)}" height="${b.toFixed(1)}" rx="2" fill="#5AA9FF"/>`; }
    if (i && new Date(p.t).getHours() === 0) s += `<line x1="${x(i)}" x2="${x(i)}" y1="0" y2="${r1}" stroke="var(--line)" stroke-dasharray="3 4"/>`;
    if (i % every || x(i) > w - 14) return;
    const cx = Math.max(16, x(i)), ic = (WX[p.c] || WX.cloudy)[1];
    s += `<g transform="translate(${cx - 10} 4) scale(.83)" fill="none" stroke="${TONE[p.c] || '#5AA9FF'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ic}"/></g>
<text x="${cx}" y="${y(p.temp) - 9}" text-anchor="middle" class="wx-tx b">${deg(p.temp)}</text><text x="${cx}" y="${h - 4}" text-anchor="middle" class="wx-tx">${i ? hh(p.t) : 'jetzt'}</text>`;
    if (p.p >= 20) s += `<text x="${cx}" y="${r1 - rainH - 6}" text-anchor="middle" class="wx-tx r">${p.p} %</text>`;
  });
  return box(`<div class="wx-h"><span class="lbl">Nächste ${H.length} Stunden</span><span class="wx-lg"><i style="background:#F5B73B"></i>Temperatur</span><span class="wx-lg"><i style="background:#F5B73B;opacity:.35"></i>${phone ? 'Spanne' : 'Spanne der Quellen'}</span><span class="wx-lg"><i style="background:#5AA9FF"></i>Regen</span></div>
<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Temperatur und Regen der nächsten ${H.length} Stunden">${s}</svg>`);
}

const SURE = { sicher: ['sicher', '#3DD68C'], mittel: ['recht sicher', '#F5B73B'], unsicher: ['unsicher', '#EF8A5B'] };
function tage(S) {
  const D = S.weather.days;
  const lo = Math.min(...D.map((d) => d.min)), hi = Math.max(...D.map((d) => d.max)), span = Math.max(1, hi - lo);
  const rows = D.map((d, i) => {
    const [t, c] = SURE[d.sure] || ['', ''];
    return `<div class="wx-day"><b>${esc(day(d.d, i))}</b>${icon(d.c, 24)}<span class="num wx-p">${d.p} %<small>${d.mm >= 0.1 ? `${fmt(d.mm, 1)} mm` : 'trocken'}</small></span><span class="num wx-mm">${deg(d.min)}</span><span class="wx-bar"><i style="left:${(((d.min - lo) / span) * 100).toFixed(1)}%;right:${(((hi - d.max) / span) * 100).toFixed(1)}%"></i></span><b class="num wx-mm">${deg(d.max)}</b><span class="wx-s" style="color:${c}">${t}</span></div>`;
  }).join('');
  return box(`<span class="lbl">Nächste Tage</span><div class="wx-days">${rows}</div>`);
}

function quellen(S, U) {
  const W = S.weather;
  const rows = (W.sources || []).map((q) => `<div class="wx-q${q.ok ? '' : ' off'}"><span>${esc(q.name)}</span><span class="wx-bar"><i style="left:0;right:${100 - (q.share || 0)}%"></i></span><span class="num k">${q.ok ? `${q.share} %` : 'fehlt'}</span><b class="num">${q.mae == null ? '–' : `±${fmt(q.mae, 1)}°`}</b></div>`).join('');
  const mix = W.mix != null ? `<div class="wx-q mix"><span>Unsere Mischung</span><span></span><span></span><b class="num">±${fmt(W.mix, 1)}°</b></div>` : '';
  const state = !W.sensor ? 'Ohne Außensensor zählen alle Quellen gleich.' : W.mix == null ? `Lernt noch: ${fmt(W.learn_h || 0, 0)} Stunden verglichen. Genauigkeit nach etwa zwei Tagen.` : `Geprüft an ${fmt(W.check_h, 0)} Stunden, jeweils einen Tag vorher.`;
  const busy = U.wsOpen && !U.wxBusy ? '' : ' disabled';
  const on = U.wxDraft ?? W.online;
  const opts = (W.sensors || []).map((s) => `<option value="${esc(s.id)}"${s.id === W.sensor ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  return box(`<div class="wx-h"><span class="lbl">Quellen</span>${helpBtn('wx-quellen', 'Quellen')}<span class="k" style="margin-left:auto">Gewicht · Abweichung</span></div>
<div class="wx-qs">${rows}${mix}<span class="k">${esc(U.wxErr || state)}</span>${!U.wxErr && W.error && W.ready ? `<span class="k" style="color:#F5B73B">${esc(W.error)}</span>` : ''}</div>
<div class="wx-set"><span>Mehr Wettermodelle${helpBtn('wx-online', 'Mehr Wettermodelle')}</span><button type="button" class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${!!on}" aria-label="Weitere Wettermodelle von Open-Meteo einbeziehen" data-act="wx:${on ? 0 : 1}"${busy}></button></div>
${opts ? `<div class="wx-set"><span>Außensensor${helpBtn('wx-sensor', 'Außensensor')}</span><select class="dv-sel" data-wxsensor aria-label="Außensensor, an dem die Vorhersage lernt"${busy}>${opts}</select></div>` : ''}
${W.online ? '<a class="k" href="https://open-meteo.com/" target="_blank" rel="noopener">Wetterdaten: Open-Meteo.com (CC BY 4.0)</a>' : ''}`);
}

export function wetterHtml(S, U, profile = 'tablet') {
  const phone = profile === 'phone', ok = S.weather?.ready;
  const back = '<a class="nav3d" href="#/start" style="height:36px;padding:0 12px 0 8px;border-radius:12px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>Start</a>';
  const n = (S.weather?.sources || []).filter((q) => q.ok).length;
  const head = `<div class="st-lhead" style="display:flex;align-items:center;gap:12px;flex:none;min-height:36px">${back}<b style="font-size:20px">Wetter</b>${ok ? `<span class="k">${n === 1 ? 'aus einer Quelle' : `gemischt aus ${n} Quellen`}</span>` : ''}</div>`;
  const parts = { jetzt, stunden, tage, quellen: (s) => quellen(s, U) };
  const grid = gridHtml(profile, layoutFor(profile, 'wetter'), (id, ctx) => (!parts[id] ? '' : id === 'quellen' ? (S.weather ? parts[id](S, ctx) : box(empty(S))) : ok ? parts[id](S, ctx) : box(empty(S))), { inner: true });
  return `<main class="st-lmain" style="flex:${phone ? '0 0 auto' : '1'};display:flex;flex-direction:column;gap:${phone ? 12 : 14}px;padding:${phone ? 12 : 14}px;min-height:0">${head}${grid}</main>`;
}

/** Schalter und Sensorauswahl speichern. Der neue Stand kommt über die Verbindung zurück. */
export async function weatherAction(ui, patch, draw) {
  if (patch.weather) ui.wxDraft = patch.weather.online;
  ui.wxBusy = true; ui.wxErr = ''; draw();
  try {
    const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    ui.wxErr = `Nicht gespeichert: ${e.message || e}`;
  }
  ui.wxBusy = false;
  setTimeout(() => { delete ui.wxDraft; draw(); }, 2000);
  draw();
}
