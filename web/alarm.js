// Alarmanlage: Badge auf der Startseite und eine Ansicht: links schalten, rechts die Melder.
// Was man nur einmal einstellt (Reaktion, Nacht, Zeiten, PIN), liegt hinter „Einstellungen“.
// Die Logik läuft in Home Assistant (Automationen „Alarmanlage: …“), hier wird angezeigt und geschaltet.
// Welche Melder, Sirenen, Lichter und Kameras dazugehören, bestimmt dort das Label „Alarmanlage“ (app/alarm.py).
import { esc, snAttr } from './util.js';
import { layoutFor, gridHtml } from './layout.js';
import { controlModal, controlNote, row } from './steuerung.js';
import { homeData, ico } from './start.js';
import { helpLabel } from './hilfe.js';

// Zustand in Home Assistant: [Farbe, Symbol, Überschrift, Erklärung, Name des Badges].
// Die Namen in Home Assistant („Anwesend“, „Wird scharf“ …) bleiben, hier steht, was sie bedeuten.
const STATES = {
  Anwesend: ['#3DD68C', 'house', 'Aus', 'Türen, Fenster und Bewegung lösen keinen Alarm aus.', 'Alarm aus'],
  'Wird scharf': ['#F5B73B', 'clock', 'Geht gleich an', 'Jetzt das Haus verlassen.', 'Alarm startet'],
  Nacht: ['#8C9BFF', 'shield', 'An für die Nacht', 'Türen, Fenster und Tore werden überwacht. Im Haus kannst du dich frei bewegen.', 'Alarm Nacht'],
  Abwesend: ['#5AA9FF', 'shield', 'An', 'Türen, Fenster und Bewegung werden überwacht.', 'Alarm an'],
  Alarm: ['#EF5350', 'bell', 'Alarm', '', 'Alarm!'],
};
const look = (s) => STATES[s] || ['var(--mute)', 'shield', 'Nicht erreichbar', 'Home Assistant meldet gerade keinen Zustand.', 'Alarm'];

/** Badge für die Raumleiste. Der Name sagt, ob sie an ist, bei Alarm blinkt es rot. */
export function alarmBadge(D) {
  const A = D.alarm;
  if (!A) return null;
  return { id: 'e-alarm', name: look(A.state)[4], icon: look(A.state)[1], href: '#/alarm', cls: `al-b al-${A.state.toLowerCase().replace(/[^a-z]/g, '')}` };
}

// Regler je Karte: Rolle, Beschriftung, Hinweis, nur sichtbar wenn dieser Schalter an ist.
// „haupt“ steht in der Ansicht, der Rest hinter „Einstellungen“.
const CTL = {
  haupt: ['', [['automatik', 'Automatisch ein und aus', 'an, wenn alle weg sind']]],
  reaktion: ['Was passiert bei Alarm?', [
    ['nachrichten', 'Nachricht aufs Handy', 'mit Kamerabild'],
    ['licht', 'Licht geht an', 'danach wieder wie vorher'],
    ['sirenen', 'Sirenen heulen', 'drinnen und draußen'],
    ['sirenendauer', 'Sirenen hören auf nach', '', 'sirenen'],
  ]],
  nacht: ['Nachts, wenn jemand da ist', [
    ['nachtmodus', 'Nachts einschalten', 'nur Türen, Fenster und Tore'],
    ['nacht_beginn', 'Von', '', 'nachtmodus'],
    ['nacht_ende', 'Bis', '', 'nachtmodus'],
  ]],
  scharf: ['Zeit beim Gehen und Kommen', [
    ['ausgang', 'Beim Gehen', 'so lange hast du, bis sie an ist'],
    ['eingang', 'Beim Heimkommen', 'so lange hast du zum Ausschalten'],
  ]],
};

/** Alle Regler mit Beschriftung, für die gemeinsame Bedienung in web/steuerung.js. */
export function alarmControls(S) {
  const have = S.home?.alarm?.ctl || {};
  return Object.values(CTL).flatMap(([, rows]) => rows.filter(([r]) => have[r]).map(([r, label, hint]) => ({ ...have[r], role: `al-${r}`, label, hint })));
}

const pad = (n) => String(n).padStart(2, '0');
function since(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t), today = new Date().toDateString() === d.toDateString();
  return `seit ${today ? '' : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. `}${pad(d.getHours())}:${pad(d.getMinutes())} Uhr`;
}

const box = (title, body, right = '') => `<section class="card st-lcol" style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:10px"><div style="display:flex;align-items:center;gap:8px;flex:none"><span class="lbl">${title}</span>${right}</div>${body}</section>`;
const count = (n, tone = 'var(--tile)') => `<span class="pill" style="background:${tone};color:var(--text)">${n}</span>`;
const okLine = (text) => `<div class="al-ok">${ico('check', 18)}<span>${text}</span></div>`;

// --- Karten -----------------------------------------------------------------------------------

const line = (label, hint, ctl) => `<div style="display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 0;border-top:1px solid var(--line)"><div style="display:flex;flex-direction:column;min-width:0;flex:1"><span style="font-size:13px;font-weight:600">${label}</span><span class="k">${hint}</span></div>${ctl}</div>`;
const toggle = (act, on, label, dis) => `<button type="button" ${act}${dis} role="switch" aria-checked="${on}" aria-label="${label}" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track, rgba(255,255,255,.14))'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;

const isOn = (c, U) => !!c && (U.drafts[c.id] ?? c.state === 'on');

/** Ist sie an, wann geht sie an, und was passiert dann: in dieser Reihenfolge. */
function statusCard(S, U, D, A) {
  const [color, icon, title, text] = look(A.state);
  const off = S.control?.enabled === false || !U.wsOpen;
  const busy = U.ctlBusy === A.id, dis = off || busy ? ' disabled' : '';
  const alarm = A.state === 'Alarm', armed = ['Abwesend', 'Wird scharf', 'Nacht'].includes(A.state);
  const auto = alarmControls(S).find((c) => c.role === 'al-automatik');
  const isAuto = isOn(auto, U);
  const night = isAuto && isOn(A.ctl.nachtmodus, U) && A.ctl.nacht_beginn;
  const sub = alarm ? `Ausgelöst: ${esc(A.trigger || 'unbekannt')}`
    : A.state === 'Wird scharf' && A.ctl.ausgang ? `${text} In ${Number(A.ctl.ausgang.state)} Min. wird alles überwacht.`
      : A.state === 'Anwesend' && isAuto ? `Geht an, sobald alle weg sind${night ? `, und nachts ab ${esc(String(A.ctl.nacht_beginn.state).slice(0, 5))} Uhr` : ''}.` : text;
  const btn = (act, label, cls = '') => `<button type="button" class="nav3d al-m${cls}" ${act}${dis}>${label}</button>`;
  // Bei „Automatisch“ gibt es keinen zweiten Einschalter, ausschalten geht immer
  const main = alarm ? btn('data-act="al:quit"', 'Alarm beenden', ' al-q')
    : armed ? btn('data-act="al:set" data-val="Anwesend"', busy ? 'Wird ausgeschaltet …' : 'Ausschalten')
      : !isAuto && A.state === 'Anwesend' ? btn('data-act="al:set" data-val="Wird scharf"', busy ? 'Wird eingeschaltet …' : 'Einschalten', ' al-on') : '';
  const who = D.persons.filter((p) => A.persons.includes(p.entity_id));
  const names = (home) => who.filter((p) => p.home === home).map((p) => esc(p.name)).join(', ');
  const does = [['nachrichten', 'Nachricht aufs Handy'], ['licht', 'Licht geht an'], ['sirenen', 'Sirenen heulen']].filter(([r]) => A.ctl[r]);
  const any = does.some(([r]) => isOn(A.ctl[r], U));
  const todo = does.map(([r, label]) => { const on = isOn(A.ctl[r], U); return `<span class="al-do${on ? ' on' : ''}">${on ? ico('check', 16) : '<i>–</i>'}${label}${on ? '' : '<span class="k">aus</span>'}</span>`; }).join('');
  const info = (k, v) => (v ? `<span class="k">${k}</span><span>${v}</span>` : '');
  return `<section class="card al-s${alarm ? ' alarm' : ''}" style="flex:1 1 0;min-width:0;--c:${color}"><div class="al-h"><span class="al-i">${ico(icon, 26)}</span><span class="al-t"><span class="k">Alarmanlage</span><b>${title}</b></span></div>
<span class="al-x">${sub}</span>${off && S.control?.enabled === false ? '<span class="k">Die Steuerung ist in den Einstellungen ausgeschaltet.</span>' : ''}<div class="al-sw">${main}${auto ? row(auto, U, off, { label: auto.label, hint: auto.hint }) : ''}</div>
<div class="al-w"><span class="lbl">Was passiert bei Alarm?</span>${any || !does.length ? '' : '<span class="al-warn">Noch nichts: alles ist ausgeschaltet.</span>'}${todo}${any ? '' : '<button type="button" class="nav3d al-m" style="margin-top:4px" data-act="al:view">Jetzt einrichten</button>'}</div>
<div class="al-in">${info('Zu Hause', names(true))}${info('Unterwegs', names(false))}${info(title, since(A.since))}${alarm ? '' : info('Letzter Alarm', esc(A.trigger))}</div></section>`;
}

const NAMES = { contact: ['Offen', 'Zu'], lock: ['Entriegelt', 'Verriegelt'], motion: ['Bewegung', 'Ruhig'], siren: ['An', 'Bereit'], light: ['An', 'Bereit'], camera: ['Bereit', 'Bereit'], other: ['An', 'Aus'] };
const ICON = { lock: 'lock', motion: 'motion', siren: 'bell', light: 'bulb', camera: 'camera', other: 'gauge' };
const iconOf = (x) => ICON[x.kind] || (x.class === 'window' || x.class === 'opening' ? 'window' : x.class.startsWith('garage') ? 'garage' : 'door');

function tile(x) {
  const warn = x.on && ['contact', 'lock'].includes(x.kind);
  const txt = !x.ok ? 'Offline' : NAMES[x.kind][x.on ? 0 : 1];
  const tone = !x.ok ? 'background:rgba(239,83,80,.2);color:#EF5350' : warn ? 'background:rgba(245,183,59,.25);color:#F5B73B' : x.on ? 'background:rgba(90,169,255,.2);color:#5AA9FF' : 'background:rgba(61,214,140,.16);color:#3DD68C';
  const note = ['contact', 'motion', 'other'].includes(x.kind) && !x.watched ? 'löst keinen Alarm aus: Anzeigeart in Home Assistant auf Tür oder Fenster stellen' : x.outside && x.kind === 'motion' ? 'draußen, nur Nachricht' : '';
  const act = x.id.startsWith('binary_sensor.') ? snAttr([x.id], `${x.name} · ${x.room}`) : ` data-act="ent:${esc(x.id)}" role="button" tabindex="0" aria-label="${esc(x.name)}"`;
  return `<div class="st-t${warn || !x.ok ? ' on' : ''}"${act} style="cursor:pointer"><span class="st-ti${!x.ok ? ' bad' : warn ? ' warn' : ''}">${ico(iconOf(x), 16)}</span><span class="st-tt"><b>${esc(x.name.replace(/melder\b/, "\u00admelder"))}</b><span class="k">${esc([x.room, note].filter(Boolean).join(' · '))}</span></span><span class="pill" style="${tone};white-space:nowrap">${txt}</span></div>`;
}
const rank = (x) => (!x.ok ? 0 : x.on ? 1 : 2);
const order = (a, b) => rank(a) - rank(b) || a.room.localeCompare(b.room, 'de') || a.name.localeCompare(b.name, 'de');

/** Was überwacht wird: zuerst, was Aufmerksamkeit braucht, dann Türen und Fenster, dann Bewegung. */
function melderCard(A) {
  const list = A.items.filter((x) => ['contact', 'lock', 'motion', 'other'].includes(x.kind)).sort(order);
  const care = list.filter((x) => !x.ok || (x.on && ['contact', 'lock'].includes(x.kind)));
  const rest = list.filter((x) => !care.includes(x));
  const move = rest.filter((x) => x.kind === 'motion'), doors = rest.filter((x) => x.kind !== 'motion');
  const group = (name, g) => (g.length ? `<span class="k al-g">${name}</span>${g.map(tile).join('')}` : '');
  const open = care.filter((x) => x.ok).length, lost = care.length - open;
  const body = list.length ? `${group('Bitte prüfen', care)}${group('Türen, Fenster und Schlösser', doors)}${group('Bewegung (nachts nicht überwacht)', move)}` : '<span class="k">Noch nichts hat in Home Assistant das Label Alarmanlage.</span>';
  return box('Was wird überwacht?', `${care.length || !list.length ? '' : okLine('Alles geschlossen und verriegelt')}<div class="st-tiles">${body}</div>`, `${open ? count(`${open} offen`, 'rgba(245,183,59,.28)') : ''}${lost ? count(`${lost} ohne Verbindung`, 'rgba(239,83,80,.30)') : ''}`);
}

/** Uhrzeit mit Minus und Plus in Schritten von 15 Minuten. */
function timeRow(c, U, locked) {
  const v = U.alTime?.[c.id] ?? String(c.state).slice(0, 5);
  const btn = (dir, label, sign) => `<button type="button" class="nav3d" data-act="al:time" data-id="${esc(c.id)}" data-dir="${dir}" aria-label="${esc(c.label)} ${label}"${locked ? ' disabled' : ''} style="justify-content:center;padding:0;border-radius:10px;width:36px;height:36px;font-size:20px;color:var(--text)">${sign}</button>`;
  return `<div style="display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 0;border-top:1px solid var(--line)"><div style="display:flex;flex-direction:column;min-width:0;flex:1"><span style="font-size:13px;font-weight:600">${helpLabel(c.role, c.label)}</span><span class="k">${esc(c.hint)}</span></div><div style="display:flex;align-items:center;gap:6px;flex:none">${btn(-1, 'früher', '−')}<span class="num" style="min-width:64px;text-align:center;font-size:16px">${esc(v)}</span>${btn(1, 'später', '+')}</div></div>`;
}

function ctlCard(S, U, A, id, phone) {
  const locked = S.control?.enabled === false || !U.wsOpen;
  const list = alarmControls(S);
  const [title, rows] = CTL[id];
  const html = rows.map(([r, , , needs]) => {
    const c = list.find((x) => x.role === `al-${r}`);
    // Was ohne den Schalter darüber nichts bewirkt, erscheint erst mit ihm
    if (!c || (needs && !isOn(A.ctl[needs], U))) return '';
    return c.domain === 'input_datetime' ? timeRow(c, U, locked) : row(c, U, locked, { label: c.label, hint: c.hint });
  }).join('');
  const warn = id === 'nacht' && isOn(A.ctl.nachtmodus, U) && A.ctl.automatik && !isOn(A.ctl.automatik, U) ? 'Wirkt nur, wenn „Automatisch ein und aus“ an ist.' : '';
  const foot = id === 'nacht' ? 'Bewegung im Haus löst nachts keinen Alarm aus.' : '';
  const test = id === 'reaktion' && A.ctl.test ? `<button type="button" class="nav3d" data-act="al:test"${locked || !isOn(A.ctl.nachrichten, U) ? ' disabled' : ''} style="justify-content:center;height:40px;border-radius:12px;margin-top:8px;flex:none">Nachricht jetzt testen</button>` : '';
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow-y:${phone ? 'visible' : 'auto'}"><span class="lbl" style="margin-bottom:4px">${title}</span>${html || '<span class="k" style="padding:12px 0">In Home Assistant nicht gefunden.</span>'}${test}${warn ? `<span class="al-warn" style="padding-top:8px">${warn}</span>` : ''}${foot ? `<span class="k" style="line-height:1.5;padding-top:8px">${foot}</span>` : ''}</section>`;
}

// --- PIN --------------------------------------------------------------------------------------
// Geprüft wird im Backend (app/alarm_pin.py). Hier steht nur, wann gefragt wird.

const PIN_MEM_MS = 60000;   // so lange gilt die Eingabe für weitere Einstellungen, damit nicht jeder Tipp fragt

/** null = keine PIN nötig, true = fragen, sonst die gerade eben eingegebene PIN. */
export function pinNeed(U, id, value) {
  const A = U.S?.home?.alarm;
  if (!A?.pin?.on) return null;
  if (id === A.id) return A.state === 'Anwesend' || A.state === value ? null : true;
  if (id === A.ctl.test?.id || !Object.values(A.ctl).some((c) => c.id === id)) return null;
  return U.pinMem && Date.now() - U.pinMem.at < PIN_MEM_MS ? U.pinMem.pin : true;
}

/** Eingabefeld öffnen. run(pin) gibt null zurück oder die Meldung, warum es nicht ging. */
export function askPin(U, title, run, draw, err = '') { U.pin = { title, hint: 'PIN eingeben', run, digits: '', err, busy: false, keep: true }; }

async function pinCall(U, op, pin, neu) {
  try {
    const r = await fetch(U.api('api/alarm/pin'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, pin, new: neu }) });
    return r.ok ? null : (await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`;
  } catch { return 'Keine Verbindung'; }
}

const done = (U, text) => { const d = new Date(); U.pinMem = null; U.lastCtl = { text: `${text} · ${pad(d.getHours())}:${pad(d.getMinutes())}`, at: Date.now() }; return null; };

/** Neue PIN zweimal eingeben lassen. old = bisherige PIN, falls der Schutz an ist. */
function newPin(U, old) {
  const first = (err = '') => ({ title: 'Neue PIN', hint: '4 Ziffern wählen', digits: '', err, busy: false, run: (a) => {
    U.pin = { title: 'Neue PIN', hint: 'Zur Sicherheit wiederholen', digits: '', err: '', busy: false, run: async (b) => {
      if (a !== b) { U.pin = first('Die Eingaben waren verschieden'); return null; }
      return (await pinCall(U, 'set', old, a)) || done(U, 'PIN');
    } };
    return null;
  } });
  U.pin = first();
}

function pinSetup(U, A, what) {
  const pin = A.pin || {};
  if (what === 'toggle' && pin.set) {
    const op = pin.on ? 'disable' : 'enable';
    U.pin = { title: pin.on ? 'PIN nicht mehr verlangen' : 'PIN verlangen', hint: 'PIN eingeben', digits: '', err: '', busy: false, run: async (p) => (await pinCall(U, op, p)) || done(U, `PIN ${pin.on ? 'aus' : 'ein'}`) };
  } else if (pin.on) {
    U.pin = { title: 'PIN ändern', hint: 'Bisherige PIN eingeben', digits: '', err: '', busy: false, run: async (p) => { const e = await pinCall(U, 'check', p); if (!e) newPin(U, p); return e; } };
  } else newPin(U);
}

/** Taste auf dem Feld oder der Tastatur. Gibt true zurück, wenn sie zum Feld gehört. */
export function pinKey(U, key, draw) {
  const P = U.pin;
  if (!P) return false;
  if (key === 'Escape') { U.pin = null; return true; }
  if (P.busy) return /^\d$|^Backspace$/.test(key);
  if (key === 'Backspace') { P.digits = P.digits.slice(0, -1); return true; }
  if (!/^\d$/.test(key)) return false;
  P.digits += key; P.err = '';
  if (P.digits.length === 4) {
    const pin = P.digits;
    P.busy = true;
    Promise.resolve(P.run(pin)).then((err) => {
      if (err) { P.err = err; P.digits = ''; P.busy = false; U.pinMem = null; }
      else {
        if (P.keep) U.pinMem = { pin, at: Date.now() };
        if (U.pin === P) U.pin = null;    // sonst folgt schon der nächste Schritt
      }
      draw();
    });
  }
  return true;
}

function pinPad(U) {
  const P = U.pin;
  if (!P) return '';
  const key = (k, label, text) => `<button type="button" class="nav3d al-k" data-act="al:key" data-val="${k}" aria-label="${label}"${P.busy && k !== 'Escape' ? ' disabled' : ''}>${text}</button>`;
  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => key(n, n, n)).join('');
  const dots = [0, 1, 2, 3].map((i) => `<i class="${i < P.digits.length ? 'on' : ''}"></i>`).join('');
  return `<div class="al-pin"><div role="dialog" aria-modal="true" aria-label="${esc(P.title)}" class="card"><b style="font-size:17px">${esc(P.title)}</b><span class="k" style="font-size:13px">${esc(P.hint)}</span>
<div class="al-d" role="img" aria-label="${P.digits.length} von 4 Ziffern eingegeben">${dots}</div><span class="al-e" role="alert">${esc(P.err)}</span>
<div class="al-ks">${keys}${key('Escape', 'Abbrechen', '×')}${key(0, 0, 0)}${key('Backspace', 'Letzte Ziffer löschen', '←')}</div></div></div>`;
}

function pinCard(U, A, phone) {
  const on = !!A.pin?.on, dis = U.wsOpen ? '' : ' disabled';
  const sw = toggle('data-act="al:pin" data-val="toggle"', on, 'PIN verlangen', dis);
  const change = A.pin?.set ? `<button type="button" class="nav3d" data-act="al:pin" data-val="change"${dis} style="justify-content:center;height:36px;padding:0 14px;border-radius:10px;font-size:13px;flex:none">Ändern</button>` : '';
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow-y:${phone ? 'visible' : 'auto'}"><span class="lbl" style="margin-bottom:4px">PIN</span>${line('PIN verlangen', 'zum Ausschalten und für Änderungen', sw)}${change ? line('PIN ändern', '4 Ziffern', change) : ''}<span class="k" style="line-height:1.5;padding-top:8px">${on ? 'Einschalten geht ohne PIN.' : A.pin?.set ? 'PIN vergessen? Mit „Ändern“ eine neue wählen.' : 'Beim Einschalten wählst du deine PIN.'}</span></section>`;
}

// --- Seite ------------------------------------------------------------------------------------

export function alarmHtml(S, U, profile = 'tablet') {
  const D = homeData(S), A = D.alarm, phone = profile === 'phone';
  const back = `<a class="nav3d" href="#/start" aria-label="Zurück zur Startseite" style="height:38px;padding:0 12px 0 8px;border-radius:12px;flex:none"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>${phone ? '' : 'Start'}</a>`;
  if (!A) return `<main style="flex:1;display:flex;flex-direction:column;gap:14px;padding:14px"><div>${back}</div><section class="card" style="padding:26px;text-align:center"><b style="font-size:18px">Keine Alarmanlage gefunden</b><p class="k">In Home Assistant fehlt der Helfer für den Zustand (entities.alarm_zustand in settings.yaml).</p></section></main>`;
  const set = !!U.alSet;
  const gear = `<button type="button" class="nav3d" data-act="al:view" aria-pressed="${set}" aria-label="Alarm-Einstellungen" style="height:38px;padding:0 14px;border-radius:12px;flex:none;margin-left:${!phone && controlNote(U) ? '0' : 'auto'}">${set ? 'Fertig' : `${ico('gear', 16)}Einstellungen`}</button>`;
  const bar = `<div style="flex:0 0 ${phone ? 'auto' : '50px'};display:flex;align-items:center;gap:${phone ? 8 : 12}px">${back}<b style="font-size:17px">${set ? 'Alarm-Einstellungen' : 'Alarmanlage'}</b>${phone ? '' : controlNote(U)}${gear}</div>`;
  const cards = {
    status: () => statusCard(S, U, D, A), melder: () => melderCard(A), pin: () => pinCard(U, A, phone),
    scharf: () => ctlCard(S, U, A, 'scharf', phone), nacht: () => ctlCard(S, U, A, 'nacht', phone), reaktion: () => ctlCard(S, U, A, 'reaktion', phone),
  };
  const grid = gridHtml(profile, layoutFor(profile, set ? 'alarm-st' : 'alarm'), (id) => cards[id]?.() || '', { inner: true });
  return `<main style="position:relative;flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;flex-direction:column;gap:${phone ? 10 : 14}px;padding:${phone ? 12 : 14}px;box-sizing:border-box">${bar}${phone && U.ctlErr ? controlNote(U) : ''}${grid}${controlModal(U)}${pinPad(U)}</main>`;
}

const timers = {};
/** Tipp in der Ansicht. send(id, value, text) schickt den Befehl über /api/control. */
export function alarmAction(U, S, op, ds, send, draw) {
  const D = homeData(S), A = D.alarm;
  if (op === 'view') { U.alSet = !U.alSet; return; }
  if (op === 'key') { pinKey(U, ds.val, draw); return; }
  if (!A) return;
  if (op === 'set') send(A.id, ds.val, ds.val === 'Anwesend' ? 'Alarm aus' : 'Alarm ein');
  // Ist niemand da, geht es nach dem Quittieren gleich wieder scharf
  else if (op === 'quit') { const home = D.persons.some((p) => A.persons.includes(p.entity_id) && p.home); send(A.id, home ? 'Anwesend' : 'Wird scharf', 'Alarm beendet'); }
  else if (op === 'pin') pinSetup(U, A, ds.val, draw);
  else if (op === 'test') send(A.ctl.test.id, true, 'Testnachricht');
  else if (op === 'time') {
    const c = Object.values(A.ctl).find((x) => x.id === ds.id);
    if (!c) return;
    U.alTime = U.alTime || {};
    const [h, m] = (U.alTime[c.id] ?? String(c.state).slice(0, 5)).split(':').map(Number);
    const t = (((h * 60 + m + Number(ds.dir) * 15) % 1440) + 1440) % 1440;
    const v = `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
    U.alTime[c.id] = v;
    // Erst schicken, wenn einen Moment nicht mehr getippt wurde
    clearTimeout(timers[c.id]);
    timers[c.id] = setTimeout(async () => { await send(c.id, v, `Uhrzeit ${v}`); setTimeout(() => { if (U.alTime[c.id] === v) { delete U.alTime[c.id]; draw(); } }, 1500); }, 900);
  }
}
