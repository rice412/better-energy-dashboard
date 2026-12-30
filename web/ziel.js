// Färbt eingestellte Werte danach, ob der aktuelle Messwert sie erreicht: grün = erreicht, rötlich = noch nicht.
// Ein Zustand ist true, false oder null. null heißt: es gibt nichts zu vergleichen (Messwert fehlt, Funktion aus,
// oder der Wert ist eine reine Angabe wie die Akkugröße). Dann bleibt die Anzeige neutral, statt etwas zu behaupten.

const n = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export const zMin = (ist, soll) => (n(ist) == null || n(soll) == null ? null : n(ist) >= n(soll));
export const zMax = (ist, grenze) => (n(ist) == null || n(grenze) == null ? null : n(ist) <= n(grenze));

/** CSS-Klasse für die Zahl (z-…) bzw. mit tile = true für die Kachel (zt-…). */
export const zCls = (z, tile = false) => (z == null ? '' : ` ${tile ? 'zt' : 'z'}-${z ? 'ok' : 'no'}`);
/** Dasselbe als Text, damit der Zustand nicht nur an der Farbe hängt. */
export const zTitle = (z) => (z == null ? '' : ` title="${z ? 'erreicht' : 'noch nicht erreicht'}"`);
export const zNum = (z) => `class="num${zCls(z)}"${zTitle(z)}`;

/** PV-Überschuss in Watt wie in der Lastmanagement-Automation: PV minus Haus (ohne Wallbox) minus Akkuladung. */
export function pvSurplus(P = {}) {
  if (n(P.pv) == null || n(P.house) == null) return null;
  return P.pv - Math.max(0, P.house - (n(P.wallbox) || 0)) - (n(P.battery_charge) || 0);
}

/**
 * Ladeeinstellungen der Seite Auto. val(key) liefert den angezeigten Wert (auch noch nicht gespeicherte),
 * P ist die Ladevorschau (plan in auto.js).
 */
export function wbState(S, val, P) {
  const W = S.wallbox || {}, C = S.car || {};
  const max = n(val('max_strom')), minPv = n(val('min_pv')), lim = n(W.limit_a);
  const sur = pvSurplus(S.power);
  const pvOk = minPv > 0 ? zMin(sur, minPv) : null;
  const auto = val('automatik') === 'on';   // Automatik: die Preisgrenze zählt nicht, geladen wird nach Plan
  const priceOk = auto ? null : zMax(S.price?.now, val('max_preis'));
  const full = priceOk === true || (auto && W.plan_now === true) || (W.ctl?.sofort?.state === 'on' && W.ctl?.pause?.state !== 'on');
  const amps = W.charging && n(S.power?.wallbox) != null ? S.power.wallbox / 690 : null;
  return {
    max_preis: priceOk,
    min_pv: pvOk,
    // Weniger als der Höchststrom ist beim Laden mit Überschuss normal, nur eine Begrenzung der Wallbox ist „nicht erreichbar“
    max_strom: max == null ? null : lim > 0 && lim < max ? false : amps != null && amps >= max - 0.7 ? true : null,
    // Die Wartezeiten gelten nur beim Überschussladen: rötlich, solange die jeweilige Zeit noch läuft
    ein: !W.plugged || full || pvOk !== true ? null : !!W.enabled,
    aus: !W.plugged || full || !W.enabled || pvOk == null ? null : pvOk,
    target_soc: C.soc > 0 ? zMin(C.soc, val('target_soc')) : null,
    // Ohne Akkustand oder ohne die Preise bis zur Abfahrt steht noch nicht fest, ob es reicht
    ready_by: !P || !P.known ? null : P.left < 0.05 ? true : P.complete ? false : null,
    battery_kwh: null,
  };
}

/** Einstellungen der Warmwasser-Automatik. code = Plan-Code des laufenden Preisfelds (2 = günstigste Stunden). */
export function wwState(S, val, code) {
  const temp = S.hp?.ww_temp, A = S.ww_auto || {};
  return {
    plan_hours: n(val('plan_hours')) > 0 && code != null ? code === 2 : null,
    limit_ct: zMax(S.price?.now, val('limit_ct')),
    pv_surplus_w: n(val('pv_surplus_w')) > 0 ? zMin(S.power?.grid_export, val('pv_surplus_w')) : null,
    base_temp: zMin(temp, val('base_temp')),
    boost_temp: zMin(temp, val('boost_temp')),
    hold_min: A.mode === 'boost' || A.mode === 'normal' ? !(A.hold_left > 0) : null,
  };
}

const WW_TEMPS = ['wwseltemp', 'wwseltemplow', 'wwcomfoff', 'wwecooff', 'wwtempecoplus', 'wwecoplusoff'];

/** Regler der Wärmepumpe (Steuerung und WW-Modi): Temperaturen gegen Speicher und Vorlauf. */
export function hpState(H, id, v, onetime) {
  const key = String(id).replace('number.boiler_', '');
  if (WW_TEMPS.includes(key)) return zMin(H.ww_temp, v);
  if (key === 'wwmaxtemp') return zMax(H.ww_temp, v);
  if (key === 'wwseltempsingle') return onetime ? zMin(H.ww_temp, v) : null;   // zählt nur während der Einmalladung
  if (key === 'selflowtemp') return H.heating_active && n(v) > 0 ? zMin(H.flow_temp, v) : null;
  return null;
}

/** Thermostat: beim Heizen muss die Raumtemperatur hinauf, beim Kühlen hinunter. */
export function climateState(mode, ist, soll) {
  if (mode === 'heat' || mode === 'auto') return zMin(ist, soll);
  if (mode === 'cool') return zMax(ist, soll);
  return null;   // aus, Lüften, Trocknen, Heizen/Kühlen: kein eindeutiges Ziel
}
