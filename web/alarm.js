// Alarmanlage: Badge auf der Startseite und Ansicht mit den Reitern Anwesend, Abwesend und Steuerung.
// Die Logik läuft in Home Assistant (Automationen „Alarmanlage: …“), hier wird angezeigt und geschaltet.
// Welche Melder, Sirenen, Lichter und Kameras dazugehören, bestimmt dort das Label „Alarmanlage“ (app/alarm.py).
import { esc, snAttr } from './util.js';
import { layoutFor, gridHtml } from './layout.js';
import { controlModal, controlNote, row } from './steuerung.js';
import { homeData, ico } from './start.js';

// Zustand in Home Assistant: [Farbe, Symbol, Erklärung]
const STATES = {
  Anwesend: ['#3DD68C', 'house', 'Die Melder lösen nichts aus.'],
  'Wird scharf': ['#F5B73B', 'clock', 'Zeit zum Verlassen des Hauses.'],
  Nacht: ['#8C9BFF', 'shield', 'Türen, Fenster und Tore werden überwacht, Bewegung im Haus nicht.'],
  Abwesend: ['#5AA9FF', 'shield', 'Alle Melder werden überwacht.'],
  Alarm: ['#EF5350', 'bell', ''],
};
const look = (s) => STATES[s] || ['var(--mute)', 'shield', 'Zustand unbekannt'];
export const TABS = [['an', 'Anwesend'], ['ab', 'Abwesend'], ['st', 'Steuerung']];

/** Badge für die Raumleiste. Der Name ist der Zustand, bei Alarm blinkt es rot. */
export function alarmBadge(D) {
  const A = D.alarm;
  if (!A) return null;
  return { id: 'e-alarm', name: A.state === 'unavailable' || A.state === 'unknown' ? 'Alarm' : A.state, icon: look(A.state)[1], href: '#/alarm', cls: `al-b al-${A.state.toLowerCase().replace(/[^a-z]/g, '')}` };
}

// Regler je Karte im Reiter Steuerung: Rolle, Beschriftung, Hinweis
const CTL = {
  scharf: ['Scharf schalten', [
    ['automatik', 'Automatisch', 'scharf, wenn alle weg sind'],
    ['ausgang', 'Zeit zum Gehen', 'bis alles überwacht wird'],
    ['eingang', 'Zeit beim Heimkommen', 'bis ein Melder Alarm auslöst'],
  ]],
  nacht: ['Nachtmodus', [
    ['nachtmodus', 'Nachts überwachen', 'nur Türen, Fenster, Tore'],
    ['nacht_beginn', 'Beginn', 'wenn jemand zu Hause ist'],
    ['nacht_ende', 'Ende', ''],
  ]],
  reaktion: ['Bei Alarm', [
    ['nachrichten', 'Nachricht aufs Handy', 'mit Kamerabild'],
    ['sirenen', 'Sirenen', ''],
    ['sirenendauer', 'Dauer der Sirenen', ''],
    ['licht', 'Licht einschalten', 'danach wieder wie vorher'],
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

function statusCard(S, U, A) {
  const [color, icon, text] = look(A.state);
  const locked = S.control?.enabled === false || !U.wsOpen || U.ctlBusy === A.id;
  const dis = locked ? ' disabled' : '';
  const alarm = A.state === 'Alarm';
  const armed = A.state === 'Abwesend' || A.state === 'Wird scharf';
  const b = (set, label, on) => `<button type="button" class="nav3d al-m" data-act="al:set" data-val="${set}" aria-pressed="${on}"${dis}>${label}</button>`;
  const mode = A.ctl.automatik ? (A.ctl.automatik.state === 'on' ? 'Automatisch nach Anwesenheit' : 'Von Hand geschaltet') : '';
  const lock = A.pin?.on ? 'PIN aktiv' : '';
  const sub = alarm ? `Ausgelöst: ${esc(A.trigger || 'unbekannt')}` : A.state === 'Wird scharf' && A.ctl.ausgang ? `Scharf nach ${Number(A.ctl.ausgang.state)} Min.` : text;
  const btns = alarm
    ? `<button type="button" class="nav3d al-m al-q" data-act="al:quit"${dis}>Alarm quittieren</button>`
    : `${b('Anwesend', 'Anwesend', A.state === 'Anwesend')}${b('Wird scharf', 'Abwesend', armed)}${b('Nacht', 'Nacht', A.state === 'Nacht')}`;
  return `<section class="card al-s${alarm ? ' alarm' : ''}" style="flex:1 1 0;min-width:0;--c:${color}"><div class="al-h"><span class="al-i">${ico(icon, 26)}</span><span class="al-t"><b>${esc(A.state)}</b><span class="k">${[since(A.since), mode, lock].filter(Boolean).join(' · ')}</span></span></div>
<span class="al-x">${sub}</span><div class="al-ms">${btns}</div></section>`;
}

function personenCard(D, A) {
  const list = D.persons.filter((p) => A.persons.includes(p.entity_id));
  const rows = list.map((p) => `<a class="st-t" href="#/karte/${esc(p.id)}" style="text-decoration:none;color:var(--text);--c:${esc(p.color)}"><span class="st-av">${esc(p.initials)}</span><span class="st-tt"><b>${esc(p.name)}</b><span class="k">${esc(p.state)}</span></span><i class="st-kd" style="background:${p.home ? '#3DD68C' : 'var(--mute)'}"></i></a>`).join('');
  return box('Personen', `<div class="st-tiles">${rows || '<span class="k">Keine Person hat das Label Alarmanlage.</span>'}</div>`, count(`${list.filter((p) => p.home).length} von ${list.length} da`));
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

function offenCard(A) {
  const all = A.items.filter((x) => ['contact', 'lock'].includes(x.kind)).sort(order);
  const open = all.filter((x) => x.on), lost = all.filter((x) => !x.ok);
  const body = `${open.length || lost.length || !all.length ? '' : okLine('Alles geschlossen und verriegelt')}<div class="st-tiles">${all.map(tile).join('') || '<span class="k">Keine Türen oder Fenster mit dem Label Alarmanlage.</span>'}</div>`;
  return box('Türen, Fenster und Schlösser', body, `${open.length ? count(`${open.length} offen`, 'rgba(245,183,59,.28)') : ''}${lost.length ? count(`${lost.length} ohne Verbindung`, 'rgba(239,83,80,.30)') : ''}`);
}

function melderCard(A) {
  const list = A.items.filter((x) => ['contact', 'motion', 'other'].includes(x.kind));
  const groups = [['Türen, Fenster, Tore', (x) => x.kind === 'contact'], ['Bewegung im Haus', (x) => x.kind === 'motion' && !x.outside], ['Draußen', (x) => x.kind === 'motion' && x.outside], ['Weitere', (x) => x.kind === 'other']];
  const body = groups.map(([name, f]) => { const g = list.filter(f).sort(order); return g.length ? `<span class="k al-g">${name}</span>${g.map(tile).join('')}` : ''; }).join('');
  const lost = list.filter((x) => !x.ok).length;
  return box('Überwachte Melder', `<div class="st-tiles">${body || '<span class="k">Noch kein Melder hat das Label Alarmanlage.</span>'}</div>`, `${count(list.length)}${lost ? count(`${lost} ohne Verbindung`, 'rgba(239,83,80,.30)') : ''}`);
}

function folgenCard(A) {
  const on = (r) => A.ctl[r]?.state === 'on';
  const n = (k) => A.items.filter((x) => x.kind === k).length;
  const line = (icon, name, sub, active) => `<div class="st-t"><span class="st-ti${active ? ' on' : ''}">${ico(icon, 16)}</span><span class="st-tt"><b>${name}</b><span class="k">${sub}</span></span><span class="pill" style="${active ? 'background:rgba(61,214,140,.16);color:#3DD68C' : 'background:var(--tile);color:var(--mute)'}">${active ? 'An' : 'Aus'}</span></div>`;
  const last = A.trigger ? `<span class="k" style="flex:none">Letzter Auslöser: ${esc(A.trigger)}</span>` : '';
  return box('Das passiert bei Alarm', `<div class="st-tiles">${line('bell', 'Nachricht', `mit Bild, ${n('camera')} Kameras`, on('nachrichten'))}${line('vol', 'Sirenen', `${n('siren')} Stück`, on('sirenen'))}${line('bulb', 'Licht', `${n('light')} Lampen`, on('licht'))}</div>${last}`);
}

/** Uhrzeit mit Minus und Plus in Schritten von 15 Minuten. */
function timeRow(c, U, locked) {
  const v = U.alTime?.[c.id] ?? String(c.state).slice(0, 5);
  const btn = (dir, label, sign) => `<button type="button" class="nav3d" data-act="al:time" data-id="${esc(c.id)}" data-dir="${dir}" aria-label="${esc(c.label)} ${label}"${locked ? ' disabled' : ''} style="justify-content:center;padding:0;border-radius:10px;width:36px;height:36px;font-size:20px;color:var(--text)">${sign}</button>`;
  return `<div style="display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 0;border-top:1px solid var(--line)"><div style="display:flex;flex-direction:column;min-width:0;flex:1"><span style="font-size:13px;font-weight:600">${esc(c.label)}</span><span class="k">${esc(c.hint)}</span></div><div style="display:flex;align-items:center;gap:6px;flex:none">${btn(-1, 'früher', '−')}<span class="num" style="min-width:64px;text-align:center;font-size:16px">${esc(v)}</span>${btn(1, 'später', '+')}</div></div>`;
}

function ctlCard(S, U, A, id, phone) {
  const locked = S.control?.enabled === false || !U.wsOpen;
  const list = alarmControls(S);
  const [title, rows] = CTL[id];
  const html = rows.map(([r]) => {
    const c = list.find((x) => x.role === `al-${r}`);
    if (!c) return '';
    return c.domain === 'input_datetime' ? timeRow(c, U, locked) : row(c, U, locked, { label: c.label, hint: c.hint });
  }).join('');
  const foot = {
    scharf: 'Ist „Automatisch“ aus, schaltest du nur von Hand: in den Reitern Anwesend und Abwesend.',
    nacht: 'Zu Beginn schaltet die Anlage auf „Nacht“, am Ende wieder auf „Anwesend“.',
    reaktion: '',
  }[id];
  const test = id === 'reaktion' && A.ctl.test ? `<button type="button" class="nav3d" data-act="al:test"${locked || A.ctl.nachrichten?.state !== 'on' ? ' disabled' : ''} style="justify-content:center;height:40px;border-radius:12px;margin-top:8px;flex:none">Testnachricht schicken</button>` : '';
  const off = id === 'scharf' && S.control?.enabled === false ? '<span class="k">Die Steuerung ist in den Einstellungen ausgeschaltet.</span>' : '';
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow-y:${phone ? 'visible' : 'auto'}"><span class="lbl" style="margin-bottom:4px">${title}</span>${off}${html || '<span class="k" style="padding:12px 0">In Home Assistant nicht gefunden.</span>'}${test}${foot ? `<span class="k" style="line-height:1.5;padding-top:8px">${foot}</span>` : ''}</section>`;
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
    U.pin = { title: `PIN-Steuerung ${pin.on ? 'ausschalten' : 'einschalten'}`, hint: 'PIN eingeben', digits: '', err: '', busy: false, run: async (p) => (await pinCall(U, op, p)) || done(U, `PIN-Steuerung ${pin.on ? 'aus' : 'ein'}`) };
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
  const sw = `<button type="button" data-act="al:pin" data-val="toggle"${dis} role="switch" aria-checked="${on}" aria-label="PIN-Steuerung" style="flex:none;width:52px;height:30px;border-radius:15px;border:0;padding:3px;display:flex;align-items:center;justify-content:${on ? 'flex-end' : 'flex-start'};background:${on ? 'var(--accent)' : 'var(--track, rgba(255,255,255,.14))'}"><i style="width:24px;height:24px;border-radius:50%;background:#fff;display:block"></i></button>`;
  const change = A.pin?.set ? `<button type="button" class="nav3d" data-act="al:pin" data-val="change"${dis} style="justify-content:center;height:36px;padding:0 14px;border-radius:10px;font-size:13px;flex:none">Ändern</button>` : '';
  const line = (label, hint, ctl) => `<div style="display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 0;border-top:1px solid var(--line)"><div style="display:flex;flex-direction:column;min-width:0;flex:1"><span style="font-size:13px;font-weight:600">${label}</span><span class="k">${hint}</span></div>${ctl}</div>`;
  return `<section class="card" style="flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow-y:${phone ? 'visible' : 'auto'}"><span class="lbl" style="margin-bottom:4px">PIN-Steuerung</span>${line('PIN abfragen', 'beim Ausschalten und Ändern', sw)}${change ? line('PIN', '4 Ziffern', change) : ''}<span class="k" style="line-height:1.5;padding-top:8px">${on ? 'Abwesend schalten geht aus „Anwesend“ ohne PIN.' : A.pin?.set ? 'PIN vergessen? Mit „Ändern“ eine neue wählen.' : 'Beim Einschalten wählst du deine PIN.'}</span></section>`;
}

// --- Seite ------------------------------------------------------------------------------------

export function alarmHtml(S, U, profile = 'tablet') {
  const D = homeData(S), A = D.alarm, phone = profile === 'phone';
  const back = `<a class="nav3d" href="#/start" aria-label="Zurück zur Startseite" style="height:38px;padding:0 12px 0 8px;border-radius:12px;flex:none"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>${phone ? '' : 'Start'}</a>`;
  if (!A) return `<main style="flex:1;display:flex;flex-direction:column;gap:14px;padding:14px"><div>${back}</div><section class="card" style="padding:26px;text-align:center"><b style="font-size:18px">Keine Alarmanlage gefunden</b><p class="k">In Home Assistant fehlt der Helfer für den Zustand (entities.alarm_zustand in settings.yaml).</p></section></main>`;
  const tab = TABS.some((t) => t[0] === U.alTab) ? U.alTab : ['Abwesend', 'Wird scharf', 'Alarm'].includes(A.state) ? 'ab' : 'an';
  const tabs = TABS.map(([id, label]) => `<button type="button" role="tab" class="nav3d" aria-selected="${tab === id}" data-act="al:tab" data-val="${id}" style="justify-content:center;flex:none;height:38px;padding:0 ${phone ? 14 : 20}px;border-radius:11px">${label}</button>`).join('');
  const bar = `<div style="flex:0 0 ${phone ? 'auto' : '50px'};display:flex;align-items:center;gap:${phone ? 8 : 12}px">${back}<div role="tablist" aria-label="Alarmanlage" style="display:flex;gap:8px;padding:5px 7px 8px;border-radius:16px;background:var(--tile);${phone ? 'overflow-x:auto;min-width:0' : ''}">${tabs}</div>${phone ? '' : controlNote(U)}</div>`;
  const cards = {
    status: () => statusCard(S, U, A), personen: () => personenCard(D, A), offen: () => offenCard(A), melder: () => melderCard(A), folgen: () => folgenCard(A),
    scharf: () => ctlCard(S, U, A, 'scharf', phone), nacht: () => ctlCard(S, U, A, 'nacht', phone), reaktion: () => ctlCard(S, U, A, 'reaktion', phone), pin: () => pinCard(U, A, phone),
  };
  const grid = gridHtml(profile, layoutFor(profile, `alarm-${tab}`), (id) => cards[id]?.() || '', { inner: true });
  return `<main style="position:relative;flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;flex-direction:column;gap:${phone ? 10 : 14}px;padding:${phone ? 12 : 14}px;box-sizing:border-box">${bar}${phone && U.ctlErr ? controlNote(U) : ''}${grid}${controlModal(U)}${pinPad(U)}</main>`;
}

const timers = {};
/** Tipp in der Ansicht. send(id, value, text) schickt den Befehl über /api/control. */
export function alarmAction(U, S, op, ds, send, draw) {
  const D = homeData(S), A = D.alarm;
  if (op === 'tab') { U.alTab = ds.val; return; }
  if (op === 'key') { pinKey(U, ds.val, draw); return; }
  if (!A) return;
  if (op === 'set') { if (ds.val !== A.state && !(ds.val === 'Wird scharf' && A.state === 'Abwesend')) send(A.id, ds.val, ds.val); }
  // Ist niemand da, geht es nach dem Quittieren gleich wieder scharf
  else if (op === 'quit') { const home = D.persons.some((p) => A.persons.includes(p.entity_id) && p.home); send(A.id, home ? 'Anwesend' : 'Wird scharf', 'Alarm quittiert'); }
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
