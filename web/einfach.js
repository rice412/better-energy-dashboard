// Einfache Steuerung: je Bereich nur das, was man im Alltag braucht. Der Rest liegt hinter „Weitere Einstellungen“.
// Geschaltet werden dieselben Regler wie dort (web/esteuer.js, web/steuerung.js), hier in Alltagssprache.
import { layoutFor, gridHtml } from './layout.js';
import { esc, fmt } from './util.js';
import { row } from './steuerung.js';
import { energyControls } from './esteuer.js';
import { nextSteps } from './batterie.js';
import { ico } from './start.js';
import { helpBtn } from './hilfe.js';
import { lageBatterie, lageHeizung, lageHtml, lageWasser } from './lage.js';

/** Knopf zum Umschalten zwischen einfacher und vollständiger Ansicht. U.mehr[id] merkt den Stand. */
export function moreBtn(U, id, phone = false) {
  const on = !!U.mehr?.[id];
  return `<button type="button" class="nav3d" data-act="mehr:${id}" aria-expanded="${on}" style="justify-content:center;height:38px;padding:0 14px;border-radius:12px;flex:none;${phone ? 'width:100%' : 'margin-left:auto'}">${ico('gear', 16)}${on ? 'Einfache Ansicht' : 'Weitere Einstellungen'}</button>`;
}

/** Auswahl aus wenigen großen Knöpfen. list: [Wert, Titel, Erklärung, Symbol]; act bekommt data-val mit dem Wert. */
export function choice(label, list, cur, act, dis = '') {
  return `<div class="ein-w" role="radiogroup" aria-label="${esc(label)}">${list.map(([val, title, sub, icon]) => `<button type="button" role="radio" class="ein-b" aria-checked="${val === cur}" ${act} data-val="${esc(val)}"${dis}><span class="ein-i">${ico(icon, 22)}</span><span class="ein-t"><b>${title}</b><span class="k">${sub}</span></span></button>`).join('')}</div>`;
}

export const notice = (text, btn = '') => `<div class="ein-n" role="status"><span>${text}</span>${btn}</div>`;
export const card = (title, body, right = '') => `<section class="card" style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:12px;overflow-y:auto"><div style="display:flex;align-items:center;gap:8px;flex:none"><span class="lbl">${title}</span>${right}</div>${body}</section>`;
const small = (act, label, dis) => `<button type="button" class="nav3d" ${act}${dis} style="justify-content:center;height:34px;padding:0 12px;border-radius:10px;font-size:12px;flex:none">${label}</button>`;
const big = (value, unit, sub, color = 'var(--text)') => `<div style="display:flex;align-items:baseline;gap:8px;flex:none"><b class="num" style="font-size:34px;line-height:1.1;color:${color}">${value}</b><span style="font-size:15px;color:var(--mute)">${unit}</span><span class="k" style="margin-left:4px">${sub}</span></div>`;

export const isLocked = (S, U) => S.control?.enabled === false || !U.wsOpen;
const offNote = (S) => (S.control?.enabled === false ? notice('Die Steuerung ist in den Einstellungen der App ausgeschaltet. Die Werte werden nur angezeigt.') : '');

// --- Batterie ---------------------------------------------------------------------------------

const BAT = [
  ['Automatisch', 'Automatisch', 'lädt billig, nutzt den Strom, wenn er teuer ist', 'clock'],
  ['Jetzt laden', 'Jetzt laden', '', 'bolt'],
  ['Nicht entladen', 'Nicht entladen', 'Ladung aufheben, bis du wieder umstellst', 'lock'],
];

function batterieCard(S, U) {
  const list = energyControls(S);
  const get = (r) => list.find((c) => c.role === r);
  const locked = isLocked(S, U);
  const dis = locked ? ' disabled' : '';
  const soc = S.battery?.soc, w = S.power?.battery;
  const flow = w == null || Math.abs(w) < 50 ? 'ruht gerade' : w > 0 ? `lädt mit ${fmt(w / 1000, 1)} kW` : `gibt ${fmt(-w / 1000, 1)} kW ab`;
  const head = `${big(soc == null ? '–' : fmt(soc, 0), '%', flow)}<div style="height:8px;border-radius:4px;background:var(--track);overflow:hidden;flex:none"><i style="display:block;height:100%;width:${Math.max(0, Math.min(100, soc || 0))}%;background:#3DD68C"></i></div>`;
  const mode = get('modus'), auto = get('arbitrage'), master = get('aktiv'), wm = get('work_mode'), ziel = get('ziel_soc');
  // Was die Automatik gerade daran hindert, die Wahl umzusetzen, mit einem Knopf zum Beheben
  let warn = '';
  if (master?.state === 'off') warn = notice('Die Automatik für Batterie und Auto ist ausgeschaltet.', small(`data-act="ctl:toggle" data-id="${master.id}"`, 'Einschalten', dis));
  else if (auto?.state === 'off') warn = notice('Die Batterie-Automatik ist ausgeschaltet.', small(`data-act="ctl:toggle" data-id="${auto.id}"`, 'Einschalten', dis));
  else if (wm && !['Self Use', 'Back-up', 'Force Charge'].includes(wm.state) && !['unavailable', 'unknown'].includes(wm.state)) warn = notice('Die Batterie steht auf einer Betriebsart, in die die Automatik nicht eingreift.', small(`data-act="ctl:pick" data-id="${wm.id}" data-val="Self Use"`, 'Automatik übernehmen lassen', dis));
  const busy = U.ctlBusy === mode?.id;
  const z = Number(ziel?.state);
  const full = Number.isFinite(z) && soc != null && soc >= z;
  const opts = BAT.map((b) => (b[0] === 'Jetzt laden' ? [b[0], b[1], full ? `nicht nötig, das Ziel ${fmt(z, 0)} % ist erreicht` : `aus dem Netz${Number.isFinite(z) ? ` bis ${fmt(z, 0)} %` : ''}, danach wieder automatisch`, b[3]] : b));
  const body = mode ? choice('Batterie', opts, mode.state, `data-act="ctl:pick" data-id="${mode.id}"`, warn || busy || locked ? ' disabled' : '')
    : auto ? row(auto, U, locked, { label: 'Automatisch', hint: 'lädt billig, nutzt den Strom, wenn er teuer ist' }) : '<span class="k">Keine Batterie-Automatik in Home Assistant gefunden.</span>';
  return card('Hausbatterie', `${head}${lageHtml(warn ? '' : lageBatterie(S, U.bat?.data?.plan))}${offNote(S)}${warn}${body}${ziel ? row(ziel, U, locked, { label: 'Aus dem Netz laden bis', hint: 'gilt für „Automatisch“ und „Jetzt laden“' }) : ''}`, mode ? helpBtn('modus', 'Batterie') : '');
}

function schritteCard(S, U) {
  return card('Nächste Schritte der Batterie', nextSteps(U, 6), '<button type="button" class="nav3d" data-act="etab:batterie" style="margin-left:auto;height:32px;padding:0 12px;border-radius:10px;font-size:12px">Ganzer Fahrplan</button>');
}

export function batterieHtml(S, U, profile) {
  const cards = { batterie: () => batterieCard(S, U), schritte: () => schritteCard(S, U) };
  return gridHtml(profile, layoutFor(profile, 'e-einfach'), (id) => cards[id]?.() || '', { inner: true });
}

// --- Wärmepumpe -------------------------------------------------------------------------------

const ctlOf = (S, id) => (S.hp?.controls || []).find((c) => c.id === id);

function wasserCard(S, U) {
  const H = S.hp || {}, locked = isLocked(S, U), dis = locked ? ' disabled' : '';
  const soll = ctlOf(S, 'number.boiler_wwseltemp'), einmal = ctlOf(S, 'switch.boiler_wwonetime'), an = ctlOf(S, 'switch.boiler_wwactivated');
  const auto = !!S.ww_auto?.enabled;
  const once = einmal?.state === 'on';
  const warn = an?.state === 'off' ? notice('Warmwasser ist ausgeschaltet.', small(`data-act="ctl:toggle" data-id="${an.id}"`, 'Einschalten', dis)) : '';
  const temp = !soll ? '' : auto
    ? notice(`Die Temperatur richtet sich gerade nach dem Strompreis: ${fmt(S.ww_auto.base_temp, 0)} °C, bei günstigem Strom ${fmt(S.ww_auto.boost_temp, 0)} °C.`, small('data-act="wptab:ww"', 'Ändern', ''))
    : row(soll, U, locked, { label: 'Gewünschte Temperatur', hint: 'üblich sind 48 bis 52 °C' }, H);
  const btn = einmal ? `<button type="button" class="nav3d ein-g" data-act="ctl:toggle" data-id="${einmal.id}" aria-pressed="${once}"${locked || U.ctlBusy === einmal.id || an?.state === 'off' ? ' disabled' : ''}>${ico('drop', 20)}${once ? 'Heizt auf · antippen zum Abbrechen' : 'Jetzt einmal aufheizen'}</button>` : '';
  return card('Warmwasser', `${big(H.ww_temp == null ? '–' : fmt(H.ww_temp, 0), '°C', 'im Speicher')}${lageHtml(warn ? '' : lageWasser(S))}${offNote(S)}${warn}${temp}${btn}`, einmal ? helpBtn(einmal.id, 'Einmal aufheizen') : '');
}

function heizungCard(S, U) {
  const H = S.hp || {}, locked = isLocked(S, U);
  const an = ctlOf(S, 'switch.boiler_heatingactivated');
  const on = an?.state === 'on';
  return card('Heizung', `${big(!an ? '–' : on ? 'An' : 'Aus', '', '', on ? '#3DD68C' : 'var(--text)')}${lageHtml(lageHeizung(S))}
${an ? row(an, U, locked, { label: 'Haus heizen', hint: 'im Sommer kannst du ausschalten' }) : '<span class="k">Kein Schalter für die Heizung freigegeben.</span>'}
<div class="ein-z"><span class="k">Draußen</span><b class="num">${S.heatpump?.outdoor_temp == null ? '–' : `${fmt(S.heatpump.outdoor_temp, 0)} °C`}</b><span class="k">Heizwasser</span><b class="num">${H.flow_temp == null ? '–' : `${fmt(H.flow_temp, 0)} °C`}</b><span class="k">Verbrauch jetzt</span><b class="num">${H.power == null ? '–' : `${fmt(H.power / 1000, 1)} kW`}</b></div>`);
}

function leiseCard(S, U) {
  const locked = isLocked(S, U);
  const c = ctlOf(S, 'select.boiler_silentmode');
  if (!c) return '';
  const von = ctlOf(S, 'number.boiler_silentfrom'), bis = ctlOf(S, 'number.boiler_silentto');
  const t = (x) => { const m = Math.round(Number(x?.state)) % 1440; return Number.isFinite(m) ? `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` : '–'; };
  const all = { aus: ['Normal', 'volle Leistung zu jeder Zeit', 'sun'], auto: ['Nachts leise', `von ${t(von)} bis ${t(bis)} Uhr`, 'moon'], an: ['Immer leise', 'weniger Leistung, auch am Tag', 'vol'] };
  const map = { off: 'aus', on: 'an' };
  const list = (c.options || []).map((o) => [o, ...(all[map[o] || o] || [esc(o), '', 'gauge'])]);
  return card('Lautstärke außen', choice('Leiser Betrieb', list, c.state, `data-act="ctl:pick" data-id="${c.id}"`, locked || U.ctlBusy === c.id ? ' disabled' : ''), helpBtn(c.id, 'Leiser Betrieb'));
}

export function waermepumpeHtml(S, U, profile) {
  const cards = { wasser: () => wasserCard(S, U), heizung: () => heizungCard(S, U), leise: () => leiseCard(S, U) };
  return gridHtml(profile, layoutFor(profile, 'wp-einfach'), (id) => cards[id]?.() || '', { inner: true, rows: 12 });
}
