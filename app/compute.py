"""Aus den Home-Assistant-Zuständen den Anzeige-Stand berechnen.

Alle Leistungen in Watt, Energien in kWh, Preise in ct/kWh. Fehlende Werte sind None.
"""
from __future__ import annotations

import os
import time
from datetime import datetime
from typing import Any

_BAD = {"", "unknown", "unavailable", "none"}
_POWER = {"w": 1.0, "kw": 1000.0, "mw": 1_000_000.0}
_ENERGY = {"wh": 0.001, "kwh": 1.0, "mwh": 1000.0}


def _ids(spec: Any) -> list[str]:
    if not spec:
        return []
    items = spec if isinstance(spec, list) else [spec]
    return [i for i in items if isinstance(i, str) and i]


def _float(st: dict | None) -> float | None:
    if not st:
        return None
    raw = str(st.get("state", "")).strip()
    if raw.lower() in _BAD:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def _unit(st: dict) -> str:
    return str((st.get("attributes") or {}).get("unit_of_measurement", "")).strip().lower()


def _sum(states: dict, spec: Any, factors: dict[str, float] | None = None) -> float | None:
    total: float | None = None
    for eid in _ids(spec):
        st = states.get(eid)
        n = _float(st)
        if n is None:
            continue
        if factors:
            n *= factors.get(_unit(st), 1.0)
        total = (total or 0.0) + n
    return total


def power_w(states: dict, spec: Any) -> float | None:
    return _sum(states, spec, _POWER)


def energy_kwh(states: dict, spec: Any) -> float | None:
    return _sum(states, spec, _ENERGY)


def number(states: dict, spec: Any) -> float | None:
    return _sum(states, spec)


def text(states: dict, spec: Any) -> str | None:
    for eid in _ids(spec):
        st = states.get(eid)
        if st and str(st.get("state", "")).lower() not in _BAD:
            return str(st["state"])
    return None


def offline_since(states: dict, spec: Any) -> str | None:
    """Seit wann ein Gerät nicht antwortet: last_changed, wenn alle Entitäten unknown/unavailable sind oder fehlen.
    Ohne konfigurierte Entität None, denn dann gibt es nichts, das ausfallen könnte."""
    ids = _ids(spec)
    if not ids:
        return None
    sts = [states.get(i) for i in ids]
    if any(st and str(st.get("state")) not in ("unknown", "unavailable", "") for st in sts):
        return None
    times = [str(st.get("last_changed") or "") for st in sts if st]
    return max(times) if any(times) else ""


def flag(states: dict, spec: Any) -> bool | None:
    s = text(states, spec)
    if s is None:
        return None
    return s.lower() in ("on", "true", "home", "charging", "connected")


def _price_ct(value: float, unit: str) -> float:
    if "ct" in unit or "cent" in unit:
        return value
    if "eur" in unit or "€" in unit or value < 5:
        return value * 100
    return value


def price_now_ct(states: dict, spec: Any) -> float | None:
    for eid in _ids(spec):
        st = states.get(eid)
        n = _float(st)
        if n is not None:
            return round(_price_ct(n, _unit(st)), 2)
    return None


def day_start_ms(states: dict, spec) -> int:
    """Beginn des ersten Preisfelds von heute (ms). Aus dem Zeitstempel des Preises, sonst lokale Mitternacht."""
    for eid in _ids(spec):
        raw = ((states.get(eid) or {}).get("attributes") or {}).get("today") or []
        if raw and isinstance(raw[0], dict):
            for key in ("startsAt", "start_time", "start", "from"):
                val = raw[0].get(key)
                if isinstance(val, str):
                    try:
                        return int(datetime.fromisoformat(val).timestamp() * 1000)
                    except ValueError:
                        pass
        break
    now = datetime.now().astimezone()
    return int(now.replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)


def pv_forecast_watts(states: dict, spec: Any) -> list[list]:
    """PV-Prognose als Liste [Zeitstempel, Watt], mehrere Sensoren (Ost/West) werden je Zeitstempel addiert.

    Gelesen wird das Attribut ``watts`` (Zeitstempel -> Watt), wie es forecast.solar liefert.
    """
    total: dict[str, float] = {}
    for eid in _ids(spec):
        watts = ((states.get(eid) or {}).get("attributes") or {}).get("watts")
        if not isinstance(watts, dict):
            continue
        for ts, w in watts.items():
            if isinstance(ts, str) and isinstance(w, (int, float)):
                total[ts] = total.get(ts, 0.0) + float(w)
    return [[ts, round(total[ts])] for ts in sorted(total)]


def price_series(states: dict, spec: Any) -> dict:
    """Liest die Attribute today / tomorrow (Liste aus Zahlen oder {'total': ..})."""
    out: dict[str, list[float]] = {"today": [], "tomorrow": []}
    for eid in _ids(spec):
        st = states.get(eid)
        if not st:
            continue
        attrs = st.get("attributes") or {}
        unit = str(attrs.get("unit_of_measurement", "")).lower()
        for key in out:
            raw = attrs.get(key) or []
            vals: list[float] = []
            for item in raw:
                v = item.get("total") if isinstance(item, dict) else item
                if isinstance(v, (int, float)):
                    vals.append(float(v))
            if vals:
                factor = 1.0 if ("ct" in unit or "cent" in unit) else 100.0
                out[key] = [round(v * factor, 2) for v in vals]
        if out["today"]:
            break
    return out


# Sicherheitsgrenzen für die Steuerung (zusätzlich zu den Grenzen, die Home Assistant meldet).
LIMITS: dict[str, tuple[float, float]] = {
    "number.boiler_wwseltemp": (35, 65),
    "number.boiler_wwseltemplow": (30, 60),
    "number.boiler_selflowtemp": (20, 60),
    "number.boiler_hpmaxpower": (20, 100),
    "number.boiler_silentfrom": (0, 1425),
    "number.boiler_silentto": (0, 1425),
    "number.boiler_wwcomfoff": (40, 65),
    "number.boiler_wwecooff": (40, 65),
    "number.boiler_wwtempecoplus": (30, 60),
    "number.boiler_wwecoplusoff": (40, 65),
    "number.boiler_wwmaxtemp": (50, 65),
    "number.boiler_wwseltempsingle": (40, 65),
    "number.boiler_wwdisinfectiontemp": (60, 70),   # unter 60 °C wirkt die Desinfektion nicht mehr
    "number.boiler_wwhyston": (-10, 0),
    "number.boiler_wwhystoff": (-5, 5),
    # Wallbox: nie mehr als 16 A (11 kW), nie weniger als 6 A
    "input_number.lastmanagement_wallbox_max_strom": (6, 16),
    "input_number.lastmanagement_wallbox_max_ladepreis": (-20, 80),
    "input_number.lastmanagement_wallbox_min_pv_uberschuss": (0, 11000),
    "input_number.lastmanagement_wallbox_ein_verzogerung": (0, 30),
    "input_number.lastmanagement_wallbox_aus_verzogerung": (0, 60),
}

# Ladeeinstellungen der Wallbox: Schlüssel in settings.yaml (entities.wallbox_ctl_*) -> Name in der Oberfläche.
WALLBOX_CTL = ("aktiv", "sofort", "max_strom", "max_preis", "min_pv", "ein", "aus", "automatik", "pause")
# Fahrplan der Lade-Automatik: Feld unter "car" -> Helfer in Home Assistant (entities.car_ctl_*)
CAR_CTL = ("target_soc", "ready_by", "battery_kwh", "soc")


def wallbox_control_ids(e: dict) -> list[str]:
    return [i for k in WALLBOX_CTL for i in _ids(e.get(f"wallbox_ctl_{k}"))]


def car_control_ids(e: dict) -> list[str]:
    return [i for k in CAR_CTL for i in _ids(e.get(f"car_ctl_{k}"))[:1]]


def _car_block(states: dict, cfg: dict) -> dict:
    """Fahrzeug und Fahrplan. Werte aus den Helfern gehen vor, sonst gelten die Einstellungen der App."""
    e = cfg["entities"]
    car = {k: cfg["car"][k] for k in ("name", "battery_kwh", "target_soc", "ready_by")}
    ctl: dict[str, str] = {}
    for key in CAR_CTL:
        for eid in _ids(e.get(f"car_ctl_{key}"))[:1]:
            st = states.get(eid)
            raw = str((st or {}).get("state", "")).lower()
            if not st or raw in _BAD:
                continue
            ctl[key] = eid
            if key == "ready_by":
                car[key] = raw[:5]
            elif key != "soc":   # der Akkustand kommt aus car_soc, dort ist das Geladene schon eingerechnet
                car[key] = _float(st)
    return {**car, "ctl": ctl}


# Seite Energie · Steuerung: Rolle in der Oberfläche -> Schlüssel in settings.yaml
ENERGY_CTL: dict[str, str] = {
    **{r: f"ectl_{r}" for r in ("arbitrage", "halten", "min_spread", "ziel_soc", "ladeleistung", "akku_kwh", "min_soc_normal", "verbrauch",
                                "work_mode", "force_charge", "force_discharge", "max_charge_current", "max_discharge_current", "max_soc", "netz_limit", "min_soc_grid", "modus")},
    **{r: f"wallbox_ctl_{r}" for r in WALLBOX_CTL},
    "wallbox_auto": "wallbox_automation",
}
# Ansicht Alarm: Rolle in der Oberfläche -> Schlüssel in settings.yaml. "zustand" wird gesondert geprüft (ALARM_SET).
ALARM_CTL: dict[str, str] = {r: f"alarm_{r}" for r in ("automatik", "nachtmodus", "nacht_beginn", "nacht_ende", "nachrichten", "sirenen", "licht",
                                                        "ausgang", "eingang", "sirenendauer", "test")}
# Diese Zustände darf die App setzen. Scharf geht nur über "Wird scharf", damit Zeit zum Verlassen des Hauses bleibt.
ALARM_SET = ("Anwesend", "Wird scharf", "Nacht")
ENERGY_INFO = ("status", "max_leistung")
# Manche Regler melden winzige Schritte (0,001 kW). Mit +/- wäre das nicht bedienbar.
STEPS = {"force_charge": 0.5, "force_discharge": 0.5, "max_charge_current": 1.0, "max_discharge_current": 1.0}


def energy_control_ids(e: dict) -> list[str]:
    return [i for k in ENERGY_CTL.values() for i in _ids(e.get(k))[:1]]


def alarm_control_ids(e: dict) -> list[str]:
    return [i for k in ("alarm_zustand", *ALARM_CTL.values()) for i in _ids(e.get(k))[:1]]


def _energy_block(states: dict, e: dict) -> dict:
    out: dict[str, dict] = {}
    for role, key in ENERGY_CTL.items():
        for eid in _ids(e.get(key))[:1]:
            spec = control_spec(eid, states.get(eid))
            if spec:
                # Kein "Stand hh:mm": Helfer ändern sich oft tagelang nicht
                spec["upd"] = None
                if role in STEPS and "step" in spec:
                    spec["step"] = STEPS[role]
                out[role] = spec
    for role in ENERGY_INFO:
        for eid in _ids(e.get(f"einfo_{role}"))[:1]:
            st = states.get(eid)
            if st:
                out[role] = {"id": eid, "readonly": True, "state": str(st.get("state")), "unit": _unit_label(st)}
    return out


def _unit_label(st: dict) -> str:
    return str((st.get("attributes") or {}).get("unit_of_measurement", ""))


def _label(st: dict | None, fallback: str) -> str:
    name = str(((st or {}).get("attributes") or {}).get("friendly_name") or fallback)
    for prefix in ("ems-esp Boiler ", "ems-esp "):
        if name.startswith(prefix):
            name = name[len(prefix):]
    return name


def _epoch(iso: Any) -> int | None:
    """Zeitpunkt der letzten Aktualisierung eines Werts in Home Assistant (Sekunden)."""
    try:
        return int(datetime.fromisoformat(str(iso).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


def control_spec(eid: str, st: dict | None) -> dict | None:
    """Beschreibung eines Reglers für die Oberfläche, mit den wirksamen Grenzen."""
    if st is None:
        return None
    attrs = st.get("attributes") or {}
    domain = eid.split(".", 1)[0]
    spec: dict[str, Any] = {"id": eid, "domain": domain, "label": _label(st, eid), "state": str(st.get("state")), "upd": _epoch(st.get("last_updated"))}
    if domain in ("select", "input_select"):
        spec["options"] = list(attrs.get("options") or [])
    elif domain in ("number", "input_number"):
        lo = float(attrs.get("min", 0))
        hi = float(attrs.get("max", 100))
        if eid in LIMITS:
            lo, hi = max(lo, LIMITS[eid][0]), min(hi, LIMITS[eid][1])
        spec.update(min=lo, max=hi, step=float(attrs.get("step", 1)), unit=attrs.get("unit_of_measurement", ""))
    return spec


def _hp_block(states: dict, e: dict, hp_power: float | None) -> dict:
    def r(v: float | None, d: int = 0) -> float | None:
        return None if v is None else round(v, d)

    cons = energy_kwh(states, e["heatpump_energy_total"])
    aux = energy_kwh(states, e["heatpump_energy_aux"])
    heat = energy_kwh(states, e["heatpump_heat_total"])
    cop = round(heat / (cons + (aux or 0)), 2) if (heat and cons) else None
    flow = number(states, e["heatpump_flow_temp"])
    ret = number(states, e["heatpump_return_temp"])
    return {
        "power": r(hp_power),
        "activity": text(states, e["heatpump_activity"]),
        "compressor": r(number(states, e["heatpump_compressor"])),
        "flow_temp": r(flow, 1),
        "return_temp": r(ret, 1),
        "delta_t": r(flow - ret, 1) if (flow is not None and ret is not None) else None,
        "outdoor_temp": r(number(states, e["outdoor_temp"]), 1),
        "ww_temp": r(number(states, e["heatpump_ww_temp"]), 1),
        "ww_temp_internal": r(number(states, e["heatpump_ww_temp_internal"]), 1),
        "ww_setpoint": r(number(states, e["heatpump_ww_setpoint"]), 0),
        "ww_charging": flag(states, e["heatpump_ww_charging"]),
        "ww_target": r(number(states, e["heatpump_ww_target"]), 0),
        "ww_program": text(states, e["heatpump_ww_program"]),
        "heating_active": flag(states, e["heatpump_heating_active"]),
        "aux": text(states, e["heatpump_aux_status"]),
        "silent": text(states, e["heatpump_silent_mode"]),
        "last_error": text(states, e["heatpump_last_error"]),
        "energy": {
            "total": r(cons), "heating": r(energy_kwh(states, e["heatpump_energy_heating"])),
            "ww": r(energy_kwh(states, e["heatpump_energy_ww"])), "aux": r(aux),
            "heat_total": r(heat), "heat_heating": r(energy_kwh(states, e["heatpump_heat_heating"])),
            "heat_ww": r(energy_kwh(states, e["heatpump_heat_ww"])),
        },
        "cop": cop,
        "starts": r(number(states, e["heatpump_starts"])),
        "runtime_h": r((number(states, e["heatpump_runtime"]) or 0) / 60) if number(states, e["heatpump_runtime"]) is not None else None,
        "controls": [c for c in (control_spec(i, states.get(i)) for i in _ids(e.get("heatpump_controls"))) if c],
    }


def _conn(*values: Any) -> str:
    if all(v is not None for v in values):
        return "ok"
    if any(v is not None for v in values):
        return "warn"
    return "bad"


def build(states: dict, cfg: dict, connected: bool) -> dict:
    e = cfg["entities"]

    pv = power_w(states, e["pv_power"])
    imp = power_w(states, e["grid_import_power"])
    exp = power_w(states, e["grid_export_power"])
    chg = power_w(states, e["battery_charge_power"])
    dis = power_w(states, e["battery_discharge_power"])
    hp = power_w(states, e["heatpump_power"])
    wb = power_w(states, e["wallbox_power"])

    house = power_w(states, e["house_power"])
    if house is None and any(v is not None for v in (pv, imp, dis)):
        house = max(0.0, (pv or 0) + (imp or 0) + (dis or 0) - (exp or 0) - (chg or 0))
    rest = None
    if house is not None:
        rest = max(0.0, house - (hp or 0) - (wb or 0))

    price = price_now_ct(states, e["price_now"])
    series = price_series(states, e["price_series"])
    today = series["today"]

    imp_today = energy_kwh(states, e["grid_import_today"])
    cost = number(states, e["cost_today"])
    avg_cost = round(cost / imp_today * 100, 1) if (cost is not None and imp_today) else None

    soc = number(states, e["battery_soc"])
    plugged = flag(states, e["wallbox_plugged"])
    if plugged is None:      # Wallbox antwortet nicht: das Auto weiß es selbst
        plugged = flag(states, e["car_plugged"])
    charging = flag(states, e["wallbox_charging"])
    wb_active = (wb or 0) > 50 or bool(charging)

    def rnd(v: float | None, d: int = 0) -> float | None:
        return None if v is None else round(v, d)

    return {
        "ts": int(time.time()),
        "ha_connected": connected,
        # Für das Statistik-Popup: welche Sensoren hinter einer Einstellung stehen (nur lesbare Domänen)
        "sensor_ids": {k: ids for k, v in e.items() if (ids := [i for i in _ids(v) if i.split(".", 1)[0] in ("sensor", "binary_sensor", "number", "input_number")])},
        "power": {
            "pv": rnd(pv),
            "grid_import": rnd(imp),
            "grid_export": rnd(exp),
            "grid": rnd((imp or 0) - (exp or 0)) if (imp is not None or exp is not None) else None,
            "battery_charge": rnd(chg),
            "battery_discharge": rnd(dis),
            "battery": rnd((chg or 0) - (dis or 0)) if (chg is not None or dis is not None) else None,
            "house": rnd(house),
            "heatpump": rnd(hp),
            "wallbox": rnd(wb),
            "rest": rnd(rest),
        },
        "battery": {
            "soc": rnd(soc, 1),
            "soh": rnd(number(states, e["battery_soh"]), 0),
            "kwh": rnd(number(states, e["battery_kwh"]), 2),
            "min_soc": rnd(number(states, e["battery_min_soc"]), 0),
            "max_soc": rnd(number(states, e["battery_max_soc"]), 0),
            "mode": text(states, e["battery_mode"]),
        },
        "price": {
            "now": price,
            "today": today,
            "tomorrow": series["tomorrow"],
            "t0": day_start_ms(states, e["price_series"]),
        },
        "forecast": {"watts": pv_forecast_watts(states, e["pv_forecast_series"])},
        "energy": {
            "grid_import_today": rnd(imp_today, 1),
            "grid_export_today": rnd(energy_kwh(states, e["grid_export_today"]), 1),
            "house_today": rnd(energy_kwh(states, e["house_energy_today"]), 1),
            "pv_today": rnd(energy_kwh(states, e["pv_energy_today"]), 1),
            "cost_today": rnd(cost, 2),
            "avg_price_ct": avg_cost,
            "pv_forecast_today": rnd(energy_kwh(states, e["pv_forecast_today"]), 1),
            "pv_forecast_tomorrow": rnd(energy_kwh(states, e["pv_forecast_tomorrow"]), 1),
        },
        "wallbox": {
            "ctl": {k: control_spec(i, states.get(i)) for k in WALLBOX_CTL for i in _ids(e.get(f"wallbox_ctl_{k}"))[:1]},
            "enabled": flag(states, e["wallbox_freigabe"]),
            "plan_now": flag(states, e["wallbox_plan_jetzt"]),
            "plugged": plugged,
            "charging": wb_active,
            "session_kwh": rnd(energy_kwh(states, e["wallbox_session_energy"]), 1),
            "total_kwh": rnd(energy_kwh(states, e["wallbox_total_energy"]), 1),
            "max_current": rnd(number(states, e["wallbox_max_current"]), 1),
            "auto_on": flag(states, e["wallbox_automation"]),
            # Leistungssensor der Wallbox liefert nichts: Verbindung (z. B. Modbus) weg, Lastmanagement wirkungslos
            "offline_since": offline_since(states, e["wallbox_power"]) if connected else None,
        },
        "car": {
            **_car_block(states, cfg),
            "soc": rnd(number(states, e["car_soc"]), 0),
            "range_km": rnd(number(states, e["car_range"]), 0),
            "charging": flag(states, e["car_charging"]),
            "plugged": flag(states, e["car_plugged"]),
            "online": flag(states, e["car_online"]),
            "limit": rnd(number(states, e["car_limit"]), 0),
        },
        "heatpump": {
            "activity": text(states, e["heatpump_activity"]),
            "flow_temp": rnd(number(states, e["heatpump_flow_temp"]), 1),
            "compressor": rnd(number(states, e["heatpump_compressor"]), 0),
            "outdoor_temp": rnd(number(states, e["outdoor_temp"]), 1),
        },
        "hp": _hp_block(states, e, hp),
        "energy_ctl": _energy_block(states, e),
        "control": {"enabled": bool(cfg["system"].get("control_enabled", True))},
        "system": {"pv_kwp": cfg["system"]["pv_kwp"], "back_url": cfg["system"].get("back_url", ""), "version": os.environ.get("BED_VERSION", "dev")},
        "conns": [
            {"n": "Home Assistant", "s": "ok" if connected else "bad"},
            {"n": "FoxESS", "s": _conn(pv, soc)},
            {"n": "KEBA", "s": _conn(plugged)},
            {"n": "Buderus", "s": _conn(hp)},
            {"n": "Tibber", "s": _conn(price)},
        ],
    }
