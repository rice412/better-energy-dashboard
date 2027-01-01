import { layoutFor, gridHtml } from './layout.js';
import { esc, fmt } from './util.js';
import { innerGrid } from './inner.js';
import { hpState, zCls, zTitle } from './ziel.js';
import { energyControls } from './esteuer.js';
import { alarmControls } from './alarm.js';
import { helpBtn, helpLabel } from './hilfe.js';

const isSwitch = (d) => d === 'switch' || d === 'input_boolean' || d === 'automation';
const isNumber = (d) => d === 'number' || d === 'input_number';

// Anordnung und deutsche Beschriftung der Regler. Welche Regler es überhaupt gibt,
// bestimmt die Freigabeliste heatpump_controls in settings.yaml.
const GROUPS = [
  ['Warmwasser', ['switch.boiler_wwactivated', 'switch.boiler_wwonetime', 'select.boiler_wwcircmode', 'switch.boiler_wwcirc']],
  ['Heizen', ['switch.boiler_heatingactivated', 'number.boiler_selflowtemp', 'number.boiler_hpmaxpower']],
  ['Leiser Betrieb', ['select.boiler_silentmode', 'number.boiler_silentfrom', 'number.boiler_silentto', 'select.boiler_hppumpmode']],
  ['Heizstab', ['switch.boiler_auxheateroff', 'select.boiler_auxheatrmode', 'select.boiler_maxheatheat', 'select.boiler_maxheatcomp', 'select.boiler_wwmaxheat']],
];

/** Warmwasser-Modi (eigener Reiter): Gruppe, dann [Entity, Beschriftung, Hinweis]. */
export const MODI = [
  ['Komfort', [['number.boiler_wwseltemp', 'Ziel', 'Solltemperatur'], ['number.boiler_wwcomfoff', 'Ausschalttemp. (max)', 'Ladevorgang endet hier']]],
  ['ECO', [['number.boiler_wwseltemplow', 'Einschalttemperatur', 'Laden beginnt darunter'], ['number.boiler_wwecooff', 'Ausschalttemp.', 'Ladevorgang endet hier']]],
  ['ECO+', [['number.boiler_wwtempecoplus', 'Ziel', 'Solltemperatur'], ['number.boiler_wwecoplusoff', 'Ausschalttemp.', 'Ladevorgang endet hier']]],
  ['Sonstiges', [['number.boiler_wwmaxtemp', 'Maximale Temperatur', 'Obergrenze'], ['number.boiler_wwseltempsingle', 'Einmalladung', 'Temperatur beim Laden'], ['number.boiler_wwdisinfectiontemp', 'Desinfektion', 'Temperatur, mindestens 60 °C']]],
  ['Schaltabstand', [['number.boiler_wwhyston', 'Nachheizen ab', 'so weit unter dem Ziel'], ['number.boiler_wwhystoff', 'Aufhören bei', 'Abstand zum Ziel']]],
];
// Stehen unter Warmwasser, damit jeder Regler nur einmal vorkommt
const MODI_IDS = [...MODI.flatMap(([, rows]) => rows.map((r) => r[0])), 'select.boiler_wwcomfort1'];

const TEXT = {
  'switch.boiler_wwactivated': ['Warmwasser bereiten', 'aus = kein Warmwasser'],
  'number.boiler_wwseltemp': ['Solltemperatur', 'Normaler Betrieb'],
  'number.boiler_wwseltemplow': ['Reduzierte Solltemperatur', 'Eco und Absenkung'],
  'select.boiler_wwcomfort1': ['Komfort-Modus', ''],
  'switch.boiler_wwonetime': ['Einmal aufheizen', 'heizt den Speicher einmal auf'],
  'select.boiler_wwcircmode': ['Zirkulation', 'wie oft je Stunde warmes Wasser durch die Leitung läuft'],
  'switch.boiler_wwcirc': ['Zirkulationspumpe', 'an = läuft gerade'],
  'switch.boiler_heatingactivated': ['Haus heizen', 'aus = keine Heizung'],
  'number.boiler_selflowtemp': ['Heizwasser-Temperatur', 'gewählter Vorlauf'],
  'number.boiler_hpmaxpower': ['Höchste Leistung', 'des Kompressors'],
  'select.boiler_silentmode': ['Leiser Betrieb', 'weniger Leistung, dafür leiser'],
  'number.boiler_silentfrom': ['Leise von', 'bei „automatisch“'],
  'number.boiler_silentto': ['Leise bis', 'bei „automatisch“'],
  'select.boiler_hppumpmode': ['Heizungspumpe', 'läuft nach Bedarf oder durchgehend'],
  'number.boiler_wwcomfoff': ['Komfort Ausschalttemp.', 'Ladevorgang endet hier'],
  'number.boiler_wwecooff': ['ECO Ausschalttemp.', 'Ladevorgang endet hier'],
  'number.boiler_wwtempecoplus': ['ECO+ Solltemperatur', ''],
  'number.boiler_wwecoplusoff': ['ECO+ Ausschalttemp.', 'Ladevorgang endet hier'],
  'number.boiler_wwmaxtemp': ['Maximale Temperatur', 'Obergrenze Warmwasser'],
  'number.boiler_wwseltempsingle': ['Einmalladungstemperatur', ''],
  'number.boiler_wwdisinfectiontemp': ['Desinfektionstemperatur', 'mindestens 60 °C'],
  'number.boiler_wwhyston': ['Einschalttemperaturdifferenz', ''],
  'number.boiler_wwhystoff': ['Ausschalttemperaturdifferenz', ''],
  'switch.boiler_auxheateroff': ['Heizstab erlaubt', 'aus = nur der Kompressor heizt'],
  'select.boiler_auxheatrmode': ['Heizstab-Modus', ''],
  'select.boiler_maxheatheat': ['Grenze beim Heizen', 'höchste Leistung'],
  'select.boiler_maxheatcomp': ['Grenze neben dem Kompressor', 'höchste Leistung'],
  'select.boiler_wwmaxheat': ['Grenze beim Warmwasser', 'höchste Leistung'],
};

// Dieser Schalter heißt in der Wärmepumpe „gesperrt“. Angezeigt wird er andersherum: an = erlaubt.
const INVERT = new Set(['switch.boiler_auxheateroff']);
const shownOn = (c, on) => (INVERT.has(c.id) ? !on : on);

// Auswahlwerte der Geräte in Alltagssprache; geschickt wird immer der Wert des Geräts
const OPTION = {
  'Self Use': 'Eigenverbrauch', 'Feed-in First': 'Erst einspeisen', 'Back-up': 'Für Stromausfall aufheben', 'Peak Shaving': 'Spitzen kappen',
  'Force Charge': 'Laden erzwingen', 'Force Discharge': 'Entladen erzwingen', kontinuierlich: 'durchgehend', auto: 'automatisch',
};
export const optionText = (o) => OPTION[o] || o;

const name = (c) => (TEXT[c.id] ? TEXT[c.id][0] : c.label);
const hint = (c) => (TEXT[c.id] ? TEXT[c.id][1] : '');
const pad = (n) => String(n).padStart(2, '0');

function decimals(step) {
  const s = String(step);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

/** Wert eines Reglers als Text (Zeit-Regler in Minuten werden zu hh:mm). */
export function valueText(c, v) {
  if (v == null || Number.isNaN(Number(v))) return '–';
  if (c.unit === 'min') {
    const m = Math.round(Number(v)) % 1440;
    return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  }
  return `${fmt(Number(v), decimals(c.step))}${c.unit ? ' ' + c.unit : ''}`;
}

/** Rückfrage vor Änderungen mit Folgen für Komfort oder Stromkosten. */
function confirmFor(c, value) {
  if (c.role === 'al-sirenen' && value === true) return ['Sirenen einschalten?', 'Bei Alarm heulen dann alle Sirenen mit dem Label Alarmanlage, auch draußen.'];
  if (c.role === 'modus' && value === 'Jetzt laden') return ['Jetzt aus dem Netz laden?', `Strom kostet gerade ${c.price == null ? 'den aktuellen Preis' : `${fmt(c.price, 1)} ct/kWh`}. Ist das Ladeziel erreicht, geht es automatisch weiter.`];
  if (c.role === 'work_mode') return ['Betriebsart ändern?', `Von „${optionText(c.state)}“ auf „${optionText(value)}“. In den Betriebsarten „Eigenverbrauch“, „Für Stromausfall aufheben“ und „Laden erzwingen“ kann die Automatik das wieder ändern.`];
  if (c.role === 'aktiv' && value === false) return ['Automatik ausschalten?', 'Batterie und Auto werden dann nicht mehr gesteuert.'];
  if ((c.role === 'wallbox_auto' || c.role === 'arbitrage') && value === false) return [`${c.label} ausschalten?`, c.role === 'arbitrage' ? 'Betriebsart und Entladegrenze bleiben so stehen, wie sie gerade sind.' : 'Die Wallbox wird dann nicht mehr geregelt.'];
  if (c.role === 'netz_limit' && value > Number(c.state)) return ['Grenze des Hausanschlusses erhöhen?', `Auf ${valueText(c, value)}. Ein zu hoher Wert kann den Hausanschluss überlasten.`];
  if (c.id === 'switch.boiler_heatingactivated' && value === false) return ['Heizung ausschalten?', 'Das Haus wird dann nicht mehr geheizt.'];
  if (c.id === 'switch.boiler_wwactivated' && value === false) return ['Warmwasser ausschalten?', 'Es wird dann kein Warmwasser mehr bereitet.'];
  if (c.id === 'switch.boiler_auxheateroff' && value === false) return ['Heizstab erlauben?', 'Der Heizstab kann dann viel Strom verbrauchen.'];
  if (/^select\.boiler_(maxheat|wwmaxheat)/.test(c.id)) {
    const num = (s) => parseFloat(String(s));
    if (num(value) > num(c.state)) return ['Grenze des Heizstabs erhöhen?', `Von ${c.state} auf ${value}. Der Heizstab kann dann mehr Strom verbrauchen.`];
  }
  return null;
}

function describe(c, value) {
  if (isSwitch(c.domain)) return `${name(c)}: ${shownOn(c, value) ? 'ein' : 'aus'}`;
  if (isNumber(c.domain)) return `${name(c)}: ${valueText(c, value)}`;
  return `${name(c)}: ${optionText(value)}`;
}

// --- Anzeige ----------------------------------------------------------------------------

export const btn = 'border:0;border-radius:10px;font-weight:600;white-space:nowrap';

/** Hinweis „Stand hh:mm“, wenn Home Assistant den Wert schon länger nicht mehr aktualisiert hat. */
const stale = (c) => {
  if (!c.upd || Date.now() - c.upd * 1000 < 3 * 3600 * 1000) return '';
  const d = new Date(c.upd * 1000);
  return ` · Stand ${pad(d.getHours())}:${pad(d.getMinutes())}${Date.now() - c.upd * 1000 > 20 * 3600 * 1000 ? ' (' + pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.)' : ''}`;
};

/** Eine Zeile mit Regler. over = { label, hint } ersetzt die Standardtexte. H = Messwerte der Wärmepumpe für die Farbe. */
export function row(c, U, locked, over = {}, H = {}) {
  const nm = over.label ?? name(c);
  const hn = (over.hint ?? hint(c)) + stale(c);
  const busy = U.ctlBusy === c.id;
  const dis = locked || busy ? 'disabled' : '';
  let ctl = '';
  if (isSwitch(c.domain)) {
    // Gleich nach dem Tipp den neuen Stand zeigen, nicht erst nach der Rückmeldung
    const on = shownOn(c, U.drafts[c.id] ?? c.state === 'on');
    ctl = `<button type="button" data-act="ctl:toggle" data-id="${c.id}" ${dis} role="switch" aria-checked="${on}" aria-label="${esc(nm)}" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track, rgba(255,255,255,.14))'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
  } else if (isNumber(c.domain)) {
    const cur = Number(c.state);
    const draft = U.drafts[c.id];
    const shown = draft != null ? draft : cur;
    const z = hpState(H, c.id, shown, (H.controls || []).some((x) => x.id === 'switch.boiler_wwonetime' && x.state === 'on'));
    const nd = locked ? 'disabled' : '';   // beim Übertragen nicht sperren, sonst gehen schnelle Tipps verloren
    const sb = 'justify-content:center;padding:0;border-radius:10px;width:36px;height:36px;font-size:20px;color:var(--text)';
    ctl = `<div style="display:flex;align-items:center;gap:6px;flex:none">
<button type="button" class="nav3d" data-act="ctl:step" data-id="${c.id}" data-dir="-1" ${nd} aria-label="weniger" style="${sb}">−</button>
<span class="num${zCls(z)}"${zTitle(z)} style="min-width:64px;text-align:center;font-size:16px">${valueText(c, shown)}</span>
<button type="button" class="nav3d" data-act="ctl:step" data-id="${c.id}" data-dir="1" ${nd} aria-label="mehr" style="${sb}">+</button>
</div>`;
  } else {
    const opts = (c.options || []).map((o) => {
      const on = o === (U.drafts[c.id] ?? c.state);
      return `<button type="button" class="nav3d" data-act="ctl:pick" data-id="${c.id}" data-val="${esc(o)}" ${dis} aria-pressed="${on}" style="justify-content:center;border-radius:10px;height:34px;padding:0 12px;font-size:12px">${esc(optionText(o))}</button>`;
    }).join('');
    return `<div style="display:flex;flex-direction:column;gap:6px;padding:7px 0;border-top:1px solid var(--line);opacity:${busy ? 0.6 : 1}">
<div style="display:flex;align-items:baseline;gap:8px"><span style="font-size:13px;font-weight:600">${esc(nm)}</span>${helpBtn(c.role || c.id, nm)}<span class="k">${esc(hn)}</span></div>
<div style="display:flex;flex-wrap:wrap;gap:5px">${opts}</div></div>`;
  }
  return `<div style="display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 0;border-top:1px solid var(--line);opacity:1">
<div style="display:flex;flex-direction:column;min-width:0;flex:1"><span style="font-size:13px;font-weight:600">${helpLabel(c.role || c.id, nm)}</span><span class="k" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(hn)}</span></div>${ctl}</div>`;
}

export function controlHtml(S, U, profile = 'tablet') {
  const list = S.hp?.controls || [];
  const byId = Object.fromEntries(list.map((c) => [c.id, c]));
  const enabled = S.control?.enabled !== false;
  const locked = !enabled || !U.wsOpen;
  const banner = !enabled
    ? '<div style="padding:8px 12px;border-radius:12px;background:rgba(245,183,59,.12);color:#F5B73B;font-size:12px;line-height:1.4">Die Steuerung ist ausgeschaltet (<code>system.control_enabled</code> in settings.yaml). Die Werte werden nur angezeigt.</div>'
    : '';
  const extra = list.filter((c) => !GROUPS.some(([, ids]) => ids.includes(c.id)) && !MODI_IDS.includes(c.id));
  const cards = {};
  GROUPS.forEach(([title, ids], gi) => {
    const parts = { kopf: `<span class="lbl" style="margin-bottom:4px">${title}</span>${gi === 0 ? banner : ''}` };
    let any = false;
    ids.forEach((id, i) => { if (byId[id]) { parts[`z${i}`] = row(byId[id], U, locked, {}, S.hp); any = true; } });
    let more = '';
    if (gi === GROUPS.length - 1 && extra.length) { more = `<span class="lbl" style="margin:8px 0 4px">Weitere</span>${extra.map((c) => row(c, U, locked, {}, S.hp)).join('')}`; parts.weitere = more; }
    const empty = gi === 0 && !list.length ? '<span style="color:var(--mute);font-size:14px;padding:12px 0">Keine Regler gefunden. Prüfe die Liste heatpump_controls in settings.yaml.</span>' : '';
    if (!any && !more && !empty) return;
    cards[`g${gi}`] = (ctx) => {
      const own = innerGrid(`wp-ctl.g${gi}`, parts, ctx);
      return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow:${profile === 'phone' ? 'visible' : 'hidden'}">${own || `${parts.kopf}${empty}${Object.entries(parts).filter(([k]) => k !== 'kopf').map(([, v]) => v).join('')}`}</section>`;
    };
  });
  return gridHtml(profile, layoutFor(profile, 'wp-ctl'), (id, ctx) => (typeof cards[id] === 'function' ? cards[id](ctx) : cards[id]) || '', { inner: true, rows: 12 });
}

/** Rückfrage vor kritischen Änderungen. Liegt über der ganzen Seite. */
export function controlModal(U) {
  let modal = '';
  if (U.confirm) {
    modal = `<div style="position:fixed;inset:0;z-index:20;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center"><div role="alertdialog" aria-label="${esc(U.confirm.title)}" class="card" style="width:420px;max-width:90%;display:flex;flex-direction:column;gap:12px;padding:20px"><b style="font-size:17px">${esc(U.confirm.title)}</b><span style="font-size:14px;line-height:1.5;color:var(--soft)">${esc(U.confirm.text)}</span><div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" class="nav3d" data-act="ctl:cancel" style="justify-content:center;border-radius:10px;height:40px;padding:0 18px;color:var(--text)">Abbrechen</button><button type="button" class="nav3d" aria-pressed="true" data-act="ctl:confirm" style="justify-content:center;border-radius:10px;height:40px;padding:0 18px">Ja, ändern</button></div></div></div>`;
  }
  return modal;
}

/** Meldung über die letzte Änderung, rechts neben den Reitern. */
export function controlNote(U) {
  if (U.ctlErr && Date.now() - U.ctlErr.at < 15000) return `<span class="pill" style="margin-left:auto;background:rgba(239,83,80,.14);color:#EF5350;font-size:12px;padding:6px 12px">Nicht geändert: ${esc(U.ctlErr.text)}</span>`;
  if (U.lastCtl && Date.now() - U.lastCtl.at < 30000) return `<span class="pill" style="margin-left:auto;background:rgba(61,214,140,.14);color:#3DD68C;font-size:12px;padding:6px 12px">${esc(U.lastCtl.text)} gesetzt</span>`;
  return '';
}

// --- Bedienung --------------------------------------------------------------------------

// Zahlen gehen erst raus, wenn einen Moment nicht mehr getippt wurde: mehrere Tipps ergeben einen Befehl
const SEND_AFTER = 900;
// So lange bleibt der gewählte Wert stehen, falls das Gerät ihn erst verzögert zurückmeldet
const HOLD = 15000, HOLD_SWITCH = 4000;
const timers = {}, holds = {};

/** Verarbeitet einen Tipp auf einen Regler. send(id, value, text) schickt den Befehl ab, draw zeichnet neu. */
export function controlAction(U, S, op, ds, send, draw = () => {}) {
  const c = [...(S.hp?.controls || []), ...energyControls(S), ...alarmControls(S)].find((x) => x.id === ds.id);
  if (c?.role === 'modus') c.price = S.price?.now;
  const ask = (value) => {
    const q = c && confirmFor(c, value);
    if (q) U.confirm = { id: c.id, value, title: q[0], text: q[1], note: describe(c, value) };
    else sendNum(c.id, value, describe(c, value));
  };
  // Der gewählte Wert bleibt sichtbar, bis die Rückmeldung da ist. Ging es schief, gilt sofort wieder der alte.
  const sendNum = async (id, value, note) => {
    const t0 = Date.now();
    U.drafts[id] = value;
    await send(id, value, note);
    if (U.drafts[id] !== value) return;   // inzwischen weiter getippt
    const drop = () => { if (U.drafts[id] === value && !timers[id]) { delete U.drafts[id]; draw(); } };
    if (U.pin || U.ctlErr?.at >= t0) drop();
    else { clearTimeout(holds[id]); holds[id] = setTimeout(drop, typeof value === 'number' ? HOLD : HOLD_SWITCH); }
  };
  if (op === 'cancel') { if (U.confirm) delete U.drafts[U.confirm.id]; U.confirm = null; return; }
  if (op === 'confirm') {
    const q = U.confirm; U.confirm = null;
    if (q) sendNum(q.id, q.value, q.note);
    return;
  }
  if (!c) return;
  if (op === 'toggle') ask(!(U.drafts[c.id] ?? c.state === 'on'));
  else if (op === 'pick') { if (ds.val !== c.state) ask(ds.val); }
  else if (op === 'step') {
    const cur = U.drafts[c.id] != null ? U.drafts[c.id] : Number(c.state);
    const next = Math.min(c.max, Math.max(c.min, Math.round((cur + Number(ds.dir) * c.step) / c.step) * c.step));
    U.drafts[c.id] = Number(next.toFixed(3));
    clearTimeout(timers[c.id]); clearTimeout(holds[c.id]);
    timers[c.id] = setTimeout(() => { delete timers[c.id]; const v = U.drafts[c.id]; if (v != null) { ask(v); draw(); } }, SEND_AFTER);
  }
}
