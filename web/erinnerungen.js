// Einstellungen → Hinweise: automatische Hinweise (home.hints) und Regeln für Erinnerungen aus dem Kalender (home.reminders in settings.yaml).
// Eine Regel: Stichwort im Termintitel, Vorlauf in Stunden, Text hinter dem Titel (z. B. „rausstellen“).
import { esc } from './util.js';
import { homeData } from './start.js';
import { helpBtn } from './hilfe.js';
import { hintCfg } from './planen.js';

let draft = null, msg = null;
const LEADS = [1, 2, 4, 6, 8, 12, 16, 24, 36, 48];

// Automatische Hinweise: [Schlüssel, Name, Beschreibung, Schwelle, Auswahl, Text der Auswahl]. battery_low liegt direkt unter home.
const AUTO = [
  ['wallbox', 'Wallbox antwortet nicht', 'nach 5 Minuten ohne Verbindung'],
  ['window', 'Fenster offen beim Heizen', 'wenn es länger offen steht', 'window_min', [5, 10, 15, 20, 30, 60], (v) => `nach ${v} min`],
  ['battery', 'Batterien schwach', 'in Meldern und Sensoren', 'battery_low', [5, 10, 15, 20, 25, 30], (v) => `ab ${v} %`],
  ['price', 'Strom wird teuer', 'mit Vorwarnung', 'price_h', [1, 2, 3, 4, 6], (v) => `${v} h vorher`],
  ['snow', 'Schnee auf den Modulen', 'jetzt oder demnächst'],
  ['car', 'Auto laden', 'nicht eingesteckt oder Ladeziel zu niedrig'],
  ['fishing', 'Angelwetter', 'nach Luftdruck, für zwei Tage'],
  ['riding', 'Motorradwetter', 'Sonne und trocken', 'ride_temp', [0, 5, 8, 10, 12, 15, 18, 20], (v) => `ab ${v} °C`],
];
// Günstige Zeitfenster im Ruhemodus: was sie zeigen, im eigenen Element und in der Hinweisliste
const IDLE_WIN = [
  ['idle_wasch', 'Waschmaschine', 'günstigste 2 Stunden'],
  ['idle_spuel', 'Spülmaschine', 'günstigste 3 Stunden'],
  ['idle_auto', 'Auto laden', 'nur wenn Ladung fehlt'],
  ['idle_band', 'Preisband', 'nur im eigenen Element'],
  ['idle_inlist', 'In der Hinweisliste zeigen', 'ohne eigenes Element'],
];
let hn = {}, hnErr = '';     // gerade geänderte Werte, bis der Server sie bestätigt

function autoHtml(ui) {
  const C = { ...hintCfg(ui.S), battery_low: homeData(ui.S)?.battery_low ?? 20, ...hn };
  const rows = AUTO.map(([key, name, sub, val, opts, label]) => {
    const list = val && (opts.includes(C[val]) ? opts : [...opts, C[val]].sort((a, b) => a - b));
    return `<div class="dv-row"><div class="dv-t"><b>${esc(name)}${helpBtn(`hn-${key}`, name)}</b><span class="k">${esc(sub)}</span></div><div class="dv-c">
${val ? `<select class="dv-sel" data-hn="${val}" aria-label="${esc(name)}: Schwelle"${C[key] ? '' : ' disabled'}>${list.map((v) => `<option value="${v}"${v === C[val] ? ' selected' : ''}>${esc(label(v))}</option>`).join('')}</select>` : ''}
<button type="button" class="st-sw${C[key] ? ' on' : ''}" role="switch" aria-checked="${!!C[key]}" aria-label="${esc(name)}" data-hns="${key}"></button></div></div>`;
  }).join('');
  const n = C.idle_max;
  const idle = `<div class="dv-row"><div class="dv-t"><b>Anzahl im Ruhemodus${helpBtn('hn-idle', 'Anzahl im Ruhemodus')}</b><span class="k">Wichtiges zuerst</span></div><div class="dv-c">
<select class="dv-sel" data-hn="idle_max" aria-label="Anzahl der Hinweise im Ruhemodus">${[1, 2, 3, 4, 5, 6, 7, 8].map((v) => `<option value="${v}"${v === n ? ' selected' : ''}>bis zu ${v}</option>`).join('')}</select></div></div>`;
  return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Automatische Hinweise</span>${hnErr ? `<span class="em-msg">${esc(hnErr)}</span>` : ''}<span class="k" style="margin-left:auto">Gilt sofort, für alle Displays</span></div>
<div class="hn-grid">${rows}${idle}</div>
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:18px"><span class="lbl">Günstige Zeitfenster im Ruhemodus</span>${helpBtn('hn-fenster', 'Günstige Zeitfenster im Ruhemodus')}<a class="nav3d" href="#/ruhe" style="margin-left:auto;height:38px;padding:0 14px;border-radius:11px;display:inline-flex;align-items:center">Ruhemodus gestalten</a></div>
<div class="hn-grid">${IDLE_WIN.map(([key, name, sub]) => `<div class="dv-row"><div class="dv-t"><b>${esc(name)}</b><span class="k">${esc(sub)}</span></div><div class="dv-c"><button type="button" class="st-sw${C[key] ? ' on' : ''}" role="switch" aria-checked="${!!C[key]}" aria-label="${esc(name)} im Ruhemodus" data-hns="${key}"></button></div></div>`).join('')}</div>`;
}

async function saveHint(ui, key, value, draw) {
  hn[key] = value; hnErr = ''; draw();
  try {
    const home = key === 'battery_low' ? { battery_low: value } : { hints: { [key]: value } };
    const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ home }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || `Fehler ${r.status}`);
    // Der neue Stand kommt über die Verbindung kurz danach, bis dahin gilt der getippte Wert
    setTimeout(() => { if (hn[key] === value) { delete hn[key]; draw(); } }, 2500);
  } catch (e) { delete hn[key]; hnErr = String(e.message || e); }
  draw();
}

export function remindersHtml(ui, phone) {
  if (!draft) draft = JSON.parse(JSON.stringify(homeData(ui.S)?.reminders || []));
  const rows = draft.map((r, i) => `<div class="dv-row">
<input class="dv-sel" data-rm="${i}" data-k="word" value="${esc(r.word)}" maxlength="40" placeholder="Stichwort, z. B. müll" aria-label="Stichwort" style="flex:1;min-width:0">
<select class="dv-sel" data-rm="${i}" data-k="lead" aria-label="Vorlauf">${LEADS.map((h) => `<option value="${h}"${r.lead === h ? ' selected' : ''}>${h} h vorher${h === 8 ? ' (Vorabend)' : ''}</option>`).join('')}</select>
<input class="dv-sel" data-rm="${i}" data-k="say" value="${esc(r.say || '')}" maxlength="40" placeholder="Text, z. B. rausstellen" aria-label="Text" style="width:${phone ? '100%' : '180px'}">
<button type="button" class="nav3d" data-rma="del" data-v="${i}" aria-label="Regel löschen" style="height:38px;padding:0 12px;border-radius:11px">Löschen</button></div>`).join('');
  return `<section class="card" style="flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;flex-direction:column;gap:4px;overflow-y:auto">
${autoHtml(ui)}
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-top:18px"><span class="lbl">Erinnerungen aus dem Kalender</span>${msg ? `<span class="em-msg${msg.ok ? ' ok' : ''}">${esc(msg.text)}</span>` : ''}<span class="k" style="margin-left:auto">Erscheinen in der Karte „Hinweise“</span></div>
<span class="k" style="padding:6px 0 4px">Enthält ein Termin das Stichwort, steht er so viele Stunden vor Beginn als Hinweis. Ganztägige Termine beginnen um Mitternacht: „8 h vorher“ heißt ab 16 Uhr am Vorabend, sichtbar bis 10 Uhr am Tag selbst. Groß- und Kleinschreibung zählt nicht.</span>
${rows || '<span class="k" style="padding:10px 0">Keine Regeln.</span>'}
<div style="display:flex;gap:10px;padding-top:10px;flex-wrap:wrap"><button type="button" class="nav3d" data-rma="add" style="height:38px;padding:0 16px;border-radius:11px">+ Regel</button>
<button type="button" class="nav3d em-done" data-rma="save" style="height:38px;padding:0 18px;border-radius:11px">Speichern</button>
<button type="button" class="nav3d" data-rma="reset" style="height:38px;padding:0 16px;border-radius:11px">Verwerfen</button></div>
</section>`;
}

/** Einmal von app.js aufgerufen. */
export function initReminders(ui, $view, draw) {
  $view.addEventListener('input', (e) => {
    const f = e.target.closest('[data-rm]');
    if (!f || !draft) return;
    const r = draft[Number(f.dataset.rm)];
    if (r) r[f.dataset.k] = f.dataset.k === 'lead' ? Number(f.value) : f.value;
  });
  $view.addEventListener('change', (e) => {
    const s = e.target.closest('[data-hn]');
    if (s) { saveHint(ui, s.dataset.hn, Number(s.value), draw); return; }
    const f = e.target.closest('[data-rm][data-k="lead"]');
    if (f && draft?.[Number(f.dataset.rm)]) draft[Number(f.dataset.rm)].lead = Number(f.value);
  });
  $view.addEventListener('click', async (e) => {
    const sw = e.target.closest('[data-hns]');
    if (sw) { saveHint(ui, sw.dataset.hns, sw.getAttribute('aria-checked') !== 'true', draw); return; }
    const b = e.target.closest('[data-rma]');
    if (!b || !draft) return;
    const op = b.dataset.rma;
    msg = null;
    if (op === 'add') draft.push({ word: '', lead: 8, say: '' });
    if (op === 'del') draft.splice(Number(b.dataset.v), 1);
    if (op === 'reset') draft = null;
    if (op === 'save') {
      const list = draft.filter((r) => r.word.trim());
      try {
        const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ home: { reminders: list } }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
        draft = JSON.parse(JSON.stringify(j.home?.reminders || list));
        msg = { ok: true, text: 'Gespeichert' };
        setTimeout(() => { msg = null; draw(); }, 2500);
      } catch (err) { msg = { ok: false, text: String(err.message || err) }; }
    }
    draw();
  });
}
