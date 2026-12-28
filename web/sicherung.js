// Sicherung der Anordnungen: alles, was man im Dashboard gestaltet, als JSON-Datei herunterladen und wieder einspielen.
// Enthalten: Layouts, Anordnung in Karten, Energiefluss, eigene Karten, eigene Ansichten, Erinnerungs-Regeln.
// Nicht enthalten: Entitäten-Zuordnung, Zugangsdaten und Geräteeinstellungen (die bleiben in settings.yaml bzw. im Browser).
import { esc } from './util.js';

const DISPLAY_KEYS = ['layout', 'inner', 'flow', 'flow_grid', 'flow_start', 'cards', 'pages', 'price'];
const APP = 'better-energy-dashboard';
let st = { msg: null, pending: null };

export function backupHtml() {
  const p = st.pending;
  const summary = p ? `<div class="bk-sum"><b>${esc(p.name)}</b><span class="k">${esc(p.info)}</span>
<span class="k">Ersetzt die aktuellen Anordnungen, eigenen Karten und Ansichten. Vorher am besten die jetzige Anordnung herunterladen.</span>
<div style="display:flex;gap:10px;flex-wrap:wrap"><button type="button" class="nav3d em-done" data-bk="apply" style="height:38px;padding:0 18px;border-radius:11px">Jetzt einspielen</button><button type="button" class="nav3d" data-bk="cancel" style="height:38px;padding:0 16px;border-radius:11px">Abbrechen</button></div></div>` : '';
  return `<section class="card" style="flex:none;display:flex;flex-direction:column;gap:8px">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Sicherung</span>${st.msg ? `<span class="em-msg${st.msg.ok ? ' ok' : ''}" role="status">${esc(st.msg.text)}</span>` : ''}</div>
<span class="k">Layouts aller Seiten (Tablet und Smartphone), Anordnung in den Karten, Energiefluss, eigene Karten und Ansichten, Ruhemodus und Erinnerungs-Regeln als Datei. Entitäten-Zuordnung und Geräteeinstellungen gehören nicht dazu.</span>
<div style="display:flex;gap:10px;flex-wrap:wrap;padding-top:4px"><button type="button" class="nav3d" data-bk="export" style="height:38px;padding:0 16px;border-radius:11px">Herunterladen</button>
<label class="nav3d" style="height:38px;padding:0 16px;border-radius:11px;display:inline-flex;align-items:center;cursor:pointer">Datei einspielen …<input type="file" accept="application/json,.json" data-bk-file style="display:none"></label></div>
${summary}</section>`;
}

async function getSettings(ui) {
  const r = await fetch(ui.api('api/settings'));
  if (!r.ok) throw new Error(`Einstellungen nicht lesbar (${r.status})`);
  return r.json();
}

async function exportFile(ui) {
  const cfg = await getSettings(ui);
  const d = cfg.display || {};
  const data = {
    app: APP, kind: 'anordnung', version: ui.S?.system?.version || '', created: new Date().toISOString(),
    display: Object.fromEntries(DISPLAY_KEYS.filter((k) => k in d).map((k) => [k, d[k]])),
    home: { reminders: cfg.home?.reminders || [] },
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `better-energy-dashboard-anordnung-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Datei lesen und grob prüfen; die genaue Prüfung macht der Server beim Einspielen. */
async function readFile(file) {
  if (file.size > 2e6) throw new Error('Datei zu groß');
  const data = JSON.parse(await file.text());
  if (!data || data.app !== APP || typeof data.display !== 'object') throw new Error('Keine Sicherung des Better Energy Dashboards');
  const d = data.display;
  const pages = ['tablet', 'phone'].reduce((n, p) => n + Object.keys(d.layout?.[p] || {}).length, 0);
  const info = `${pages} Seitenlayouts · ${Object.keys(d.cards || {}).length} eigene Karten · ${(d.pages || []).length} Ansichten${data.created ? ` · vom ${new Date(data.created).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}${data.version ? ` · Version ${data.version}` : ''}`;
  return { name: file.name, info, data };
}

/** Einspielen = ersetzen: was in der Datei fehlt, wird zurückgesetzt (Layouts leer, Karten gelöscht). */
async function apply(ui) {
  const cfg = await getSettings(ui);
  const cur = cfg.display || {}, d = st.pending.data.display;
  const display = {};
  DISPLAY_KEYS.forEach((k) => { if (k in d) display[k] = d[k]; });
  const layout = JSON.parse(JSON.stringify(d.layout || {}));
  Object.entries(cur.layout || {}).forEach(([prof, pages]) => Object.keys(pages || {}).forEach((pg) => { (layout[prof] ||= {})[pg] ??= []; }));
  display.layout = layout;
  const inner = { ...(d.inner || {}) };
  Object.keys(cur.inner || {}).forEach((k) => { inner[k] ??= []; });
  display.inner = inner;
  const cards = { ...(d.cards || {}) };
  Object.keys(cur.cards || {}).forEach((k) => { if (!(k in cards)) cards[k] = null; });
  display.cards = cards;
  display.pages = d.pages || [];
  display.flow ??= [];
  display.flow_start ??= [];
  const body = { display };
  if (Array.isArray(st.pending.data.home?.reminders)) body.home = { reminders: st.pending.data.home.reminders };
  const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
}

export function initBackup(ui, $view, draw) {
  const say = (ok, text) => { st.msg = { ok, text }; draw(); setTimeout(() => { st.msg = null; draw(); }, 4000); };
  $view.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bk]');
    if (!b) return;
    const op = b.dataset.bk;
    if (op === 'export') { try { await exportFile(ui); say(true, 'Datei heruntergeladen'); } catch (err) { say(false, String(err.message || err)); } }
    if (op === 'cancel') { st.pending = null; draw(); }
    if (op === 'apply' && st.pending) {
      try {
        await apply(ui);
        st.pending = null;
        say(true, 'Eingespielt, die Seite lädt neu …');
        setTimeout(() => location.reload(), 1200);   // alle Anordnungen frisch laden
      } catch (err) { say(false, `Nicht eingespielt: ${err.message || err}`); }
    }
  });
  $view.addEventListener('change', async (e) => {
    const f = e.target.closest('[data-bk-file]');
    if (!f || !f.files?.[0]) return;
    try { st.pending = await readFile(f.files[0]); st.msg = null; draw(); } catch (err) { st.pending = null; say(false, String(err.message || err)); }
    f.value = '';
  });
}
