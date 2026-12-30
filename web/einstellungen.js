// Seite "Einstellungen": Design (Themes). Weitere Punkte folgen.
import { priceSettingsHtml } from './preiseinstellungen.js';
import { esc } from './util.js';
import { layoutEditorHtml } from './layouteditor.js';
import { gridHtml, layoutFor } from './layout.js';
import { innerGrid } from './inner.js';
import { deviceSettingsHtml } from './wandtablet.js';
import { remindersHtml } from './erinnerungen.js';

export const THEMES = [
  ['nachtblau', 'Nachtblau', 'Das bisherige Standarddesign'],
  ['anthrazit', 'Anthrazit', 'Neutral grau mit orangem Akzent'],
  ['oled', 'OLED', 'Reines Schwarz, spart Strom'],
  ['wald', 'Wald', 'Dunkles Grün'],
  ['glut', 'Glut', 'Warmes Braun und Rot'],
  ['hell', 'Hell', 'Heller Hintergrund für den Tag'],
  ['glas', 'Liquid Glass', 'Milchglas im iPhone-Stil'],
  ['jarvis', 'Jarvis', 'HUD wie im Iron-Man-Film'],
];

/** Kleine Vorschau: ein Element mit eigenem data-theme übernimmt die Farben des Themes. */
function preview(id) {
  return `<div class="pv" data-theme="${id}" style="height:${150}px;border-radius:12px;background:var(--bg-img, var(--bg));border:1px solid var(--line);padding:10px;display:flex;flex-direction:column;gap:7px;overflow:hidden;color:var(--text)">
<div style="display:flex;gap:5px;align-items:center"><span style="width:26px;height:8px;border-radius:4px;background:var(--accent)"></span><span style="width:26px;height:8px;border-radius:4px;background:var(--track)"></span><span style="width:26px;height:8px;border-radius:4px;background:var(--track)"></span></div>
<div style="display:flex;gap:7px;flex:1;min-height:0">
<div class="pcard" style="flex:1;padding:7px 9px;display:flex;flex-direction:column;justify-content:space-between"><span style="font-size:8px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)">Solar</span><b class="num" style="font-size:16px">4,2 kW</b></div>
<div class="pcard" style="flex:1;padding:7px 9px;display:flex;flex-direction:column;justify-content:space-between"><span style="font-size:8px;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)">Batterie</span><b class="num" style="font-size:16px;color:var(--accent)">78 %</b></div>
</div></div>`;
}

const TABS = [['themes', 'Themes'], ['geraet', 'Dieses Gerät'], ['preis', 'Strompreis'], ['hinweise', 'Hinweise'], ['layout', 'Layout']];

export function settingsHtml(S, ui, profile = 'tablet') {
  const phone = profile === 'phone';
  const tab = ui.setTab || 'themes';
  const tabs = TABS.map(([id, label]) => `<button type="button" role="tab" class="nav3d" aria-selected="${id === tab}" data-act="settab:${id}" style="justify-content:center;flex:none;height:38px;padding:0 ${phone ? 14 : 20}px;border-radius:11px">${label}</button>`).join('');
  return `<main style="flex:${phone ? '0 0 auto' : '1'};min-height:0;display:flex;flex-direction:column;gap:12px;padding:${phone ? 12 : 14}px">
<div style="flex:0 0 50px;display:flex;align-items:center"><div role="tablist" aria-label="Einstellungen" style="display:flex;gap:8px;padding:5px 7px 8px;border-radius:16px;background:var(--tile);${phone ? 'overflow-x:auto;min-width:0' : ''}">${tabs}</div></div>
${tab === 'themes' ? gridHtml(profile, layoutFor(profile, 'einst-themes'), (id, ctx) => (id === 'design' ? themesHtml(ui, phone, ctx) : ''), { inner: true }) : tab === 'layout' ? layoutEditorHtml(ui, phone) : tab === 'geraet' ? deviceSettingsHtml(phone) : tab === 'hinweise' ? remindersHtml(ui, phone) : tab === 'preis' ? priceSettingsHtml(ui, phone) : ''}
</main>`;
}

function themesHtml(ui, phone, ctx = {}) {
  const cur = ui.theme || 'nachtblau';
  const parts = {};
  THEMES.forEach(([id, name, hint], i) => {
    const on = id === cur;
    parts[`th${i}`] = `<button data-act="theme:${id}" aria-pressed="${on}" style="all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:16px;border:2px solid ${on ? 'var(--accent)' : 'transparent'};background:var(--tile)">
${preview(id)}
<div style="display:flex;align-items:center;gap:8px"><b style="font-size:15px;color:var(--text)">${esc(name)}</b>${on ? '<span class="pill" style="background:var(--accent);color:var(--on-accent);margin-left:auto">Aktiv</span>' : ''}</div>
<span class="k" style="margin-top:-4px">${esc(hint)}</span></button>`;
  });
  const err = ui.themeErr ? `<span class="pill" style="background:rgba(239,83,80,.18);color:#EF5350">${esc(ui.themeErr)}</span>` : '';
  parts.kopf = `<div style="display:flex;align-items:center;gap:12px"><span class="lbl">Design</span>${err}<span class="k" style="margin-left:auto;${phone ? 'display:none' : ''}">Gilt sofort für alle Ansichten und auf allen Displays</span></div>`;
  const own = innerGrid('einst-themes.design', parts, ctx);
  const tiles = THEMES.map((_, i) => parts[`th${i}`]).join('');
  return `<section class="card" style="flex:1;min-height:0;display:flex;flex-direction:column;gap:10px">
${own || `${parts.kopf}
<div style="flex:1;min-height:0;display:grid;grid-template-columns:repeat(${phone ? 2 : 4},1fr);grid-auto-rows:min-content;gap:${phone ? 10 : 14}px;align-content:start">${tiles}</div>`}
</section>`;
}
