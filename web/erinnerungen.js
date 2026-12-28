// Einstellungen → Hinweise: Regeln für Erinnerungen aus dem Kalender (home.reminders in settings.yaml).
// Eine Regel: Stichwort im Termintitel, Vorlauf in Stunden, Text hinter dem Titel (z. B. „rausstellen“).
import { esc } from './util.js';
import { homeData } from './start.js';

let draft = null, msg = null;
const LEADS = [1, 2, 4, 6, 8, 12, 16, 24, 36, 48];

export function remindersHtml(ui, phone) {
  if (!draft) draft = JSON.parse(JSON.stringify(homeData(ui.S)?.reminders || []));
  const rows = draft.map((r, i) => `<div class="dv-row">
<input class="dv-sel" data-rm="${i}" data-k="word" value="${esc(r.word)}" maxlength="40" placeholder="Stichwort, z. B. müll" aria-label="Stichwort" style="flex:1;min-width:0">
<select class="dv-sel" data-rm="${i}" data-k="lead" aria-label="Vorlauf">${LEADS.map((h) => `<option value="${h}"${r.lead === h ? ' selected' : ''}>${h} h vorher${h === 8 ? ' (Vorabend)' : ''}</option>`).join('')}</select>
<input class="dv-sel" data-rm="${i}" data-k="say" value="${esc(r.say || '')}" maxlength="40" placeholder="Text, z. B. rausstellen" aria-label="Text" style="width:${phone ? '100%' : '180px'}">
<button type="button" class="nav3d" data-rma="del" data-v="${i}" aria-label="Regel löschen" style="height:38px;padding:0 12px;border-radius:11px">Löschen</button></div>`).join('');
  return `<section class="card" style="flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;flex-direction:column;gap:4px;overflow-y:auto">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Erinnerungen aus dem Kalender</span>${msg ? `<span class="em-msg${msg.ok ? ' ok' : ''}">${esc(msg.text)}</span>` : ''}<span class="k" style="margin-left:auto">Erscheinen in der Karte „Hinweise“</span></div>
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
    const f = e.target.closest('[data-rm][data-k="lead"]');
    if (f && draft?.[Number(f.dataset.rm)]) draft[Number(f.dataset.rm)].lead = Number(f.value);
  });
  $view.addEventListener('click', async (e) => {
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
