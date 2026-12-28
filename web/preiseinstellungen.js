// Einstellungen → Strompreis: Darstellung aller Strompreisdiagramme (display.price), mit Vorschau, die sofort mitgeht.
import { esc } from './util.js';
import { PO, PRICE_DEF, setPriceOpts } from './preisopts.js';
import { priceChartCard } from './pricechart.js';
import { ruheCard } from './ruhe.js';

let draft = null, saved = null, msg = null;

const COLOR_MODES = [['stufen', 'Drei Stufen (Drittel des Tages)'], ['verlauf', 'Stufenloser Verlauf'], ['schwellen', 'Feste Preisgrenzen'], ['einfarbig', 'Eine Farbe']];
const COLORS = [['c_lo', 'Günstig', '--p-lo'], ['c_mid', 'Mittel', '--p-mid'], ['c_hi', 'Teuer', '--p-hi']];
const SWITCHES = [
  ['now_label', 'Aktueller Preis über dem aktuellen Balken'],
  ['now_line', 'Linie bei der aktuellen Uhrzeit'],
  ['axis', 'Preisachse links'],
  ['avg', 'Linie beim Tagesdurchschnitt'],
  ['best', 'Günstigstes Zeitfenster hervorheben'],
  ['peak', 'Teuerste Zeit hervorheben'],
  ['past', 'Vergangene Zeit blass'],
  ['tomorrow', 'Morgen anzeigen, sobald die Preise da sind'],
  ['legend', 'Zeile mit Bestpreis, Spitze und Farblegende'],
  ['pv', 'PV-Prognose im großen Diagramm'],
  ['house', 'Verbrauch im großen Diagramm'],
];

/** Farbe für das Farbfeld: eigene Farbe oder die aktuelle Theme-Farbe (ein Farbfeld kann nicht „leer“ sein). */
function shown(key, cssVar) {
  if (draft[key]) return draft[key];
  const v = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
  return /^#[0-9a-f]{6}$/i.test(v) ? v : '#888888';
}

const sel = (key, list, label) => `<select class="dv-sel" data-po="${key}" aria-label="${esc(label)}" style="max-width:none">${list.map(([v, t]) => `<option value="${v}"${String(draft[key]) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const row = (label, ctl) => `<label class="po-row"><span>${esc(label)}</span>${ctl}</label>`;
const colorCtl = (key, cssVar, label) => `<span style="display:flex;align-items:center;gap:6px"><input type="color" data-po="${key}" value="${shown(key, cssVar)}" aria-label="Farbe ${esc(label)}" class="po-color">${draft[key] ? `<button type="button" class="nav3d" data-poa="clear" data-v="${key}" aria-label="${esc(label)}: Farbe des Themes" style="height:30px;padding:0 10px;border-radius:9px;font-size:12px">Theme</button>` : '<span class="k">Theme</span>'}</span>`;

export function priceSettingsHtml(ui, phone) {
  if (!draft) { draft = { ...PO }; saved = { ...PO }; }
  const d = draft;
  const colors = [
    row('Farbgebung', sel('colors', COLOR_MODES, 'Farbgebung')),
    ...(d.colors === 'einfarbig' ? [row('Farbe der Balken', colorCtl('c_one', '--accent', 'Balken'))] : COLORS.map(([k, l, v]) => row(l, colorCtl(k, v, l)))),
    ...(d.colors === 'schwellen' ? [row('Günstig bis (ct/kWh)', `<input type="number" class="dv-sel" data-po="thr_lo" value="${d.thr_lo}" step="0.5" aria-label="Günstig bis" style="width:90px">`),
      row('Teuer ab (ct/kWh)', `<input type="number" class="dv-sel" data-po="thr_hi" value="${d.thr_hi}" step="0.5" aria-label="Teuer ab" style="width:90px">`)] : []),
    row('Aktueller Abschnitt', colorCtl('c_now', '--accent', 'aktueller Abschnitt')),
  ].join('');
  const show = [
    row('Preise über den Balken', sel('labels', [['keine', 'Keine'], ['auto', 'So viele, wie Platz ist']], 'Preise über den Balken')),
    ...SWITCHES.map(([k, l]) => row(l, `<input type="checkbox" class="po-check" data-po="${k}"${d[k] ? ' checked' : ''} aria-label="${esc(l)}">`)),
    row('Länge des günstigsten Fensters', sel('best_h', [1, 2, 3, 4, 5, 6, 8].map((h) => [h, `${h} Stunde${h === 1 ? '' : 'n'}`]), 'Länge des günstigsten Fensters')),
  ].join('');
  const ruhe = [
    row('Zeitraum', sel('ruhe_hours', [4, 6, 8, 12, 16, 24].map((h) => [h, `${h} Stunden ab jetzt`]), 'Zeitraum im Ruhemodus')),
    row('Preise', sel('ruhe_labels', [['beides', 'Über den Balken und an der Achse'], ['balken', 'Über den Balken'], ['achse', 'An der Achse'], ['keine', 'Keine']], 'Preise im Ruhemodus')),
  ].join('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const controls = `<section class="card" style="flex:${phone ? '0 0 auto' : '0 0 430px'};min-height:0;display:flex;flex-direction:column;gap:4px;overflow-y:auto">
<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="lbl">Strompreisdiagramme</span>${msg ? `<span class="em-msg${msg.ok ? ' ok' : ''}">${esc(msg.text)}</span>` : ''}</div>
<span class="k" style="padding:4px 0">Gilt für alle Preisdiagramme: Energie, Startseite, Auto, Warmwasser, Planen und Ruhemodus.</span>
<span class="po-h">Farben</span>${colors}
<span class="po-h">Anzeigen</span>${show}
<span class="po-h">Ruhemodus</span>${ruhe}
<div style="display:flex;gap:10px;padding-top:12px;flex-wrap:wrap"><button type="button" class="nav3d em-done" data-poa="save" style="height:38px;padding:0 18px;border-radius:11px"${dirty ? '' : ' disabled'}>Speichern</button>
<button type="button" class="nav3d" data-poa="reset" style="height:38px;padding:0 16px;border-radius:11px"${dirty ? '' : ' disabled'}>Verwerfen</button>
<button type="button" class="nav3d" data-poa="default" style="height:38px;padding:0 16px;border-radius:11px">Standard</button></div></section>`;
  const pw = phone ? 360 : 760;
  const preview = `<div style="flex:1 1 0;min-width:0;min-height:0;display:flex;flex-direction:column;gap:12px">
<span class="lbl" style="padding:0 4px">Vorschau</span>
<div style="flex:${phone ? '0 0 300px' : '1 1 0'};min-height:0;display:flex;flex-direction:column">${priceChartCard(ui.S, ui.H, ui, { w: pw })}</div>
<div class="po-ruhe" style="flex:${phone ? '0 0 200px' : '0 0 230px'};display:flex;flex-direction:column">${ruheCard('preisband', ui.S, { w: phone ? 340 : 840, h: phone ? 190 : 220 })}</div></div>`;
  return `<div style="flex:${phone ? '0 0 auto' : '1 1 0'};min-height:0;display:flex;${phone ? 'flex-direction:column;' : ''}gap:12px">${controls}${preview}</div>`;
}

/** Einmal von app.js aufgerufen. Jede Änderung wirkt sofort in der Vorschau und überall, gespeichert wird erst mit „Speichern“. */
export function initPriceSettings(ui, $view, draw) {
  const set = (f) => {
    const k = f.dataset.po;
    if (!draft || !(k in PRICE_DEF)) return;
    let v = f.type === 'checkbox' ? f.checked : f.value;
    if (typeof PRICE_DEF[k] === 'number') { v = Number(v); if (!Number.isFinite(v)) return; }
    draft[k] = v;
    msg = null;
    setPriceOpts(draft);
    draw();
  };
  $view.addEventListener('change', (e) => { const f = e.target.closest('[data-po]'); if (f) set(f); });
  // Farbfelder melden beim Ziehen „input“: Vorschau gleich mitziehen
  $view.addEventListener('input', (e) => { const f = e.target.closest('input[type=color][data-po]'); if (f) set(f); });
  $view.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-poa]');
    if (!b || !draft) return;
    const op = b.dataset.poa;
    msg = null;
    if (op === 'clear') draft[b.dataset.v] = '';
    if (op === 'default') draft = { ...PRICE_DEF };
    if (op === 'reset') draft = { ...saved };
    if (op === 'save') {
      try {
        const r = await fetch(ui.api('api/settings'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display: { price: draft } }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
        saved = { ...draft };
        msg = { ok: true, text: 'Gespeichert' };
        setTimeout(() => { msg = null; draw(); }, 2500);
      } catch (err) { msg = { ok: false, text: String(err.message || err) }; }
    }
    setPriceOpts(draft);
    draw();
  });
}

/** Gibt es ungespeicherte Änderungen? Dann darf das minütliche Neuladen der Einstellungen die Vorschau nicht überschreiben. */
export const priceDraftDirty = () => !!(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));

/** Beim Verlassen des Reiters ungespeicherte Änderungen zurücknehmen, damit die übrigen Seiten den gespeicherten Stand zeigen. */
export function leavePriceSettings() {
  if (draft && saved && JSON.stringify(draft) !== JSON.stringify(saved)) setPriceOpts(saved);
  draft = null;
}
