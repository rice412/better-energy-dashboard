// Ein Satz zur Lage: was Batterie, Auto und Wärmepumpe gerade tun und warum.
// Behauptet wird nur, was die Messwerte hergeben. Fehlt der Grund, bleibt es bei der Beschreibung.
import { fmt } from './util.js';
import { pvSurplus } from './ziel.js';

const pad = (n) => String(n).padStart(2, '0');
const clock = (ms, now) => { const d = new Date(ms); return `${new Date(now).toDateString() === d.toDateString() ? '' : 'morgen '}${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const kw = (w) => `${fmt(Math.abs(w) / 1000, 1)} kW`;
const ct = (v) => `${fmt(v, 0)} ct`;

export const lageHtml = (text) => (text ? `<p class="ein-l">${text}</p>` : '');

/** plan: Fahrplan vom Server (api/energy/battery), darf fehlen. */
export function lageBatterie(S, plan, now = Date.now()) {
  const P = S.power || {}, E = S.energy_ctl || {};
  const w = P.battery, soc = S.battery?.soc, price = S.price?.now;
  if (w == null || soc == null) return '';
  const hand = E.modus?.state;
  const full = `${fmt(soc, 0)} %`;
  const blocks = (plan?.blocks || []).filter((b) => b.end > now);
  const next = (m) => blocks.find((b) => b.m === m && b.start > now);
  // Wird das Haus mitversorgt und kommt trotzdem nichts aus dem Netz, lädt die Sonne
  const sun = P.pv > 50 && (P.grid_import || 0) < Math.max(100, w * 0.5);
  if (w > 50) {
    if (sun) return `Die Sonne liefert mehr, als das Haus braucht. Mit dem Rest lädt die Batterie (${kw(w)}).`;
    if (hand === 'Jetzt laden') return `Die Batterie lädt mit ${kw(w)} aus dem Netz, weil du „Jetzt laden“ gewählt hast.`;
    const dear = next('entladen');
    return `Die Batterie lädt mit ${kw(w)} aus dem Netz${price != null && dear && dear.ct > price + 1 ? `, weil Strom jetzt nur ${ct(price)} kostet und ab ${clock(dear.start, now)} Uhr im Schnitt ${ct(dear.ct)}` : ''}.`;
  }
  if (w < -50) return `Die Batterie versorgt das Haus mit ${kw(w)}.${price != null && price > 0 ? ` So musst du weniger Strom für ${ct(price)} kaufen.` : ''}`;
  if (hand === 'Jetzt laden') return 'Du hast „Jetzt laden“ gewählt. Das Laden beginnt gleich.';
  if (hand === 'Nicht entladen') return `Du hast „Nicht entladen“ gewählt. Die Batterie bleibt bei ${full}.`;
  const cur = blocks.find((b) => b.start <= now);
  if (cur?.m === 'halten') {
    const dear = next('entladen');
    return `Die Batterie hebt ihre Ladung auf${price != null && dear && dear.ct > price + 1 ? `: Strom kostet jetzt ${ct(price)}, ab ${clock(dear.start, now)} Uhr im Schnitt ${ct(dear.ct)}` : ', bis der Strom teurer wird'}.`;
  }
  if (cur?.m === 'leer') {
    const l = blocks.find((b) => b.start > now && (b.m === 'laden' || b.m === 'sonne'));
    return `Die Batterie ist bis auf die Reserve leer.${l ? ` Voraussichtlich ab ${clock(l.start, now)} Uhr lädt sie wieder ${l.m === 'sonne' ? 'mit Sonne' : 'aus dem Netz'}.` : ''}`;
  }
  return `Die Batterie hat gerade nichts zu tun und steht bei ${full}.`;
}

/** P: Ladevorschau (plan in web/auto.js), times: geplante Zeiträume als Text. */
export function lageAuto(S, P, times = []) {
  const W = S.wallbox || {}, C = S.car || {}, ctl = W.ctl || {};
  const pw = S.power?.wallbox, price = S.price?.now, limit = Number(ctl.max_preis?.state);
  const by = C.ready_by ? ` bis ${C.ready_by} Uhr` : '';
  if (W.offline_since) return 'Die Wallbox ist gerade nicht erreichbar.';
  if (!W.plugged) {
    if (C.charging) return `Das Auto lädt gerade unterwegs${C.soc > 0 ? ` und steht bei ${fmt(C.soc, 0)} %` : ''}.`;
    if (P.pause) return 'Kein Auto angesteckt. Auch nach dem Anstecken lädt es nicht, weil du „Nicht laden“ gewählt hast.';
    if (P.sofort) return 'Kein Auto angesteckt. Nach dem Anstecken lädt es sofort.';
    return `Kein Auto angesteckt. Nach dem Anstecken lädt es${P.auto ? ` in den günstigsten Stunden${by}` : `, sobald Strom höchstens ${ct(limit)} kostet`}.`;
  }
  if (W.charging) {
    const how = `Das Auto lädt${pw > 50 ? ` mit ${kw(pw)}` : ''}`;
    if (P.pause) return `${how}, hört aber gleich auf, weil du „Nicht laden“ gewählt hast.`;
    if (P.sofort) return `${how}, weil du „Sofort laden“ gewählt hast.`;
    if (P.auto && W.plan_now) return `${how}, weil jetzt eine der günstigsten Zeiten${by} ist${price != null ? ` (${ct(price)})` : ''}.`;
    if (!P.auto && price != null && price <= limit) return `${how}, weil Strom mit ${ct(price)} nicht über deiner Grenze von ${ct(limit)} liegt.`;
    const need = Number(ctl.min_pv?.state), sur = pvSurplus(S.power);
    return sur != null && sur >= need ? `${how}, weil gerade genug Sonnenstrom übrig ist.` : `${how}.`;
  }
  if (P.pause) return 'Das Auto ist angesteckt, lädt aber nicht, weil du „Nicht laden“ gewählt hast.';
  if (P.known && P.soc >= P.target) return `Das Auto ist angesteckt und hat dein Ladeziel von ${fmt(P.target, 0)} % erreicht.`;
  if (C.limit > 0 && P.known && P.soc >= C.limit) return `Das Auto ist angesteckt, lädt aber nicht weiter, weil in ihm selbst ein Ladeziel von ${fmt(C.limit, 0)} % eingestellt ist.`;
  if (P.sofort) return 'Das Auto ist angesteckt und soll sofort laden, nimmt aber gerade keinen Strom. Vielleicht ist es schon voll.';
  if (times.length) return `Das Auto wartet auf günstigen Strom. Geplant ist das Laden ${times.slice(0, 2).join(' und ')} Uhr${times.length > 2 ? ' und später' : ''}.`;
  return `Das Auto wartet auf günstigen Strom${P.complete ? '. Bis zur Abfahrt ist noch nichts geplant.' : '. Die Preise für morgen kommen am Nachmittag, dann wird geplant.'}`;
}

const ctlState = (S, id) => (S.hp?.controls || []).find((c) => c.id === id)?.state;

export function lageWasser(S) {
  const H = S.hp || {};
  if (H.ww_temp == null) return '';
  const once = ctlState(S, 'switch.boiler_wwonetime') === 'on';
  const goal = H.ww_target > H.ww_temp ? ` bis ${fmt(H.ww_target, 0)} °C` : '';
  if (H.ww_charging) {
    if (once) return `Das Wasser wird einmal aufgeheizt${goal}, wie gewünscht.`;
    return `Das Wasser wird gerade geheizt${goal}${H.ww_setpoint != null && H.ww_temp < H.ww_setpoint ? `, weil es kühler ist als die gewünschten ${fmt(H.ww_setpoint, 0)} °C` : ''}.`;
  }
  if (ctlState(S, 'switch.boiler_wwactivated') === 'off') return 'Es wird kein Wasser geheizt, der Speicher kühlt langsam ab.';
  if (once) return 'Das einmalige Aufheizen beginnt gleich.';
  return 'Gerade muss nicht geheizt werden. Wird das Wasser zu kühl, heizt die Wärmepumpe von allein nach.';
}

export function lageHeizung(S) {
  const H = S.hp || {}, on = ctlState(S, 'switch.boiler_heatingactivated');
  if (H.heating_active) return `Das Haus wird gerade geheizt${H.outdoor_temp != null ? `. Draußen sind es ${fmt(H.outdoor_temp, 0)} °C` : ''}.`;
  if (on === 'off') return 'Die Heizung ist ausgeschaltet. Das Haus wird auch bei Kälte nicht geheizt.';
  if (on !== 'on') return '';
  return H.ww_charging ? 'Das Heizen macht Pause, weil gerade Warmwasser bereitet wird.' : 'Gerade braucht das Haus keine Wärme. Die Heizung springt von allein an.';
}
