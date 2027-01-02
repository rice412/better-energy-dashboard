"""Kleiner Ersatz für Home Assistant zum lokalen Entwickeln und Testen.

Start:  python tools/fake_ha.py      (hört auf 127.0.0.1:8123)
Dann:   HA_URL=http://127.0.0.1:8123 HA_TOKEN=test BED_CONFIG_DIR=/tmp/bedcfg \
        python -m uvicorn app.main:app --port 8099
"""
from __future__ import annotations

import asyncio
import copy
import math
import sys
from datetime import datetime, timedelta, timezone

from aiohttp import WSMsgType, web


def _st(eid, state, unit=None, **attrs):
    a = dict(attrs)
    if unit:
        a["unit_of_measurement"] = unit
    return {"entity_id": eid, "state": str(state), "attributes": a}


def _prices():
    # 96 Viertelstunden in EUR/kWh: nachts günstig, Spitze am Nachmittag
    return [{"total": round(0.34 + 0.12 * (1 + math.sin((i / 96 * 2 * math.pi) - 2.0)) / 2 + (0.06 if 68 <= i <= 80 else 0), 4)} for i in range(96)]


def _watts(scale):
    # PV-Prognose in Stundenwerten für heute und morgen (naive Ortszeit wie bei forecast.solar)
    out = {}
    base = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    for d in (0, 1):
        for h in range(24):
            w = max(0.0, math.sin((h - 7) / 10 * math.pi)) * 3200 * scale * (1 if d == 0 else 0.7) if 7 <= h <= 17 else 0
            out[(base + timedelta(days=d, hours=h)).strftime("%Y-%m-%d %H:%M:%S")] = round(w)
    return out


STATES = {s["entity_id"]: s for s in [
    _st("sensor.pv_power_foxess_modbus_adapter", 2.763, "kW"),
    _st("sensor.power_zuhause", 350, "W"),
    _st("sensor.power_production_zuhause", 0, "W"),
    _st("sensor.foxess_modbus_adapter_battery_charge", 0.9, "kW"),
    _st("sensor.foxess_modbus_adapter_battery_discharge", 0, "kW"),
    _st("sensor.boiler_hpcurrpower", 1247, "W"),
    _st("sensor.keba_modbus_ladeleistung", "0.0", "kW"),
    _st("sensor.foxess_modbus_adapter_battery_soc", 46, "%"),
    _st("sensor.foxess_modbus_adapter_battery_soh", 94, "%"),
    _st("sensor.foxess_modbus_adapter_bms_kwh_remaining", 8.19, "kWh"),
    _st("number.foxess_modbus_adapter_min_soc", 15),
    _st("sensor.accumulated_consumption_zuhause", 16.2, "kWh"),
    _st("sensor.accumulated_production_zuhause", 0.05, "kWh"),
    _st("sensor.foxess_modbus_adapter_load_energy_today", 8.0, "kWh"),
    _st("sensor.foxess_modbus_adapter_solar_energy_today", 1.0, "kWh"),
    _st("sensor.accumulated_cost_zuhause", 6.13, "EUR"),
    _st("sensor.energy_production_today", 2.304, "kWh"),
    _st("sensor.energy_production_today_2", 2.012, "kWh"),
    _st("sensor.energy_production_tomorrow", 1.564, "kWh"),
    _st("sensor.energy_production_tomorrow_2", 1.58, "kWh"),
    _st("sensor.tibber_price_aktueller_strompreis", 52.71, "ct/kWh"),
    _st("sensor.tibber_prices", 0.5271, "EUR/kWh", today=_prices(), tomorrow=_prices()),
    _st("sensor.solar_forecast_ost_raw", 1, "W", watts=_watts(0.55)),
    _st("sensor.solar_forecast_west_raw", 1, "W", watts=_watts(0.45)),
    _st("binary_sensor.keba_modbus_stecker", "off"),
    _st("binary_sensor.keba_modbus_ladestatus", "off"),
    _st("sensor.keba_modbus_sitzungsenergie", "unknown", "kWh"),
    _st("sensor.keba_modbus_gesamtenergie", "unknown", "kWh"),
    _st("sensor.keba_modbus_maximalstrom", "unknown", "A"),
    _st("automation.lastmanagement_wallbox_dynamischer_ladestrom", "off"),
    _st("input_boolean.lastmanagement_aktiv", "on", friendly_name="Lastmanagement Aktiv"),
    _st("input_boolean.lastmanagement_wallbox_sofortladen", "off", friendly_name="Lastmanagement Wallbox Sofortladen"),
    _st("input_boolean.lastmanagement_wallbox_pause", "off", friendly_name="Lastmanagement Wallbox Pause"),
    _st("input_select.lastmanagement_batterie_modus", "Automatisch", friendly_name="Lastmanagement Batterie Modus", options=["Automatisch", "Jetzt laden", "Nicht entladen"]),
    _st("input_boolean.lastmanagement_wallbox_freigabe", "off", friendly_name="Lastmanagement Wallbox Freigabe"),
    _st("input_number.lastmanagement_wallbox_max_strom", 16.0, min=1, max=32, step=1, friendly_name="Lastmanagement Wallbox Max Strom"),
    _st("input_number.lastmanagement_wallbox_max_ladepreis", 35.0, min=0, max=100, step=0.5, friendly_name="Lastmanagement Wallbox Max Ladepreis"),
    _st("input_number.lastmanagement_wallbox_min_pv_uberschuss", 0.0, min=0, max=11000, step=100, friendly_name="Lastmanagement Wallbox Min PV Überschuss"),
    _st("input_number.lastmanagement_wallbox_ein_verzogerung", 2.0, min=0, max=60, step=1, friendly_name="Lastmanagement Wallbox Ein Verzögerung"),
    _st("input_number.lastmanagement_wallbox_aus_verzogerung", 5.0, min=0, max=60, step=1, friendly_name="Lastmanagement Wallbox Aus Verzögerung"),
    _st("automation.lastmanagement_wallbox_dynamischer_ladestrom_modbus", "on"),
    _st("automation.lastmanagement_batterie_preis_arbitrage", "on"),
    _st("input_boolean.lastmanagement_batterie_halten", "on"),
    _st("input_number.lastmanagement_min_preisspread", 15.0, "ct", min=5, max=80, step=1),
    _st("input_number.lastmanagement_netzladung_ziel_soc", 90.0, "%", min=20, max=100, step=5),
    _st("input_number.lastmanagement_netzladung_leistung", 4.0, "kW", min=0.5, max=5, step=0.5),
    _st("input_number.lastmanagement_batterie_kwh", 8.25, "kWh", min=1, max=100, step=0.05),
    _st("input_number.lastmanagement_min_soc_normal", 15.0, "%", min=10, max=50, step=1),
    _st("input_number.lastmanagement_hausverbrauch_kw", 1.0, "kW", min=0.2, max=5, step=0.1),
    _st("input_number.lastmanagement_hausanschluss_limit", 30000.0, "W", min=5000, max=34500, step=500),
    _st("input_text.lastmanagement_status", "Halten (16 %) bis 16:30 | jetzt 22.9 ct | Spitze 35.0 ct um 18:00 | Spread 19 ct"),
    _st("select.foxess_modbus_adapter_work_mode", "Self Use", options=["Self Use", "Feed-in First", "Back-up", "Peak Shaving", "Force Charge", "Force Discharge"]),
    _st("number.foxess_modbus_adapter_force_charge_power", 4.0, "kW", min=0, max=12, step=0.001),
    _st("number.foxess_modbus_adapter_force_discharge_power", 5.0, "kW", min=0, max=12, step=0.001),
    _st("number.foxess_modbus_adapter_max_charge_current", 26.0, "A", min=0, max=50, step=0.1),
    _st("number.foxess_modbus_adapter_max_discharge_current", 26.0, "A", min=0, max=50, step=0.1),
    _st("number.foxess_modbus_adapter_max_soc", 95, "%", min=10, max=100, step=1),
    _st("number.foxess_modbus_adapter_min_soc_on_grid", 16, "%", min=10, max=100, step=1),
    _st("sensor.wallbox_max_ladeleistung", 11.04, "kW"),
    _st("input_boolean.lastmanagement_wallbox_automatik", "off", friendly_name="Lastmanagement Wallbox Automatik"),
    _st("binary_sensor.lastmanagement_auto_guenstig_laden", "off"),
    _st("input_number.lastmanagement_auto_ladeziel", 80.0, "%", min=20, max=100, step=5),
    _st("input_number.lastmanagement_auto_akkugroesse", 77.0, "kWh", min=10, max=250, step=1),
    _st("input_number.lastmanagement_auto_akkustand_eingabe", 0.0, "%", min=0, max=100, step=1),
    _st("input_datetime.lastmanagement_auto_abfahrt", "08:30:00", has_date=False, has_time=True),
    _st("sensor.lastmanagement_auto_akkustand", "unknown", "%"),
    _st("input_number.tavascan_reichweite", 0.0),
    _st("input_boolean.tavascan_ladt", "off"),
    _st("sensor.boiler_hpactivity", "Warmwasser"),
    _st("sensor.boiler_curflowtemp", 28.0, "°C"),
    _st("sensor.boiler_hpcompspd", 43, "%"),
    _st("sensor.boiler_outdoortemp", 6.7, "°C"),
    _st("sensor.boiler_rettemp", 23.5, "°C", friendly_name="ems-esp Boiler Rücklauftemperatur"),
    _st("sensor.boiler_hptw1", 43.8, "°C", friendly_name="ems-esp Boiler DHW Reservoir (TW1)"),
    _st("sensor.boiler_wwcurtemp", 49.1, "°C"),
    _st("number.boiler_wwseltemp", 51, "°C"),
    _st("binary_sensor.boiler_wwcharging", "on"),
    _st("binary_sensor.boiler_heatingactive", "off"),
    _st("sensor.boiler_auxheaterstatus", "aus"),
    _st("sensor.boiler_lastcode", "A01(5514) 06.12.2026 03:38 - 06.12.2026 03:39"),
    _st("select.boiler_silentmode", "auto"),
    _st("sensor.boiler_nrgconscomptotal", 10782, "kWh"),
    _st("sensor.boiler_nrgconscompheating", 4179, "kWh"),
    _st("sensor.boiler_nrgconscompww", 6599, "kWh"),
    _st("sensor.boiler_auxelecheatnrgconstotal", 205, "kWh"),
    _st("sensor.boiler_nrgsupptotal", 37684, "kWh"),
    _st("sensor.boiler_nrgsuppheating", 17652, "kWh"),
    _st("sensor.boiler_nrgsuppww", 20027, "kWh"),
    _st("sensor.boiler_totalcompstarts", 4591),
    _st("sensor.boiler_uptimetotal", 1749597, "min"),
    _st("switch.boiler_wwactivated", "on", friendly_name="ems-esp Boiler WWK Aktiviert"),
    _st("switch.boiler_wwonetime", "off", friendly_name="ems-esp Boiler WWK Einmalladung"),
    _st("number.boiler_wwseltemp", 51, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Gewählte Temperatur"),
    _st("number.boiler_wwseltemplow", 46, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Ausgewählte untere Temperatur"),
    _st("number.boiler_wwcomfoff", 63, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Komfort Ausschalttemp."),
    _st("number.boiler_wwecooff", 58, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK ECO Ausschalttemp."),
    _st("number.boiler_wwtempecoplus", 42, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Ausgewählte ECO+ Temperatur"),
    _st("number.boiler_wwecoplusoff", 57, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK ECO+ Ausschalttemp."),
    _st("number.boiler_wwmaxtemp", 64, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Maximale Temperatur"),
    _st("number.boiler_wwseltempsingle", 60, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Einmalladungstemperatur"),
    _st("number.boiler_wwdisinfectiontemp", 65, "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Desinfektionstemperatur"),
    _st("number.boiler_wwhyston", -2, "°C", min=-20, max=0, step=1, friendly_name="ems-esp Boiler WWK Einschalttemperaturdifferenz"),
    _st("number.boiler_wwhystoff", 0, "°C", min=-20, max=20, step=1, friendly_name="ems-esp Boiler WWK Ausschalttemperaturdifferenz"),
    _st("sensor.boiler_wwsettemp", 58, "°C", friendly_name="ems-esp Boiler WWK Solltemperatur"),
    _st("select.thermostat_wwmode", "Eigenprog.", options=["aus", "Eigenprog."], friendly_name="ems-esp Thermostat WWK Betriebsart"),
    _st("select.boiler_wwcomfort1", "gehobener Komfort", options=["gehobener Komfort", "Eco"], friendly_name="ems-esp Boiler WWK Komfort-Modus"),
    _st("select.boiler_wwcircmode", "3x3min", options=["aus", "1x3min", "2x3min", "3x3min", "4x3min", "5x3min", "6x3min", "kontinuierlich"], friendly_name="ems-esp Boiler WWK Zirkulationspumpenmodus"),
    _st("switch.boiler_wwcirc", "off", friendly_name="ems-esp Boiler WWK Zirkulation aktiv"),
    _st("switch.boiler_heatingactivated", "on", friendly_name="ems-esp Boiler Heizbetrieb aktiviert"),
    _st("number.boiler_selflowtemp", 24, "°C", min=0, max=90, step=1, friendly_name="ems-esp Boiler Gewählte Vorlauftemperatur"),
    _st("number.boiler_hpmaxpower", 100, "%", min=0, max=100, step=1, friendly_name="ems-esp Boiler Max. Kompressorleistung"),
    _st("select.boiler_silentmode", "auto", options=["aus", "auto", "an"], friendly_name="ems-esp Boiler Silentmodus"),
    _st("number.boiler_silentfrom", 1320, "min", min=0, max=3810, step=15, friendly_name="ems-esp Boiler Silentmodus Start"),
    _st("number.boiler_silentto", 360, "min", min=0, max=3810, step=15, friendly_name="ems-esp Boiler Silentmodus Ende"),
    _st("select.boiler_hppumpmode", "auto", options=["auto", "kontinuierlich"], friendly_name="ems-esp Boiler Primärer Wärmepumpenmodus"),
    _st("switch.boiler_auxheateroff", "on", friendly_name="ems-esp Boiler Zusatzheizer deaktivieren"),
    _st("select.boiler_auxheatrmode", "Eco", options=["Eco", "Komfort"], friendly_name="ems-esp Boiler Zusatzheizungsmodus"),
    _st("select.boiler_maxheatheat", "4 kW", options=["0 kW", "2 kW", "3 kW", "4 kW", "6 kW", "9 kW"], friendly_name="ems-esp Boiler Heizstab Limit Leistung"),
    _st("select.boiler_maxheatcomp", "2 kW", options=["0 kW", "2 kW", "3 kW", "4 kW", "6 kW", "9 kW"], friendly_name="ems-esp Boiler Heizstab Limit mit Kompressor"),
    _st("select.boiler_wwmaxheat", "2 kW", options=["0 kW", "2 kW", "3 kW", "4 kW", "6 kW", "9 kW"], friendly_name="ems-esp Boiler WWK Heizstab Limit für WW"),
    _st("sensor.boiler_hptc0", 23.5, "°C", friendly_name="ems-esp Boiler Kältemittelrücklauf (TC0)"),
    _st("sensor.boiler_hpph1", 0.6, "°C", friendly_name="ems-esp Boiler Hochdrucktemperatur (PH1)"),
    _st("sensor.boiler_hppl1", 1.2, "°C", friendly_name="ems-esp Boiler Niederdrucktemperatur (PL1)"),
    _st("sensor.boiler_hp4way", "Kühlen & Abtauen", friendly_name="ems-esp Boiler 4-Wege-Ventil"),
]}


def _month_stats(req: dict) -> dict:
    """Erfundene Monatswerte (change) für die Energie-Statistik: Sommer viel PV, Winter viel Netzbezug."""
    start = datetime.fromisoformat(req["start_time"])
    end = datetime.fromisoformat(req["end_time"])
    out = {}
    for sid in req["statistic_ids"]:
        rows, y, m = [], start.year, start.month
        while datetime(y, m, 1, tzinfo=start.tzinfo) < end:
            sun = math.sin((m - 3) / 12 * 2 * math.pi) * 0.5 + 0.5   # 0 im Winter, 1 im Sommer
            k = 1.0 if y == start.year else 1.08   # aktuelles Jahr etwas besser
            if "consumption" in sid:
                v = (520 - 380 * sun) / k
            elif "production" in sid:
                v = (40 + 520 * sun) * k
            elif "solar" in sid:
                v = (90 + 1050 * sun) * k
            elif "load" in sid:
                v = 720 - 220 * sun
            elif "cost" in sid:
                v = (520 - 380 * sun) / k * 0.31
            else:
                v = 100
            t = datetime(y, m, 1, tzinfo=start.tzinfo)
            rows.append({"start": int(t.timestamp() * 1000), "change": round(v, 2)})
            m += 1
            if m > 12:
                y, m = y + 1, 1
        out[sid] = rows
    return out


def _house_kw(t: datetime) -> dict:
    """Erfundene, in sich stimmige Leistungen (kW): Batterie lädt nachts, entlädt abends, Auto lädt jede dritte Nacht."""
    loc = t.astimezone()
    h = loc.hour + loc.minute / 60
    pv = max(0.0, math.sin((h - 8) / 8 * math.pi)) * 1.8 if 8 <= h <= 16 else 0.0
    base = 0.7 + (0.9 if 17 <= h < 21 else 0.0) + (0.4 if loc.weekday() >= 5 and 9 <= h < 13 else 0.0)
    wb = 10.8 if loc.toordinal() % 3 == 0 and 1 <= h < 4 else 0.0
    chg = 3.2 if 2 <= h < 4 else 0.0
    dis = min(base, 1.6) if 16 <= h < 20 else 0.0
    net = base + wb + chg / 0.95 - pv - dis * 0.95
    return {"pv_power": pv, "power_zuhause": max(0.0, net), "production": max(0.0, -net), "battery_charge": chg, "battery_discharge": dis, "ladeleistung": wb,
            "strompreis": _prices()[int(h * 4)]["total"] * 100, "battery_soc": 15 + 75 * (h - 2) / 2 if 2 <= h < 4 else 90 if 4 <= h < 16 else 15 + 75 * max(0.0, 20 - h) / 4 if h >= 16 else 15,
            "sitzungsenergie": 32.4 * min(1.0, max(0.0, (h - 1) / 3)) if loc.toordinal() % 3 == 0 else 32.4}


def _power_stats(req: dict, start: datetime, end: datetime, step: timedelta) -> dict:
    keys = {sid: next((k for k in ("production", "power_zuhause", "pv_power", "battery_charge", "battery_discharge", "ladeleistung", "strompreis", "battery_soc", "sitzungsenergie") if k in sid), None)
            for sid in req["statistic_ids"]}
    out: dict = {sid: [] for sid in keys}
    t = start
    while t < end:
        now = _house_kw(t)
        for sid, k in keys.items():
            if k:
                state = k in ("strompreis", "sitzungsenergie")   # Zähler und Preise liefern "state", Leistungen "mean"
                out[sid].append({"start": int(t.timestamp() * 1000), "end": int((t + step).timestamp() * 1000), "mean": None if state else now[k], "state": now[k] if state else None})
        t += step
    return out


def _wetter(sid: str, t: datetime) -> float:
    """Erfundenes Wetter für die Solarprognose: in ein paar Stunden Frost und Schnee, sonst trocken."""
    d = t.astimezone()
    if "einstrahlung" in sid:
        h = d.hour + 0.5
        return round(150 * max(0.0, math.sin((h - 7.5) / 9 * math.pi)), 1) if 7.5 <= h <= 16.5 else 0.0
    ahead = (t - datetime.now(timezone.utc)).total_seconds() / 3600
    if "aussen" in sid:
        return -2.0 if ahead > 3 else 3.0
    return 0.6 if 3 < ahead < 12 else 0.0


def _wetter_data(sid: str) -> list[dict]:
    t0 = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    return [{"datetime": (t0 + timedelta(hours=n)).isoformat(), "value": _wetter(sid, t0 + timedelta(hours=n))} for n in range(72)]


for _sid, _u in (("sensor.wetter_einstrahlung", "W/m²"), ("sensor.wetter_aussen", "°C"), ("sensor.wetter_niederschlag", "mm/h")):
    STATES[_sid] = _st(_sid, _wetter(_sid, datetime.now(timezone.utc)), _u, data=_wetter_data(_sid))


def _statistics(req: dict) -> dict:
    """Erfundene Statistik: Stundenmittel bzw. Tageswerte."""
    if req.get("period") == "month" and "change" in (req.get("types") or []):
        return _month_stats(req)
    start = datetime.fromisoformat(req["start_time"])
    end = datetime.fromisoformat(req["end_time"])
    if req.get("period") == "day" and req.get("types") == ["state"]:   # Endstände der Tageszähler
        months = _month_stats({**req, "start_time": start.replace(day=1).isoformat()})
        by = {sid: {datetime.fromtimestamp(r["start"] / 1000, start.tzinfo).strftime("%Y-%m"): r["change"] / 30 for r in rows} for sid, rows in months.items()}
        days = [start + timedelta(days=n) for n in range((end - start).days + 1)]
        return {sid: [{"start": int(t.timestamp() * 1000), "state": round(v[t.strftime("%Y-%m")], 3)} for t in days] for sid, v in by.items()}
    if req["statistic_ids"] == ["sensor.wetter_luftdruck"]:
        t0 = start.replace(minute=0, second=0, microsecond=0)
        rows = [t0 + timedelta(hours=n) for n in range(int((end - t0).total_seconds() // 3600))]
        return {"sensor.wetter_luftdruck": [{"start": int(t.timestamp() * 1000), "mean": 1003 + 12 * math.cos((end - t).total_seconds() / 3600 / 14)} for t in rows]}
    if any("sensor.wetter_" in s for s in req["statistic_ids"]):
        out, t0 = {}, start.replace(minute=0, second=0, microsecond=0)
        for sid in req["statistic_ids"]:
            out[sid] = [{"start": int((t0 + timedelta(hours=n)).timestamp() * 1000), "mean": _wetter(sid, t0 + timedelta(hours=n))} for n in range(int((end - t0).total_seconds() // 3600))]
        return out
    step = {"5minute": timedelta(minutes=5), "hour": timedelta(hours=1), "day": timedelta(days=1), "month": timedelta(days=30)}[req["period"]]
    if any("ladeleistung" in s for s in req["statistic_ids"]) and any("power_zuhause" in s for s in req["statistic_ids"]):
        return _power_stats(req, start, end, step)
    if req.get("types") and "change" not in req["types"] and req["period"] != "hour":
        req = {**req, "period": "hour"}   # Mittel in jeder Periode wie Stundenwerte berechnen
    out = {}
    for sid in req["statistic_ids"]:
        rows, t, n = [], start, 0
        while t < end:
            h = t.astimezone().hour
            if "change" not in (req.get("types") or ["mean"]):
                if "hpcurrpower" in sid:
                    v = 0 if h in (2, 3) else 900 + 700 * math.sin(n / 3)
                elif "curflowtemp" in sid:
                    v = 26 + 4 * math.sin(n / 4)
                elif "outdoor" in sid:
                    v = 3 + 4 * math.sin((h - 9) / 24 * 2 * math.pi)
                elif "rettemp" in sid:
                    v = 22 + 3 * math.sin(n / 4)
                elif "temp" in sid:
                    v = 21 + 1.5 * math.sin((h - 14) / 24 * 2 * math.pi) + 0.3 * math.sin(n / 7)
                elif "feuchte" in sid or "soc" in sid:
                    v = 50 + 15 * math.sin(n / 9)
                else:
                    v = 44 + 3 * math.sin(n / 5)
                rows.append({"start": int(t.timestamp() * 1000), "end": int((t + step).timestamp() * 1000), "mean": v, "min": v - 0.6, "max": v + 0.6})
            else:
                base = {"nrgsupptotal": 70, "nrgconscomptotal": 20, "nrgconscompheating": 9, "nrgconscompww": 11, "auxelec": 1.2}
                v = next((b for k, b in base.items() if k in sid), 1) * (1 + 0.25 * math.sin(n))
                rows.append({"start": int(t.timestamp() * 1000), "end": int((t + step).timestamp() * 1000), "change": v})
            t += step
            n += 1
        out[sid] = rows
    return out


# Kleines Haus zum Testen der Raumstrategie: Bereiche, Geräte, Entitäten mit Labels.
_AREAS = [("wohnzimmer", "Wohnzimmer"), ("kueche", "Küche"), ("gaste_bad", "Gäste Bad"), ("garage", "Garage")]
FAKE_LABELS = [{"label_id": lid, "name": n, "color": c, "icon": None, "description": d} for lid, n, c, d in (
    ("no_dboard", "no-dboard", "red", "Im Dashboard ausblenden"), ("licht", "Licht", "amber", None), ("sensor", "Sensor", "blue", None),
    ("rollladen", "Rollladen", "teal", None), ("wichtig", "Wichtig", "#e040fb", None))]
HOME_REG = {
    "area_registry": [{"area_id": a, "name": n} for a, n in _AREAS],
    "device_registry": [{"id": "d1", "area_id": "wohnzimmer", "labels": []}, {"id": "d2", "area_id": "kueche", "labels": ["no_dboard"]}, {"id": "d3", "area_id": "garage", "labels": []}],
    "entity_registry": [
        {"entity_id": "light.wz_decke", "device_id": "d1", "labels": []}, {"entity_id": "light.wz_stehlampe", "area_id": "wohnzimmer", "labels": []},
        {"entity_id": "light.ku_decke", "area_id": "kueche", "labels": []}, {"entity_id": "light.ku_led_streifen", "area_id": "kueche", "labels": []}, {"entity_id": "light.wz_leselampe", "area_id": "wohnzimmer", "labels": []}, {"entity_id": "light.ku_versteckt", "device_id": "d2", "labels": []},
        {"entity_id": "cover.wz_fenster", "area_id": "wohnzimmer", "labels": []}, {"entity_id": "cover.gb_fenster", "area_id": "gaste_bad", "labels": []},
        {"entity_id": "binary_sensor.ku_fenster", "area_id": "kueche", "labels": []}, {"entity_id": "sensor.gb_batt", "area_id": "gaste_bad", "labels": []},
        {"entity_id": "sensor.wz_temp", "area_id": "wohnzimmer", "labels": []}, {"entity_id": "light.wohnzimmer_dimmer_kaminlicht", "area_id": "wohnzimmer", "labels": []},
        {"entity_id": "media_player.wz_tv", "area_id": "wohnzimmer", "labels": []}, {"entity_id": "switch.wz_ambilight", "area_id": "wohnzimmer", "labels": []},
        {"entity_id": "cover.garagentor", "device_id": "d3", "labels": []}, {"entity_id": "button.garagentor_vent", "device_id": "d3", "labels": []},
        {"entity_id": "button.garagentor_half", "device_id": "d3", "labels": []}, {"entity_id": "button.garagentor_impulse", "device_id": "d3", "labels": []},
        {"entity_id": "select.wz_stimmung", "area_id": "wohnzimmer", "labels": []}, {"entity_id": "switch.wz_neustart", "area_id": "wohnzimmer", "labels": [], "entity_category": "config"},
    ],
}
for _s in (
    _st("light.wz_decke", "on", friendly_name="Wohnzimmer Decke"), _st("light.wz_stehlampe", "off", friendly_name="Stehlampe"),
    _st("light.ku_decke", "off", friendly_name="Küche Decke", supported_color_modes=["brightness"], color_mode=None),
    _st("light.ku_led_streifen", "on", friendly_name="Küche LED-Streifen", supported_color_modes=["rgb"], color_mode="rgb", brightness=180, hs_color=[200.0, 80.0], effect="Solid", effect_list=["Solid", "Blink", "Rainbow", "Fire 2012", "Colorloop"]),
    _st("light.wz_leselampe", "on", friendly_name="Leselampe", supported_color_modes=["color_temp", "hs"], color_mode="color_temp", brightness=128, color_temp_kelvin=3000, min_color_temp_kelvin=2200, max_color_temp_kelvin=6500), _st("light.ku_versteckt", "on", friendly_name="Versteckt"),
    _st("cover.wz_fenster", "open", friendly_name="Fenster", current_position=100, supported_features=15), _st("cover.gb_fenster", "closed", friendly_name="Fenster", current_position=0, supported_features=15),
    _st("binary_sensor.ku_fenster", "on", friendly_name="Küche Fenster Kontakt", device_class="window"),
    _st("sensor.gb_batt", "14", "%", friendly_name="Gäste Bad Thermostat Batterie", device_class="battery"),
    _st("sensor.wz_temp", "21.4", "°C", friendly_name="Wohnzimmer Temperatur", device_class="temperature"),
    _st("switch.aduro_h3_power", "off", friendly_name="Aduro H3 Strom"), _st("sensor.aduro_h3_state", "Aus", friendly_name="Aduro H3 Zustand"),
    _st("number.aduro_h3_heat_level", "2", min=1, max=3, step=1), _st("number.aduro_h3_target_temperature", "22.0", "°C", min=5, max=35, step=1),
    _st("sensor.aduro_h3_pellet_percentage", "64.0", "%"), _st("sensor.aduro_h3_smoke_temp", "36.7", "°C"), _st("sensor.aduro_h3_power_kw", "0.0", "kW"),
    _st("sensor.wohnzimmer_blu_ht_temperature", "20.4", "°C", device_class="temperature"),
    _st("automation.wohnzimmer_kaminsteuerung", "on"), _st("light.wohnzimmer_dimmer_kaminlicht", "off", friendly_name="Kaminlicht"),
    _st("input_datetime.kamin_start", "05:00:00"), _st("input_datetime.kamin_ende", "21:30:00"),
    _st("input_number.kamin_temp_ein", "22.0", "°C", min=10, max=30, step=0.5), _st("input_number.kamin_temp_aus", "23.5", "°C", min=10, max=30, step=0.5),
    _st("media_player.wz_tv", "on", friendly_name="Wohnzimmer Fernseher", device_class="tv", source="HDMI 1", source_list=["Fernsehen", "HDMI 1", "HDMI 2"], volume_level=0.3, is_volume_muted=False, supported_features=155581),
    _st("switch.wz_ambilight", "off", friendly_name="Wohnzimmer Ambilight"), _st("switch.wz_neustart", "off", friendly_name="Wohnzimmer Neustart"),
    _st("cover.garagentor", "closed", friendly_name="Garagentor", device_class="garage", current_position=0, supported_features=15),
    _st("button.garagentor_vent", "unknown", friendly_name="Garagentor Lüften"), _st("button.garagentor_half", "unknown", friendly_name="Garagentor Halb"),
    _st("button.garagentor_impulse", "unknown", friendly_name="Garagentor Impuls"),
    _st("select.wz_stimmung", "Hell", friendly_name="Wohnzimmer Stimmung", options=["Hell", "Film"]),
    _st("sun.sun", "above_horizon", elevation=12.4, azimuth=134.2, rising=True),
    _st("sensor.fake_vertretung", "2", friendly_name="Vertretungsplan", plan_date="Dienstag · 15. Dezember 2026", last_update="x", vertretungen=[
        {"stunde": "3-4", "fach": "Ge", "raum": "R 234", "info": "für Ge, Vertretung, Aufgaben erteilt"}, {"stunde": "7-8", "fach": "---", "raum": "", "info": "Sp fällt aus"}]),
    _st("binary_sensor.fake_schule_neu", "on", friendly_name="Schule Änderung offen"),
    _st("person.anna", "home", friendly_name="Anna", latitude=53.8921, longitude=11.4647),
    _st("person.jonas", "not_home", friendly_name="Jonas", latitude=53.8996, longitude=11.4572),
    _st("person.mia", "home", friendly_name="Mia", latitude=53.8921, longitude=11.4647),   # am selben Ort wie Anna
):
    STATES[_s["entity_id"]] = _s
# Automationen mit Raum (erfundene Namen); eine ohne Raum erscheint nirgends
for _eid, _area, _name, _on, _mins in (("automation.wz_abendlicht", "wohnzimmer", "Wohnzimmer Abendlicht", "on", 95),
                                       ("automation.wz_rollo_morgens", "wohnzimmer", "Wohnzimmer Rollo morgens", "off", 60 * 24 * 40),
                                       ("automation.wz_tv_pause", "wohnzimmer", "Fernseher pausieren bei Anruf", "on", None),
                                       ("automation.ku_kaffee", "kueche", "Kaffeemaschine morgens", "on", 30),
                                       ("automation.backup", None, "Backup prüfen", "on", 5)):
    STATES[_eid] = _st(_eid, _on, friendly_name=_name, mode="single", current=0,
                       last_triggered=(datetime.now(timezone.utc) - timedelta(minutes=_mins)).isoformat() if _mins else None)
    if _area:
        HOME_REG["entity_registry"].append({"entity_id": _eid, "area_id": _area, "labels": []})
# Weitere Arten für das Entitäts-Popup (erfundene Namen)
STATES["lock.garage_tuer"] = _st("lock.garage_tuer", "locked", friendly_name="Garage Tür", supported_features=1)
STATES["climate.wz_thermostat"] = _st("climate.wz_thermostat", "heat", friendly_name="Wohnzimmer Thermostat", temperature=21.0, current_temperature=20.4,
                                      min_temp=7, max_temp=30, target_temp_step=0.5, hvac_modes=["off", "heat", "auto"], preset_modes=["comfort", "eco", "boost"], preset_mode="comfort")
STATES["climate.kueche_display"] = _st("climate.kueche_display", "heat", friendly_name="Küche Wanddisplay", temperature=22.0, current_temperature=20.8,
                                       current_humidity=58, hvac_action="heating", min_temp=5, max_temp=35, target_temp_step=0.5, hvac_modes=["off", "heat"], supported_features=385)
# Wetter (Vorhersage über weather.get_forecasts) für eigene Karten
STATES["weather.zuhause"] = _st("weather.zuhause", "partlycloudy", friendly_name="Wetter", temperature=6.4, temperature_unit="°C", humidity=81, wind_speed=14, wind_speed_unit="km/h",
                                supported_features=3, attribution="Beispieldienst A")
# Zweite Quelle für die gemischte Vorhersage und ein zweiter Eintrag desselben Dienstes, der nicht doppelt zählen darf
STATES["weather.zweite"] = _st("weather.zweite", "cloudy", friendly_name="Zweiter Dienst", temperature=6.0, temperature_unit="°C", supported_features=3, attribution="Beispieldienst B")
STATES["weather.zweite_kopie"] = _st("weather.zweite_kopie", "cloudy", friendly_name="Zweiter Dienst, Kopie", temperature=6.0, temperature_unit="°C", supported_features=3, attribution="Beispieldienst B")
STATES["sensor.wetter_luftdruck"] = _st("sensor.wetter_luftdruck", "1015.0", "hPa", friendly_name="Luftdruck", device_class="pressure", state_class="measurement")
STATES["sensor.garten_temperatur"] = _st("sensor.garten_temperatur", "5.9", "°C", friendly_name="Garten Temperatur", device_class="temperature", state_class="measurement")
for _e, _a in (("lock.garage_tuer", "garage"), ("climate.wz_thermostat", "wohnzimmer"), ("climate.kueche_display", "kueche")):
    HOME_REG["entity_registry"].append({"entity_id": _e, "area_id": _a, "labels": []})
# Zwei erfundene Kameras mit Funktionen wie bei Reolink (Licht, Sirene, Schwenken, Erkennung, Einstellungen)
HOME_REG["device_registry"] += [{"id": "cam1", "name": "Kamera Hof", "area_id": "garage", "labels": []},
                                {"id": "cam2", "name": "Kamera Flur", "area_id": "kueche", "labels": []}]
for _eid, _dev, _state, _attrs, _cat in (
    ("camera.kamera_hof_sub", "cam1", "idle", {"friendly_name": "Kamera Hof Sub", "supported_features": 2}, None),
    ("camera.kamera_hof_main", "cam1", "idle", {"friendly_name": "Kamera Hof Main", "supported_features": 2}, None),
    ("camera.kamera_flur_fluent", "cam2", "idle", {"friendly_name": "Kamera Flur Fluent", "supported_features": 2}, None),
    ("light.kamera_hof_flutlicht", "cam1", "off", {"friendly_name": "Kamera Hof Flutlicht", "supported_color_modes": ["onoff"]}, None),
    ("siren.kamera_hof_sirene", "cam1", "off", {"friendly_name": "Kamera Hof Sirene"}, None),
    ("switch.kamera_hof_aufnahme", "cam1", "on", {"friendly_name": "Kamera Hof Aufnahme"}, "config"),
    ("switch.kamera_hof_infrarot", "cam1", "on", {"friendly_name": "Kamera Hof Infrarot"}, "config"),
    ("binary_sensor.kamera_hof_bewegung", "cam1", "on", {"friendly_name": "Kamera Hof Bewegung", "device_class": "motion"}, None),
    ("binary_sensor.kamera_hof_person", "cam1", "off", {"friendly_name": "Kamera Hof Person", "device_class": "occupancy"}, None),
    ("binary_sensor.kamera_hof_besucher", "cam1", "off", {"friendly_name": "Kamera Hof Besucher"}, None),
    ("button.kamera_hof_ptz_left", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ left"}, None),
    ("button.kamera_hof_ptz_right", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ right"}, None),
    ("button.kamera_hof_ptz_up", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ up"}, None),
    ("button.kamera_hof_ptz_down", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ down"}, None),
    ("button.kamera_hof_ptz_stop", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ stop"}, None),
    ("button.kamera_hof_ptz_zoom_in", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ zoom in"}, None),
    ("button.kamera_hof_ptz_zoom_out", "cam1", "unknown", {"friendly_name": "Kamera Hof PTZ zoom out"}, None),
    ("button.kamera_hof_neustart", "cam1", "unknown", {"friendly_name": "Kamera Hof Neustart"}, "config"),
    ("select.kamera_hof_tag_nacht", "cam1", "Auto", {"friendly_name": "Kamera Hof Tag/Nacht", "options": ["Auto", "Farbe", "Schwarz-Weiß"]}, "config"),
    ("number.kamera_hof_empfindlichkeit", "cam1", "40", {"friendly_name": "Kamera Hof Empfindlichkeit", "min": 1, "max": 50, "step": 1}, "config"),
    ("sensor.kamera_hof_speicher", "cam1", "37", {"friendly_name": "Kamera Hof Speicher", "unit_of_measurement": "%"}, "diagnostic"),
    ("switch.kamera_flur_aufnahme", "cam2", "off", {"friendly_name": "Kamera Flur Aufnahme"}, "config"),
    ("binary_sensor.kamera_flur_bewegung", "cam2", "off", {"friendly_name": "Kamera Flur Bewegung", "device_class": "motion"}, None)):
    STATES[_eid] = {"entity_id": _eid, "state": _state, "attributes": _attrs, "last_changed": datetime.now(timezone.utc).isoformat()}
    HOME_REG["entity_registry"].append({"entity_id": _eid, "device_id": _dev, "labels": [], "entity_category": _cat})


def _jpeg(n: int) -> bytes:
    """Testbild für die Kameras: Farbverlauf mit wanderndem Balken, damit man sieht, dass es lebt."""
    import io
    try:
        from PIL import Image, ImageDraw
    except ImportError:
        return b""
    img = Image.new("RGB", (640, 360), (20, 30, 50))
    d = ImageDraw.Draw(img)
    for y in range(0, 360, 8):
        d.rectangle([0, y, 640, y + 8], fill=(20 + y // 6, 40 + y // 8, 70 + y // 5))
    x = (n * 16) % 640
    d.rectangle([x, 140, x + 60, 220], fill=(245, 183, 59))
    d.text((20, 20), f"Testbild {n}", fill=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=70)
    return buf.getvalue()


async def camera_proxy(request):
    return web.Response(body=_jpeg(0), content_type="image/jpeg")


async def camera_stream(request):
    # Wie bei Reolink: ohne "interval" versucht HA es über RTSP und gibt nach einer Weile auf
    if "interval" not in request.query:
        await asyncio.sleep(3)
        raise web.HTTPBadGateway()
    resp = web.StreamResponse(headers={"Content-Type": "multipart/x-mixed-replace;boundary=frame"})
    await resp.prepare(request)
    for n in range(100000):
        frame = _jpeg(n)
        try:
            await resp.write(b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: " + str(len(frame)).encode() + b"\r\n\r\n" + frame + b"\r\n")
        except (ConnectionResetError, RuntimeError):
            break
        await asyncio.sleep(0.25)
    return resp


STATES["sensor.wz_feuchte"] = _st("sensor.wz_feuchte", "48", "%", friendly_name="Wohnzimmer Feuchte", device_class="humidity")
# Alarmanlage: Helfer und Entitäten mit dem Label "alarmanlage"
FAKE_LABELS += [{"label_id": "alarmanlage", "name": "Alarmanlage", "color": "red", "icon": None, "description": None},
                {"label_id": "alarmanlage_aussen", "name": "Alarmanlage Außen", "color": "orange", "icon": None, "description": None}]
for _s in (
    _st("input_select.alarmanlage_zustand", "Anwesend", options=["Anwesend", "Wird scharf", "Nacht", "Abwesend", "Alarm"]),
    _st("input_text.alarmanlage_ausloser", "unknown"), _st("script.alarmanlage_testnachricht", "off"),
    _st("input_boolean.alarmanlage_automatik", "on"), _st("input_boolean.alarmanlage_nachtmodus", "off"), _st("input_boolean.alarmanlage_nachrichten", "on"),
    _st("input_boolean.alarmanlage_sirenen", "off"), _st("input_boolean.alarmanlage_licht", "off"),
    _st("input_datetime.alarmanlage_nacht_beginn", "23:00:00", has_date=False, has_time=True), _st("input_datetime.alarmanlage_nacht_ende", "06:00:00", has_date=False, has_time=True),
    _st("input_number.alarmanlage_ausgangsverzogerung", 5.0, "Min.", min=0, max=30, step=1), _st("input_number.alarmanlage_eingangsverzogerung", 60.0, "s", min=0, max=300, step=10),
    _st("input_number.alarmanlage_sirenendauer", 60.0, "s", min=10, max=180, step=10),
):
    STATES[_s["entity_id"]] = _s
for _s, _area, _lab in (
    (_st("binary_sensor.al_haustuer", "off", friendly_name="Haustür Window", device_class="window"), "gaste_bad", ["alarmanlage"]),
    (_st("binary_sensor.al_terrasse", "on", friendly_name="Wohnzimmer Terrassentür", device_class="door"), "wohnzimmer", ["alarmanlage"]),
    (_st("binary_sensor.al_dach", "off", friendly_name="Dachfenster", device_class="opening"), "wohnzimmer", ["alarmanlage"]),
    (_st("binary_sensor.al_kueche_fenster", "unavailable", friendly_name="Küche Fenster links", device_class="window"), "kueche", ["alarmanlage"]),
    (_st("binary_sensor.al_wz_bewegung", "off", friendly_name="Wohnzimmer Bewegungsmelder Motion", device_class="motion"), "wohnzimmer", ["alarmanlage"]),
    (_st("binary_sensor.al_garage_bewegung", "on", friendly_name="Garage Bewegungsmelder", device_class="motion"), "garage", ["alarmanlage"]),
    (_st("binary_sensor.al_garten_person", "off", friendly_name="Garten Person", device_class="motion"), "garage", ["alarmanlage", "alarmanlage_aussen"]),
    (_st("lock.al_haustuer", "locked", friendly_name="Haustürschloss"), "gaste_bad", ["alarmanlage"]),
    (_st("siren.al_garten", "unknown", friendly_name="Gartensirene"), "garage", ["alarmanlage"]),
):
    STATES[_s["entity_id"]] = _s
    HOME_REG["entity_registry"].append({"entity_id": _s["entity_id"], "area_id": _area, "labels": _lab})
for _p in ("person.anna", "person.jonas"):
    HOME_REG["entity_registry"].append({"entity_id": _p, "labels": ["alarmanlage"]})
HOME_REG["entity_registry"].append({"entity_id": "sensor.wz_feuchte", "area_id": "wohnzimmer", "labels": []})
# Wie in Home Assistant: Zähler mit Langzeitstatistik als Summe, Messwerte als Mittel. Die Batterie im Gäste-Bad
# bleibt ohne state_class, damit auch der Weg über den normalen Verlauf ausprobiert werden kann.
for _s in STATES.values():
    _u = _s["attributes"].get("unit_of_measurement")
    if _s["entity_id"] != "sensor.gb_batt" and _u in ("kWh", "EUR"):
        _s["attributes"].setdefault("state_class", "total_increasing")
    elif _s["entity_id"] != "sensor.gb_batt" and _u in ("W", "kW", "%", "°C", "km"):
        _s["attributes"].setdefault("state_class", "measurement")


# WebRTC wie go2rtc in Home Assistant, nur für die Hof-Kamera (die Flur-Kamera testet den Ersatz mit Einzelbildern).
# Braucht aiortc; ohne das Paket meldet jede Kamera, dass sie kein WebRTC kann.
_RTC: dict[str, object] = {}


async def _fake_webrtc(ws, mid, kind, data):
    eid = data.get("entity_id", "")
    try:
        import aiortc  # noqa: F401
        from aiortc import RTCPeerConnection, RTCSessionDescription, VideoStreamTrack
        from av import VideoFrame
    except ImportError:
        aiortc = None
    if aiortc is None or not eid.startswith("camera.kamera_hof"):
        await ws.send_json({"id": mid, "type": "result", "success": False, "error": {"code": "webrtc_offer_failed", "message": "Camera does not support WebRTC"}})
        return
    if kind == "camera/webrtc/get_client_config":
        await ws.send_json({"id": mid, "type": "result", "success": True, "result": {"configuration": {"iceServers": []}, "dataChannel": False}})
    elif kind == "camera/webrtc/candidate":
        await ws.send_json({"id": mid, "type": "result", "success": True, "result": None})
    elif kind == "camera/webrtc/offer":
        class Bild(VideoStreamTrack):
            async def recv(self):
                pts, tb = await self.next_timestamp()
                f = VideoFrame(width=640, height=360)
                for p in f.planes:
                    p.update(bytes([(pts // 3000) % 255]) * p.buffer_size)
                f.pts, f.time_base = pts, tb
                return f
        pc = RTCPeerConnection()
        sid = f"s{mid}"
        _RTC[sid] = pc
        pc.addTrack(Bild())
        await ws.send_json({"id": mid, "type": "result", "success": True, "result": None})
        await ws.send_json({"id": mid, "type": "event", "event": {"type": "session", "session_id": sid}})
        await pc.setRemoteDescription(RTCSessionDescription(sdp=data["offer"], type="offer"))
        await pc.setLocalDescription(await pc.createAnswer())
        await ws.send_json({"id": mid, "type": "event", "event": {"type": "answer", "answer": pc.localDescription.sdp}})


LISTENERS: list = []   # (websocket, Abo-ID) aller verbundenen Clients, für Testauslöser


SENT: dict[int, dict] = {}   # je Abo (id des Websockets, Abo-ID): zuletzt geschickte Zustände, für die Unterschiede


def _short(s: dict) -> dict:
    """Zustand in der Kurzform von subscribe_entities."""
    lc, lu = (datetime.fromisoformat(str(s.get(k) or "2026-01-01T00:00:00+00:00").replace("Z", "+00:00")).timestamp() for k in ("last_changed", "last_updated"))
    return {"s": s["state"], "a": copy.deepcopy(s.get("attributes") or {}), "c": "ctx", "lc": lc, **({"lu": lu} if lu != lc else {})}


def _diff(old: dict, new: dict) -> dict:
    plus: dict = {k: new[k] for k in ("s", "lc", "lu") if k in new and new[k] != old.get(k)}
    attrs = {k: v for k, v in new["a"].items() if k not in old["a"] or old["a"][k] != v}
    if attrs:
        plus["a"] = attrs
    gone = [k for k in old["a"] if k not in new["a"]]
    return {"+": plus, **({"-": {"a": gone}} if gone else {})}


async def _push(eid: str) -> None:
    for ws, sid in list(LISTENERS):
        try:
            sent, new = SENT[(id(ws), sid)], _short(STATES[eid])
            event = {"c": {eid: _diff(sent[eid], new)}} if eid in sent else {"a": {eid: new}}
            sent[eid] = new
            await ws.send_json({"id": sid, "type": "event", "event": event})
        except Exception:  # noqa: BLE001
            LISTENERS.remove((ws, sid))


async def fake_ring(request: web.Request) -> web.Response:
    """Zum Ausprobieren: es klingelt an der Hof-Kamera (Besucher-Sensor 5 s an)."""
    eid = "binary_sensor.kamera_hof_besucher"
    STATES[eid]["state"] = "on"
    await _push(eid)

    async def _off():
        await asyncio.sleep(5)
        STATES[eid]["state"] = "off"
        await _push(eid)
    asyncio.ensure_future(_off())
    return web.json_response({"ok": True})


async def websocket(request: web.Request) -> web.WebSocketResponse:
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    await ws.send_json({"type": "auth_required", "ha_version": "fake"})
    await ws.receive_json()
    await ws.send_json({"type": "auth_ok", "ha_version": "fake"})
    async for msg in ws:
        if msg.type != WSMsgType.TEXT:
            continue
        data = msg.json()
        mid, kind = data["id"], data["type"]
        if kind.startswith("camera/webrtc/"):
            await _fake_webrtc(ws, mid, kind, data)
        elif kind == "get_states":
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": list(STATES.values())})
        elif kind == "subscribe_entities":
            SENT[(id(ws), mid)] = {e: _short(s) for e, s in STATES.items()}
            LISTENERS.append((ws, mid))
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": None})
            await ws.send_json({"id": mid, "type": "event", "event": {"a": SENT[(id(ws), mid)]}})
        elif kind in ("config/area_registry/list", "config/device_registry/list", "config/entity_registry/list"):
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": HOME_REG[kind.split("/")[1]]})
        elif kind == "logbook/get_events":
            now = datetime.now(timezone.utc).timestamp()
            rows = [{"entity_id": e, "state": s, "when": now - m * 60, **({"context_user_id": "u1"} if m % 2 else {"context_entity_id_name": "Abendlicht"})}
                    for e in data.get("entity_ids", []) for s, m in (("off", 300), ("on", 125), ("off", 40), ("on", 7))]
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": rows})
        elif kind == "config/label_registry/list":
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": FAKE_LABELS})
        elif kind == "config/entity_registry/update":
            ent = next((e for e in HOME_REG["entity_registry"] if e["entity_id"] == data["entity_id"]), None)
            if ent is None:
                await ws.send_json({"id": mid, "type": "result", "success": False, "error": {"code": "not_found", "message": "Entity not found"}})
            else:
                ent["labels"] = list(data.get("labels", ent.get("labels", [])))
                await ws.send_json({"id": mid, "type": "result", "success": True, "result": {"entity_entry": ent}})
        elif kind == "call_service" and data.get("service") == "get_forecasts":
            eid = data.get("service_data", {}).get("entity_id")
            daily = data["service_data"].get("type") == "daily"
            now = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
            conds = ["sunny", "partlycloudy", "cloudy", "rainy", "partlycloudy", "snowy", "sunny", "fog"]
            fc = [{"datetime": (now + (timedelta(days=i) if daily else timedelta(hours=i))).isoformat(), "condition": conds[i % 8],
                   "temperature": round(5 + 3 * math.sin(i / 2), 1), "templow": round(1 + 2 * math.sin(i / 3), 1) if daily else None,
                   "precipitation_probability": (i * 13) % 90} for i in range(1, 13)]
            if not daily:      # acht Tage stündlich, Tagesgang und jeden dritten Tag Regen; die Quellen weichen voneinander ab
                off = 0.0 if eid == "weather.zuhause" else 1.2
                fc = []
                for i in range(192):
                    t = now + timedelta(hours=i)
                    wet = (i + int(off * 2)) // 9 % 5 == 2
                    fc.append({"datetime": t.isoformat(), "condition": "rainy" if wet else conds[i // 5 % 3], "temperature": round(5 + off + 3 * math.sin((t.astimezone().hour - 9) / 24 * 2 * math.pi) + math.sin(i / 30), 1),
                               "precipitation": 0.8 if wet else 0.0, "precipitation_probability": 80 if wet else 10, "wind_speed": 12 + 6 * math.sin(i / 11), "wind_gust_speed": 24 + 10 * math.sin(i / 11), "pressure": round(1012 + 9 * math.cos(i / 14), 1)})
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": {"response": {eid: {"forecast": fc}}}})
        elif kind == "call_service":
            sd = data.get("service_data", {})
            eids = sd.get("entity_id")
            for eid in (eids if isinstance(eids, list) else [eids]):
                if eid in STATES:
                    svc = data["service"]
                    if svc == "trigger":   # Automation ausführen: Zustand bleibt, nur der Zeitpunkt ändert sich
                        STATES[eid]["attributes"]["last_triggered"] = datetime.now(timezone.utc).isoformat()
                    la0 = STATES[eid]["attributes"]
                    attr_map = {"temperature": "temperature", "preset_mode": "preset_mode", "volume_level": "volume_level",
                                "is_volume_muted": "is_volume_muted", "source": "source", "percentage": "percentage"}
                    for k, ak in attr_map.items():
                        if k in sd:
                            la0[ak] = sd[k]
                    keep = svc in ("trigger", "set_temperature", "set_preset_mode", "volume_set", "volume_mute", "select_source", "set_percentage", "press",
                                   "media_play_pause", "media_next_track", "media_previous_track")
                    if svc == "set_hvac_mode":
                        sd = {**sd, "value": sd["hvac_mode"]}
                    if svc == "media_play_pause":
                        STATES[eid]["state"] = "paused" if STATES[eid]["state"] == "playing" else "playing"
                    new = STATES[eid]["state"] if keep else {"lock": "locked", "unlock": "unlocked"}.get(svc) or {"turn_on": "on", "turn_off": "off", "open_cover": "open", "close_cover": "closed"}.get(svc) or str(sd.get("value", sd.get("option", sd.get("time"))))
                    STATES[eid]["last_changed"] = datetime.now().astimezone().isoformat()
                    STATES[eid]["state"] = new
                    if svc == "turn_on":
                        la = STATES[eid]["attributes"]
                        if "brightness_pct" in sd:
                            la["brightness"] = round(sd["brightness_pct"] * 2.55)
                        if "hs_color" in sd:
                            la["hs_color"], la["color_mode"] = sd["hs_color"], ("rgb" if "rgb" in la.get("supported_color_modes", []) else "hs")
                        if "color_temp_kelvin" in sd:
                            la["color_temp_kelvin"], la["color_mode"] = sd["color_temp_kelvin"], "color_temp"
                        if "effect" in sd:
                            la["effect"] = sd["effect"]
                        if la.get("supported_color_modes", ["onoff"]) != ["onoff"]:
                            la.setdefault("brightness", 255)
                    if svc in ("open_cover", "close_cover") and STATES[eid]["attributes"].get("device_class") == "garage":
                        # Tor fährt erst (opening/closing) und ist nach 8 Sekunden am Ziel
                        STATES[eid]["state"] = "opening" if svc == "open_cover" else "closing"
                        async def _arrive(e=eid, st=new, pos=100 if svc == "open_cover" else 0):
                            await asyncio.sleep(8)
                            STATES[e]["state"], STATES[e]["attributes"]["current_position"] = st, pos
                            await _push(e)
                        asyncio.ensure_future(_arrive())
                    elif svc == "set_cover_position":
                        STATES[eid]["attributes"]["current_position"] = sd["position"]
                        STATES[eid]["state"] = "open" if sd["position"] > 0 else "closed"
                    elif svc == "stop_cover":
                        STATES[eid]["state"] = "open" if STATES[eid]["attributes"].get("current_position") else "closed"
                    elif svc in ("open_cover", "close_cover"):
                        STATES[eid]["attributes"]["current_position"] = 100 if svc == "open_cover" else 0
                    await _push(eid)
            print("call_service", data["domain"], data["service"], sd, flush=True)
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": {}})
        elif kind == "recorder/statistics_during_period":
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": _statistics(data)})
        else:
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": None})
    return ws


async def config(_: web.Request) -> web.Response:
    return web.json_response({"time_zone": "Europe/Berlin"})


async def history(request: web.Request) -> web.Response:
    now = datetime.now(timezone.utc)
    start = datetime.fromisoformat(request.match_info["ts"]).astimezone()
    out = []
    for eid in request.query.get("filter_entity_id", "").split(","):
        rows = []
        t = start
        if eid.startswith("binary_sensor."):   # Fenster: mal offen, mal zu
            k = 0
            while t <= now.astimezone():
                rows.append({"entity_id": eid, "state": "on" if k % 2 else "off", "last_changed": t.isoformat()})
                t += timedelta(minutes=50 + 170 * (k % 3))
                k += 1
            out.append(rows)
            continue
        while t <= now.astimezone():
            h = t.hour + t.minute / 60
            sun = max(0.0, math.sin((h - 7.5) / 9 * math.pi)) if 7.5 <= h <= 16.5 else 0.0
            if eid == "sensor.pv_power_foxess_modbus_adapter":
                val = round(3.2 * sun, 3)
            elif eid == "sensor.power_zuhause":
                val = round(300 + 900 * (1 - sun) + 250 * (h > 6), 0)
            elif eid == "sensor.foxess_modbus_adapter_battery_charge":
                val = round(0.9 * sun, 3)
            elif eid == "sensor.gb_batt":
                val = round(30 - (now.astimezone() - t).total_seconds() / 86400 * -0.8, 1)
            else:
                val = 0
            rows.append({"entity_id": eid, "state": str(val), "last_changed": t.isoformat()})
            t += timedelta(minutes=30)
        out.append(rows)
    return web.json_response(out)


async def calendars(request: web.Request) -> web.Response:
    from datetime import date, timedelta
    t = date.today()
    d = lambda n: (t + timedelta(days=n)).isoformat()  # noqa: E731
    cal = request.match_info["cal"]
    if cal == "calendar.muell":
        ev = [{"summary": "Restabfalltonne", "start": d(1), "end": d(2)}, {"summary": "Biotonne", "start": d(4), "end": d(5)}, {"summary": "Gelber Sack", "start": d(9), "end": d(10)}]
    else:
        ev = [{"summary": "Restabfalltonne", "start": f"{d(1)}T05:00:00+01:00", "end": f"{d(1)}T20:00:00+01:00"},
              {"summary": "Zahnarzt", "start": f"{d(0)}T23:00:00+01:00", "end": f"{d(0)}T23:59:00+01:00", "location": "Praxis"},
              {"summary": "Ferien", "start": d(3), "end": d(17)}]
    return web.json_response(ev)


def main() -> None:
    app = web.Application()
    app.router.add_get("/api/websocket", websocket)
    app.router.add_post("/fake/ring", fake_ring)
    app.router.add_get("/api/config", config)
    app.router.add_get("/api/calendars/{cal}", calendars)
    app.router.add_get("/api/history/period/{ts}", history)
    app.router.add_get("/api/camera_proxy/{eid}", camera_proxy)
    app.router.add_get("/api/camera_proxy_stream/{eid}", camera_stream)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    web.run_app(app, host="127.0.0.1", port=port, print=lambda *_: None)


if __name__ == "__main__":
    main()
