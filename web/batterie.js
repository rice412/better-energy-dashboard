// Energie · Batterie (Fahrplan, Ersparnis, gelernter Hausverbrauch) und Energie · Ladungen (Ladeprotokoll des Autos).
// Gerechnet wird auf dem Server (app/battery_plan.py, app/energy_log.py), hier wird nur gezeichnet.
import { esc, fmt } from './util.js';
import { priceColorer } from './preisopts.js';

const FRESH = 5 * 60e3, RETRY = 30e3;
const SRC = { bat: 'api/energy/battery', chg: 'api/energy/charges' };
const busy = {};

/** Daten für einen der beiden Reiter holen, wenn sie fehlen oder älter als fünf Minuten sind. */
export async function loadBattery(ui, draw, which, force = false) {
  const have = ui[which];
  if (busy[which] || (!force && have && Date.now() - have.at < (have.err ? RETRY : FRESH))) return;
  busy[which] = true;
  try {
    const r = await fetch(ui.api(SRC[which]));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
    ui[which] = { at: Date.now(), data: j };
  } catch (e) {
    // Vorhandene Werte stehen lassen, ein kurzer Aussetzer soll die Karten nicht leeren
    ui[which] = { at: Date.now(), data: have?.data, err: String(e.message || e) };
  }
  busy[which] = false;
  draw();
}

const pad2 = (n) => String(n).padStart(2, '0');
const hm = (ms) => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const isTomorrow = (ms) => { const t = new Date(); t.setDate(t.getDate() + 1); return dayKey(new Date(ms)) === dayKey(t); };
const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const monthName = (key) => MON[Number(key.slice(5)) - 1];
const prevMonth = (key) => { const [y, m] = key.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${pad2(m - 1)}`; };
const euro = (v) => (v == null ? '–' : `${fmt(v, 2)} €`);

const card = (head, body) => `<section class="card" style="flex:1 1 0;min-height:0;min-width:0;display:flex;flex-direction:column;gap:8px">${head}${body}</section>`;
const title = (t, right = '') => `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:none"><span class="lbl">${t}</span>${right}</div>`;
const wait = (x) => (x?.err ? `<div class="cv-err" role="alert">${esc(x.err)}</div>` : '<div class="sn-msg">Lädt …</div>');

// Zustände der Batterie: Name, Farbe
const MODES = {
  laden: ['Laden aus dem Netz', '#3DD68C'], sonne: ['Laden mit Sonne', '#F5B73B'], halten: ['Halten', '#5AA9FF'],
  entladen: ['Entladen', '#A78BFA'], leer: ['Leer, wartet', 'var(--mute)'], bereit: ['Bereit', 'var(--mute)'],
};

// --- Karte: Fahrplan --------------------------------------------------------------------------

function planChart(P, W, H) {
  const R = P.rows, step = P.h * 3600e3;
  const left = 34, right = 6, t0 = R[0].t, t1 = R[R.length - 1].t + step;
  const x = (t) => left + ((t - t0) / (t1 - t0)) * (W - left - right);
  const priceH = Math.max(34, Math.round(H * 0.24)), bandH = 12, axisH = 16;
  const socTop = 8, socH = H - priceH - bandH - axisH - socTop - 14;
  const y = (s) => socTop + socH - (s / 100) * socH;
  const grid = [0, 50, 100].map((s) => `<line x1="${left}" x2="${W - right}" y1="${y(s).toFixed(1)}" y2="${y(s).toFixed(1)}" stroke="var(--line)"/><text x="${left - 5}" y="${(y(s) + 3.5).toFixed(1)}" font-size="10" fill="var(--mute)" text-anchor="end">${s}${s === 100 ? ' %' : ''}</text>`).join('');
  // Ladestand als Linie mit Fläche
  const pts = [[t0, R[0].soc0], ...R.map((r) => [r.t + step, r.soc])].map(([t, s]) => `${x(t).toFixed(1)},${y(s).toFixed(1)}`);
  const line = `<polygon points="${x(t0).toFixed(1)},${y(0).toFixed(1)} ${pts.join(' ')} ${x(t1).toFixed(1)},${y(0).toFixed(1)}" fill="var(--accent)" opacity=".12"/><polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>`;
  const minL = `<line x1="${left}" x2="${W - right}" y1="${y(P.min).toFixed(1)}" y2="${y(P.min).toFixed(1)}" stroke="var(--mute)" stroke-dasharray="3 4" opacity=".7"/>`;
  // Streifen mit dem Zustand
  const bandY = socTop + socH + 6;
  const band = P.blocks.map((b) => `<rect x="${x(b.start).toFixed(1)}" y="${bandY}" width="${Math.max(1.5, x(b.end) - x(b.start) - 1).toFixed(1)}" height="${bandH}" rx="3" style="fill:${MODES[b.m][1]}"/>`).join('');
  // Preisbalken darunter
  const cts = R.map((r) => r.ct), top = Math.max(1, ...cts), low = Math.min(0, ...cts), pY = bandY + bandH + 6;
  const py = (c) => pY + priceH - ((c - low) / (top - low)) * priceH;
  const col = priceColorer(cts);
  const bars = R.map((r) => `<rect x="${x(r.t).toFixed(1)}" y="${Math.min(py(r.ct), py(0)).toFixed(1)}" width="${Math.max(1, x(r.t + step) - x(r.t) - 0.8).toFixed(1)}" height="${Math.max(1, Math.abs(py(r.ct) - py(0))).toFixed(1)}" rx="1" style="fill:${col(r.ct)}" opacity=".8"/>`).join('');
  const hit = R.map((r) => `<rect x="${x(r.t).toFixed(1)}" y="0" width="${(x(r.t + step) - x(r.t)).toFixed(1)}" height="${H - axisH}" fill="transparent"><title>${hm(r.t)} · ${MODES[r.m][0]} · ${fmt(r.soc, 0)} % · ${fmt(r.ct, 1)} ct · Haus ${fmt(r.load, 1)} kW · Sonne ${fmt(r.pv, 1)} kW</title></rect>`).join('');
  const ticks = [];
  const every = (t1 - t0) / 3600e3 > 26 && W < 520 ? 6 : 3;
  const d = new Date(t0); d.setMinutes(0, 0, 0);
  while (d.getTime() < t1) {
    const t = d.getTime(), h = d.getHours();
    if (t > t0 && h === 0) ticks.push(`<line x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${socTop}" y2="${H - axisH}" stroke="var(--mute)" opacity=".5"/><text x="${x(t).toFixed(1)}" y="${H - 3}" font-size="10.5" font-weight="700" fill="var(--soft)" text-anchor="middle">morgen</text>`);
    else if (t >= t0 && h % every === 0 && x(t) < W - 14 && x(t) > left + 8) ticks.push(`<text x="${x(t).toFixed(1)}" y="${H - 3}" font-size="10.5" fill="var(--mute)" text-anchor="middle">${pad2(h)} Uhr</text>`);
    d.setHours(d.getHours() + 1);
  }
  const lab = `<text x="${left - 5}" y="${(pY + 8).toFixed(1)}" font-size="10" fill="var(--mute)" text-anchor="end">${fmt(top, 0)} ct</text>`;
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Voraussichtlicher Ladestand der Batterie mit Strompreis" style="display:block;flex:none">${grid}${minL}${line}${band}${bars}${lab}${ticks.join('')}${hit}</svg>`;
}

function blockRow(b, i) {
  const [name, color] = MODES[b.m];
  const soc = Math.round(b.soc0) === Math.round(b.soc1) ? `${fmt(b.soc1, 0)} %` : `${fmt(b.soc0, 0)} → ${fmt(b.soc1, 0)} %`;
  const when = i === 0 ? `bis ${isTomorrow(b.end) ? 'morgen ' : ''}${hm(b.end)}` : `${isTomorrow(b.start) ? 'morgen ' : ''}${hm(b.start)}–${hm(b.end)}`;
  return `<div class="bt-b"><i style="background:${color}"></i><div><b>${i === 0 ? 'Jetzt: ' : ''}${name}</b><span class="k">${when} · Ø ${fmt(b.ct, 1)} ct</span></div><span class="num">${soc}</span></div>`;
}

/** Die nächsten Abschnitte des Fahrplans als Liste, für die einfache Steuerung. */
export function nextSteps(U, n = 6) {
  const P = U.bat?.data?.plan;
  if (!P) return wait(U.bat);
  if (!P.rows.length) return `<div class="sn-msg">${esc(P.missing || 'Keine Werte')}</div>`;
  const list = P.blocks.filter((b, i) => i === 0 || b.end - b.start >= 30 * 60e3 || b.m === 'laden').slice(0, n);
  return `${P.note ? `<div class="bt-note">${esc(P.note)}</div>` : ''}<div class="bt-list">${list.map(blockRow).join('')}</div>`;
}

export function fahrplanCard(S, U, ctx = {}) {
  const P = U.bat?.data?.plan;
  const head = title('Batterie-Fahrplan', `<span class="k" style="margin-left:auto">${P?.rows?.length ? 'Ladestand, Zustand und Strompreis' : ''}</span>`);
  if (!P) return card(head, wait(U.bat));
  if (!P.rows.length) return card(head, `<div class="sn-msg">${esc(P.missing || 'Keine Werte')}</div>`);
  // Sehr kurze Abschnitte machen die Liste unruhig: nur im Streifen zeigen, nicht als Zeile
  const list = P.blocks.filter((b, i) => i === 0 || b.end - b.start >= 30 * 60e3 || b.m === 'laden');
  const phone = !!ctx.phone, listW = 290;
  const W = Math.max(220, (ctx.w || 900) - 34 - (phone ? 0 : listW + 16));
  const note = P.note ? `<div class="bt-note">${esc(P.note)}</div>` : '';
  const H = phone ? 230 : Math.max(150, (ctx.h || 400) - 66 - (P.note ? 40 : 0) - 24);
  const used = [...new Set(P.blocks.map((b) => b.m))];
  const legend = `<div class="es-leg">${used.map((m) => `<span><i style="background:${MODES[m][1]}"></i>${MODES[m][0]}</span>`).join('')}</div>`;
  const many = `<div class="bt-list"${phone ? '' : ` style="flex:0 0 ${listW}px"`}>${list.map(blockRow).join('')}</div>`;
  return card(head, `${note}<div style="flex:1 1 0;min-height:0;display:flex;${phone ? 'flex-direction:column;gap:10px' : 'gap:16px'}"><div style="min-width:0;display:flex;flex-direction:column;gap:6px">${planChart(P, W, H)}${legend}</div>${many}</div>`);
}

// --- Karte: Ersparnis -------------------------------------------------------------------------

export function ersparnisCard(S, U, ctx = {}) {
  const D = U.bat?.data?.savings;
  const head = title('Ersparnis durch die Batterie', '<span class="k" style="margin-left:auto">Verluste abgezogen</span>');
  if (!D) return card(head, wait(U.bat));
  if (!D.priced) return card(head, '<div class="sn-msg">Noch keine Preise und Batteriewerte in der Statistik von Home Assistant.</div>');
  const by = Object.fromEntries(D.months.map((m) => [m.month, m]));
  const key = D.today.slice(0, 7), prev = prevMonth(key);
  const today = D.days.find((d) => d.day === D.today);
  const sum = (m) => (m ? m.grid + m.pv : null);
  const box = (name, m, sub) => `<div class="es-k"><span class="k">${name}</span><b class="num" style="font-size:21px;color:${(sum(m) ?? 0) < 0 ? '#EF5350' : '#3DD68C'}">${euro(sum(m))}</b><span class="k">${sub}</span></div>`;
  const split = (m) => (m ? `Netz ${fmt(m.grid, 2)} · Sonne ${fmt(m.pv, 2)}` : 'keine Werte');
  const boxes = `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;flex:none">${box('Heute', today, split(today))}${box(monthName(key), by[key], split(by[key]))}${box(monthName(prev), by[prev], split(by[prev]))}</div>`;
  // Balken je Tag: Netz und Sonne übereinander, Verluste nach unten
  const days = D.days, W = Math.max(220, (ctx.w || 600) - 34), H = ctx.phone ? 110 : Math.max(48, (ctx.h || 240) - 176);
  const up = days.map((d) => Math.max(0, d.grid) + Math.max(0, d.pv)), dn = days.map((d) => Math.min(0, d.grid) + Math.min(0, d.pv));
  const top = Math.max(0.1, ...up), bot = Math.min(0, ...dn), pH = H - 14, y = (v) => 4 + ((top - v) / (top - bot)) * (pH - 4);
  const left = 40, gw = (W - left) / Math.max(1, days.length), bw = Math.max(2, Math.min(16, gw * 0.7));
  const bars = days.map((d, i) => {
    const x = left + i * gw + (gw - bw) / 2;
    let a = 0, b = 0;
    const seg = [['grid', '#3DD68C'], ['pv', '#F5B73B']].map(([k, c]) => {
      const v = d[k];
      if (Math.abs(v) < 0.001) return '';
      const from = v > 0 ? a : b, to = from + v;
      if (v > 0) a = to; else b = to;
      return `<rect x="${x.toFixed(1)}" y="${y(Math.max(from, to)).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(y(from) - y(to))).toFixed(1)}" rx="1.5" fill="${c}"/>`;
    }).join('');
    const dd = `${d.day.slice(8)}.${d.day.slice(5, 7)}.`;
    const lbl = i % (W < 420 ? 7 : 5) === 0 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 1}" font-size="10" fill="var(--mute)" text-anchor="middle">${dd}</text>` : '';
    return `<g>${seg}<rect x="${(left + i * gw).toFixed(1)}" y="0" width="${gw.toFixed(1)}" height="${pH}" fill="transparent"><title>${dd} ${euro(d.grid + d.pv)} · Netz ${fmt(d.grid, 2)} · Sonne ${fmt(d.pv, 2)}${d.chg_ct != null ? ` · geladen Ø ${fmt(d.chg_ct, 1)} ct` : ''}${d.dis_ct != null ? ` · genutzt Ø ${fmt(d.dis_ct, 1)} ct` : ''}</title></rect></g>${lbl}`;
  }).join('');
  const axis = `<line x1="${left}" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--line)"/><text x="${left - 5}" y="${(y(top) + 7).toFixed(1)}" font-size="10" fill="var(--mute)" text-anchor="end">${fmt(top, 2)} €</text>`;
  const m = by[key];
  const foot = `<div class="es-leg" style="flex:none"><span><i style="background:#3DD68C"></i>Netzstrom</span><span><i style="background:#F5B73B"></i>Sonnenstrom</span>${m?.chg_ct != null && m?.dis_ct != null ? `<span class="k">${monthName(key)}: aus dem Netz geladen Ø ${fmt(m.chg_ct, 1)} ct, genutzt Ø ${fmt(m.dis_ct, 1)} ct</span>` : ''}</div>`;
  return card(head, `${boxes}<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Ersparnis je Tag, letzte 31 Tage" style="display:block;flex:none">${axis}${bars}</svg>${foot}`);
}

// --- Karte: gelernter Verbrauch ---------------------------------------------------------------

export function verbrauchCard(S, U, ctx = {}) {
  const D = U.bat?.data?.load;
  const B = S.battery_plan || {};
  const on = U.learnDraft ?? !!B.learn;
  const locked = S.control?.enabled === false || !U.wsOpen || !!U.learnBusy || (D && !D.has_helper);
  const sw = `<label style="display:flex;align-items:center;gap:8px;margin-left:auto"><span class="k">Verbrauch lernen</span><button type="button" class="st-sw${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="Verbrauch lernen" data-act="bplearn:${on ? 0 : 1}"${locked ? ' disabled' : ''}></button></label>`;
  const head = title('Hausverbrauch', sw);
  if (!D) return card(head, wait(U.bat));
  if (!D.today) return card(head, `<div class="sn-msg">Noch zu wenige Messwerte. Nach drei Tagen gibt es hier ein Profil.</div>`);
  const W = Math.max(200, (ctx.w || 420) - 34), H = ctx.phone ? 120 : Math.max(50, (ctx.h || 240) - 128);
  const left = 34, pH = H - 14, top = Math.max(0.5, ...D.today, ...D.tomorrow), y = (v) => 4 + (1 - v / top) * (pH - 4);
  const gw = (W - left) / 24, now = new Date().getHours();
  const bars = D.today.map((v, h) => `<rect x="${(left + h * gw + 1).toFixed(1)}" y="${y(v).toFixed(1)}" width="${(gw - 2).toFixed(1)}" height="${(pH - y(v)).toFixed(1)}" rx="2" fill="#A78BFA" opacity="${h === now ? 1 : 0.55}"><title>heute ${h}–${h + 1} Uhr: ${fmt(v, 2)} kW</title></rect>`).join('');
  const line = `<polyline points="${D.tomorrow.map((v, h) => `${(left + (h + 0.5) * gw).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--soft)" stroke-width="1.6" stroke-dasharray="4 3"/>`;
  const ticks = [0, 6, 12, 18].map((h) => `<text x="${(left + h * gw + 2).toFixed(1)}" y="${H - 1}" font-size="10" fill="var(--mute)">${h} Uhr</text>`).join('');
  const lab = `<text x="${left - 5}" y="12" font-size="10" fill="var(--mute)" text-anchor="end">${fmt(top, 1)}</text>`;
  const err = U.learnErr || B.error;
  const text = err ? `<span class="cv-err" style="text-align:left" role="alert">${esc(err)}</span>`
    : on ? `<span class="k">Die Automation rechnet mit <b style="color:var(--text)">${fmt(B.value ?? D.want ?? D.kw, 1)} kW</b>, alle 15 Minuten neu.</span>`
      : `<span class="k">Fest eingestellt sind ${fmt(D.kw, 1)} kW${D.want != null ? `, laut Profil passen gerade <b style="color:var(--text)">${fmt(D.want, 1)} kW</b>` : ''}.</span>`;
  return card(head, `${text}<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Erwarteter Hausverbrauch je Stunde in kW" style="display:block;flex:none">${bars}${line}${lab}${ticks}</svg>
<div class="es-leg" style="flex:none"><span><i style="background:#A78BFA"></i>heute</span><span><i style="height:2px;vertical-align:3px;background:var(--soft)"></i>morgen</span><span class="k">kW, ohne Auto, aus ${D.days} Tagen</span></div>`);
}

/** Schalter „Verbrauch lernen“. */
export async function learnAction(ui, on, draw) {
  ui.learnDraft = on; ui.learnBusy = true; ui.learnErr = ''; draw();
  try {
    const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ battery_plan: { learn_load: on } }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
  } catch (e) {
    ui.learnErr = String(e.message || e);
  }
  ui.learnBusy = false;
  // Der Server schreibt den Helfer kurz danach; bis dahin gilt die Eingabe
  setTimeout(() => { delete ui.learnDraft; loadBattery(ui, draw, 'bat', true); }, 2000);
  draw();
}

// --- Ladungen ---------------------------------------------------------------------------------

export function ladeSummeCard(S, U, ctx = {}) {
  const D = U.chg?.data;
  const head = title('Auto laden zu Hause');
  if (!D) return card(head, wait(U.chg));
  const by = Object.fromEntries(D.months.map((m) => [m.month, m]));
  const cur = by[D.month], pk = prevMonth(D.month), prev = by[pk], name = monthName(D.month);
  const tile = (label, val, sub, color) => `<div class="es-k"><span class="k">${label}</span><b class="num" style="color:${color}">${val}</b><span class="k">${sub}</span></div>`;
  const K = D.km;
  const km = K == null ? ['–', 'Kilometerstand nicht eingestellt'] : K.state === 'ok' ? [euro(K.cost), `${fmt(K.kwh, 1)} kWh, aus ${fmt(K.km, 0)} km`] : ['–', 'zu wenige Kilometer erfasst'];
  const tiles = [
    tile(`Geladen im ${name}`, `${fmt(cur?.kwh ?? 0, 0)} kWh`, `${cur?.n ?? 0} Ladung${cur?.n === 1 ? '' : 'en'}`, '#5AA9FF'),
    tile(`Kosten im ${name}`, euro(cur?.cost ?? 0), `${monthName(pk)} ${prev ? euro(prev.cost) : '–'}`, '#EF5350'),
    tile('Durchschnittspreis', cur?.ct != null ? `${fmt(cur.ct, 1)} ct` : '–', 'je kWh', '#A78BFA'),
    tile('Sonnenanteil', cur ? `${fmt(cur.pv_pct, 0)} %` : '–', 'vom eigenen Dach', '#F5B73B'),
    tile('Kosten je 100 km', km[0], km[1], '#3DD68C'),
  ].join('');
  return card(head, `<div class="es-ks${ctx.phone ? ' ph' : ''}" style="${ctx.phone ? '' : 'grid-template-columns:repeat(5,minmax(0,1fr))'}">${tiles}</div>`);
}

export function ladeListeCard(S, U, ctx = {}) {
  const D = U.chg?.data;
  const head = title('Ladeprotokoll');
  if (!D) return card(head, wait(U.chg));
  if (!D.sessions.length) return card(head, '<div class="sn-msg">Noch keine Ladungen aufgezeichnet.</div>');
  const phone = !!ctx.phone;
  const when = (s) => {
    const a = new Date(s.start * 1000), b = s.end * 1000, over = dayKey(a) !== dayKey(new Date(b));
    // Ältere Ladungen kennt Home Assistant nur noch stundenweise
    return `${s.start < D.rough_before ? 'ca. ' : ''}${hm(a.getTime())}–${hm(b)}${over ? ' (+1)' : ''}`;
  };
  const rows = D.sessions.map((s) => {
    const date = new Date(s.start * 1000).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
    return `<tr><th scope="row">${esc(date)}${phone ? `<span class="k" style="display:block;font-weight:400">${when(s)}</span>` : ''}</th>${phone ? '' : `<td>${when(s)}</td>`}<td>${fmt(s.kwh, 1)}</td><td>${euro(s.cost)}</td><td>${s.ct == null ? '–' : fmt(s.ct, 1)}</td><td>${s.pv_pct} %</td></tr>`;
  }).join('');
  return card(head, `<div style="flex:1 1 0;min-height:0;overflow-y:auto"><table class="es-tab"><thead><tr><th scope="col">Tag</th>${phone ? '' : '<th scope="col">Zeit</th>'}<th scope="col">kWh</th><th scope="col">Kosten</th><th scope="col">ct/kWh</th><th scope="col">Sonne</th></tr></thead><tbody>${rows}</tbody></table></div>
<span class="k" style="flex:none">Strom aus der Hausbatterie zählt zum aktuellen Tibber-Preis, Sonnenstrom mit der entgangenen Einspeisung.</span>`);
}
