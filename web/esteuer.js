// Energie · Steuerung: Preis-Arbitrage, Batterie (FoxESS) und Lastmanagement der Wallbox.
// Welche Entität hinter einer Rolle steckt, steht in settings.yaml (entities.ectl_*, einfo_*, wallbox_ctl_*).
import { layoutFor, gridHtml } from './layout.js';
import { innerGrid } from './inner.js';
import { esc, fmt } from './util.js';
import { row } from './steuerung.js';

// [Rolle, Beschriftung, Hinweis] je Karte, in Anzeigereihenfolge
export const ENERGY_CARDS = [
  ['arbitrage', 'Preis-Arbitrage', [
    ['status', 'Status', ''],
    ['arbitrage', 'Preis-Arbitrage', 'Automation'],
    ['halten', 'Batterie halten', 'für teure Stunden aufheben'],
    ['min_spread', 'Min. Preisspread', 'gilt fürs Laden'],
    ['ziel_soc', 'Ziel SoC', 'Netzladung bis'],
    ['ladeleistung', 'Ladeleistung', 'aus dem Netz'],
    ['akku_kwh', 'Batterie', 'nutzbare Größe'],
    ['min_soc_normal', 'Min SoC normal', 'außerhalb von „Halten“'],
    ['verbrauch', 'Hausverbrauch', 'Schätzung für „Halten“'],
  ]],
  ['batterie', 'Batterie (FoxESS)', [
    ['work_mode', 'Betriebsart', ''],
    ['min_soc_grid', 'Min SoC am Netz', '„Halten“, setzt sonst die Automation'],
    ['force_charge', 'Zwangsladen', 'Leistung'],
    ['force_discharge', 'Zwangsentladen', 'Leistung'],
    ['max_charge_current', 'Max. Ladestrom', ''],
    ['max_discharge_current', 'Max. Entladestrom', ''],
    ['max_soc', 'Max SoC', 'Ladegrenze'],
  ]],
  ['lastmanagement', 'Lastmanagement', [
    ['aktiv', 'Lastmanagement aktiv', 'Hauptschalter'],
    ['wallbox_auto', 'Wallbox dynamisch laden', 'Automation'],
    ['sofort', 'Sofortladen', ''],
    ['netz_limit', 'Netz-Limit', 'Hausanschluss'],
    ['max_strom', 'Wallbox max. Strom', ''],
    ['max_leistung', 'Max. Ladeleistung', '3-phasig'],
    ['max_preis', 'Max. Ladepreis', 'gilt im Modus Manuell'],
    ['min_pv', 'Min. PV-Überschuss', ''],
    ['ein', 'Einschaltverzögerung', 'PV'],
    ['aus', 'Ausschaltverzögerung', ''],
    ['automatik', 'Günstige Stunden', 'Automatik bis zur Abfahrt'],
  ]],
];

/** Alle vorhandenen Werte mit deutscher Beschriftung, für Anzeige und Bedienung. */
export function energyControls(S) {
  const have = S.energy_ctl || {};
  return ENERGY_CARDS.flatMap(([, , rows]) => rows.filter(([r]) => have[r]).map(([r, label, hint]) => ({ ...have[r], role: r, label, hint })));
}

/** Zeile ohne Bedienung: Status über die volle Breite, Messwerte rechts. */
function infoRow(c) {
  const head = `<span style="font-size:13px;font-weight:600">${esc(c.label)}</span>`;
  if (c.role === 'status') return `<div style="display:flex;flex-direction:column;gap:3px;padding:7px 0;border-top:1px solid var(--line)">${head}<span class="k" style="line-height:1.4">${esc(c.state)}</span></div>`;
  const n = Number(c.state);
  const val = Number.isFinite(n) ? `${fmt(n, Number.isInteger(n) ? 0 : 2)} ${esc(c.unit || '')}` : '–';
  return `<div style="display:flex;align-items:center;gap:10px;min-height:48px;padding:5px 0;border-top:1px solid var(--line)"><div style="display:flex;flex-direction:column;flex:1;min-width:0">${head}<span class="k">${esc(c.hint)}</span></div><span class="num" style="font-size:16px">${val}</span></div>`;
}

export function energyControlHtml(S, U, profile = 'tablet') {
  const list = energyControls(S);
  // Lernt die App den Verbrauch, überschreibt sie den Wert alle 15 Minuten
  if (S.battery_plan?.learn) list.forEach((c) => { if (c.role === 'verbrauch') c.hint = 'lernt die App, siehe Batterie'; });
  const enabled = S.control?.enabled !== false;
  const locked = !enabled || !U.wsOpen;
  const banner = !enabled
    ? '<div style="padding:8px 12px;border-radius:12px;background:rgba(245,183,59,.12);color:#F5B73B;font-size:12px;line-height:1.4">Die Steuerung ist ausgeschaltet (<code>system.control_enabled</code> in settings.yaml). Die Werte werden nur angezeigt.</div>'
    : '';
  const cards = {};
  ENERGY_CARDS.forEach(([id, title, rows], gi) => {
    const parts = { kopf: `<span class="lbl" style="margin-bottom:4px">${title}</span>${gi === 0 ? banner : ''}` };
    rows.forEach(([role], i) => {
      const c = list.find((x) => x.role === role);
      if (c) parts[`z${i}`] = c.readonly ? infoRow(c) : row(c, U, locked, { label: c.label, hint: c.hint });
    });
    cards[id] = (ctx) => {
      const own = innerGrid(`e-steuer.${id}`, parts, ctx);
      const rest = Object.keys(parts).length === 1 ? '<span class="k" style="padding:12px 0">In Home Assistant nicht gefunden. Prüfe die Einträge in settings.yaml.</span>' : '';
      return `<section class="card" style="flex:1 1 0;display:flex;flex-direction:column;gap:2px;min-height:0;overflow-y:${profile === 'phone' ? 'visible' : 'auto'}">${own || `${Object.values(parts).join('')}${rest}`}</section>`;
    };
  });
  return gridHtml(profile, layoutFor(profile, 'e-steuer'), (id, ctx) => cards[id]?.(ctx) || '', { inner: true });
}
