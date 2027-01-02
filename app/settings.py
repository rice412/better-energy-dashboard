"""Einstellungen: settings.yaml laden, prüfen, speichern und ohne Neustart neu einlesen."""
from __future__ import annotations

import copy
import os
import re
import shutil
import tempfile
import threading
from pathlib import Path
from typing import Any

import yaml

THEMES = ("nachtblau", "anthrazit", "oled", "wald", "glut", "hell", "glas", "jarvis")

DEFAULTS: dict[str, Any] = {
    "display": {
        "profile": "p12",
        "width": 2944,
        "height": 1840,
        "dpr": 2.0,
        "top_offset": 56,
        "theme": "nachtblau",
        "accent": "",
        "animations": True,
        # Eigene Kartenanordnung: {tablet|phone: {seite: [{id, x, y, w, h}]}}. Leere Liste oder fehlend = Standard.
        "layout": {},
        # Eigene Anordnung der Elemente im Energiefluss: [{id, x, y, w, h, side?, via?}] im Raster flow_grid (Raster 48).
        "flow": [],
        "flow_grid": 48,
        # Eigene Anordnung des Energieflusses auf der Startseite (Raster 48), unabhängig von der Energie-Seite.
        "flow_start": [],
        # Eigene Anordnung der Elemente innerhalb einer Karte: {"auto.laden": [{id, x, y, w, h}], ...}, Raster 48 x 48.
        "inner": {},
        # Rasterversion: 2 = einheitlich feines Raster (Karten 4x, Elemente und Fluss 48 x 48). Fehlt der Wert in der Datei,
        # stammen die Layouts aus dem groben Raster und werden beim Laden umgerechnet.
        "grid_v": 2,
        # Eigene Karten: {c-xxxxxx: {type, title, entities: [...], opts: {...}}}. Auf jeder Seite ins Layout setzbar.
        "cards": {},
        # Eigene Ansichten mit Badge in der Raumleiste: [{slug, name, icon}], Layout-Seite seite-<slug>.
        "pages": [],
        # Darstellung der Strompreisdiagramme (web/preisopts.js). Fehlende Felder = Standard der Oberfläche.
        "price": {},
    },
    # Startseite: je Person Kürzel und Farbe ({person.xyz: {initials, color}}), Schwelle für "Batterie schwach".
    # hints: welche Hinweise die App von selbst zeigt (web/planen.js, web/freizeit.js) und ab wann
    "home": {"persons": {}, "battery_low": 20, "hints": {"wallbox": True, "window": True, "battery": True, "price": True, "snow": True, "car": True, "fishing": True, "riding": True,
                                                          "window_min": 10, "price_h": 2, "ride_temp": 10, "idle_max": 3,
                                                          # Element „Günstige Zeitfenster“ im Ruhemodus: welche Geräte, und das Preisband darüber
                                                          "idle_wasch": True, "idle_spuel": True, "idle_auto": True, "idle_band": True,
                                                          # dieselben Zeiten als Zeilen in der Hinweisliste des Ruhemodus
                                                          "idle_inlist": True}, "school": {}, "fuel": {}, "calendars": [], "map_tiles": "", "fireplace": {}, "room_temp": {}, "rooms": {},
             # Erinnerungen aus dem Kalender: Termin mit Stichwort im Titel erscheint lead Stunden vorher in den Hinweisen
             "reminders": [{"word": w, "lead": 8, "say": "rausstellen"} for w in ("müll", "abfall", "tonne", "papier", "gelber sack", "wertstoff")]},
    "system": {
        "pv_kwp": 11.1,
        # false = die App zeigt nur an und schaltet nichts
        "control_enabled": True,
        # false = als HA-App nur über die HA-Oberfläche (Ingress) erreichbar, direkte Zugriffe aufs Netz werden abgewiesen
        "allow_direct_access": False,
        # Ziel des Zurück-Buttons oben links (Pfad im selben Home Assistant), leer = Button ausblenden
        "back_url": "/dashboard-strategy",
    },
    # Warmwasser nach Strompreis: bei günstigem Strom wird die Solltemperatur auf "boost_temp" angehoben,
    # sonst gilt "base_temp". Geschaltet wird nur number.boiler_wwseltemp (Freigabeliste und Grenzen gelten).
    "sun_blinds": {"enabled": False, "open_enabled": None, "close_enabled": None, "exclude_open": None, "exclude_close": None, "open_elevation": 3.0, "open_not_before": "06:30", "open_days": [0, 1, 2, 3, 4, 5, 6], "close_days": [0, 1, 2, 3, 4, 5, 6], "open_times": {}, "close_elevation": -3.0, "exclude": []},
    "ww_auto": {
        "enabled": False,
        "limit_ct": 25.0,      # günstig = Strompreis höchstens so viele ct/kWh
        "plan_hours": 0.0,     # 0 = aus; sonst zusätzlich in den günstigsten so vielen Stunden jedes Tages boosten
        "pv_surplus_w": 0,     # 0 = aus; sonst auch boosten, wenn so viel Watt ins Netz eingespeist werden
        "base_temp": 48,       # normale Solltemperatur in °C
        "boost_temp": 55,      # Solltemperatur bei günstigem Strom in °C
        "hold_min": 20,        # frühestens nach so vielen Minuten wieder umschalten
    },
    # Batterie-Fahrplan, Ersparnis und Ladeprotokoll (app/battery_plan.py, app/energy_log.py)
    "battery_plan": {
        "learn_load": False,     # true = die App führt den Helfer "Hausverbrauch" der Preis-Arbitrage nach
        "feed_in_ct": 8.0,       # Einspeisevergütung in ct/kWh: so viel "kostet" selbst genutzter Sonnenstrom
        "inverter_loss": 5.0,    # Verlust des Wechselrichters je Richtung in Prozent
    },
    # Solarprognose (app/pv_forecast.py): true = aus der Wettervorhersage rechnen, mit gelerntem Ertrag und Schnee
    "pv_forecast": {"adjust": True},
    # Wettervorhersage aus mehreren Quellen (app/weather.py). online = weitere Wettermodelle von Open-Meteo dazunehmen;
    # dafür geht der auf etwa 1 km gerundete Standort dorthin, deshalb nur auf Wunsch
    "weather": {"online": False},
    # Fahrzeug und Ladeziel für die Ladevorschau auf der Seite "Auto".
    "car": {
        "name": "Cupra Tavascan",
        "battery_kwh": 77.0,   # nutzbare Akkukapazität in kWh
        "target_soc": 80,      # Ladeziel in Prozent
        "ready_by": "08:00",   # bis dann soll das Ziel erreicht sein
    },
    # Zuordnung der Home-Assistant-Entities. Ein Eintrag kann auch eine Liste sein,
    # die Werte werden dann addiert (z. B. zwei Prognose-Strings Ost und West).
    # Einheiten (W/kW, Wh/kWh, ct/EUR) werden automatisch erkannt.
    "entities": {
        # Leistungen. Die Tibber-Namen enden auf den Namen des Zuhauses in der Tibber-App, hier "zuhause".
        "pv_power": "sensor.pv_power_foxess_modbus_adapter",
        "grid_import_power": "sensor.power_zuhause",
        "grid_export_power": "sensor.power_production_zuhause",
        "battery_charge_power": "sensor.foxess_modbus_adapter_battery_charge",
        "battery_discharge_power": "sensor.foxess_modbus_adapter_battery_discharge",
        "house_power": "",  # leer = aus den anderen Werten berechnet
        "heatpump_power": "sensor.boiler_hpcurrpower",
        "wallbox_power": "sensor.keba_modbus_ladeleistung",
        # Batterie
        "battery_soc": "sensor.foxess_modbus_adapter_battery_soc",
        "battery_soh": "sensor.foxess_modbus_adapter_battery_soh",
        "battery_kwh": "sensor.foxess_modbus_adapter_bms_kwh_remaining",
        "battery_min_soc": "number.foxess_modbus_adapter_min_soc",
        "battery_max_soc": "number.foxess_modbus_adapter_max_soc",
        "battery_mode": "select.foxess_modbus_adapter_work_mode",
        # Energie heute
        "grid_import_today": "sensor.accumulated_consumption_zuhause",
        "grid_export_today": "sensor.accumulated_production_zuhause",
        "house_energy_today": "sensor.foxess_modbus_adapter_load_energy_today",
        "pv_energy_today": "sensor.foxess_modbus_adapter_solar_energy_today",
        "cost_today": "sensor.accumulated_cost_zuhause",
        "pv_forecast_today": ["sensor.energy_production_today", "sensor.energy_production_today_2"],
        "pv_forecast_tomorrow": ["sensor.energy_production_tomorrow", "sensor.energy_production_tomorrow_2"],
        # Kurve der PV-Prognose: Attribut "watts" (Zeitstempel -> Watt), Ost und West werden addiert
        "pv_forecast_series": ["sensor.solar_forecast_ost_raw", "sensor.solar_forecast_west_raw"],
        # Wetter für die Solarprognose: Sensoren mit stündlicher Vorhersage im Attribut "data" (Deutscher Wetterdienst).
        # Alle drei nötig, sonst gilt die Prognose oben. Einstrahlung in W/m², Temperatur in °C, Niederschlag in mm/h.
        "pv_irradiance": "",
        "pv_temperature": "",
        "pv_precipitation": "",
        # Preis
        "price_now": "sensor.tibber_price_aktueller_strompreis",
        "price_series": "sensor.tibber_prices",  # Attribute today / tomorrow
        # Wallbox und Auto
        "wallbox_plugged": "binary_sensor.keba_modbus_stecker",
        "wallbox_charging": "binary_sensor.keba_modbus_ladestatus",
        "wallbox_session_energy": "sensor.keba_modbus_sitzungsenergie",
        "wallbox_total_energy": "sensor.keba_modbus_gesamtenergie",
        "wallbox_max_current": "sensor.keba_modbus_maximalstrom",
        "wallbox_automation": "automation.lastmanagement_wallbox_dynamischer_ladestrom_modbus",
        # Ladeeinstellungen der Lastmanagement-Automation (Helfer in Home Assistant); die App darf diese schalten
        "wallbox_ctl_aktiv": "input_boolean.lastmanagement_aktiv",
        "wallbox_ctl_sofort": "input_boolean.lastmanagement_wallbox_sofortladen",
        "wallbox_ctl_max_strom": "input_number.lastmanagement_wallbox_max_strom",
        "wallbox_ctl_max_preis": "input_number.lastmanagement_wallbox_max_ladepreis",
        "wallbox_ctl_min_pv": "input_number.lastmanagement_wallbox_min_pv_uberschuss",
        "wallbox_ctl_ein": "input_number.lastmanagement_wallbox_ein_verzogerung",
        "wallbox_ctl_aus": "input_number.lastmanagement_wallbox_aus_verzogerung",
        # Lademodus: an = Automatik (günstigste Stunden bis zur Abfahrt), aus = Preisgrenze von Hand
        "wallbox_ctl_automatik": "input_boolean.lastmanagement_wallbox_automatik",
        "wallbox_ctl_pause": "input_boolean.lastmanagement_wallbox_pause",  # an = gar nicht laden
        "wallbox_plan_jetzt": "binary_sensor.lastmanagement_auto_guenstig_laden",  # Automatik will gerade laden
        # Fahrplan der Automatik. Gibt es diese Helfer nicht, gelten die Werte unter "car".
        "car_ctl_target_soc": "input_number.lastmanagement_auto_ladeziel",
        "car_ctl_ready_by": "input_datetime.lastmanagement_auto_abfahrt",
        "car_ctl_battery_kwh": "input_number.lastmanagement_auto_akkugroesse",
        "car_ctl_soc": "input_number.lastmanagement_auto_akkustand_eingabe",
        "wallbox_freigabe": "input_boolean.lastmanagement_wallbox_freigabe",
        # Energie · Steuerung. ectl_* darf die App schalten, einfo_* wird nur angezeigt.
        "ectl_arbitrage": "automation.lastmanagement_batterie_preis_arbitrage",
        # Auswahl "Automatisch / Jetzt laden / Nicht entladen", ausgewertet von der Preis-Arbitrage in Home Assistant
        "ectl_modus": "input_select.lastmanagement_batterie_modus",
        "ectl_halten": "input_boolean.lastmanagement_batterie_halten",
        "ectl_min_spread": "input_number.lastmanagement_min_preisspread",
        "ectl_ziel_soc": "input_number.lastmanagement_netzladung_ziel_soc",
        "ectl_ladeleistung": "input_number.lastmanagement_netzladung_leistung",
        "ectl_akku_kwh": "input_number.lastmanagement_batterie_kwh",
        "ectl_min_soc_normal": "input_number.lastmanagement_min_soc_normal",
        "ectl_verbrauch": "input_number.lastmanagement_hausverbrauch_kw",
        "ectl_work_mode": "select.foxess_modbus_adapter_work_mode",
        "ectl_force_charge": "number.foxess_modbus_adapter_force_charge_power",
        "ectl_force_discharge": "number.foxess_modbus_adapter_force_discharge_power",
        "ectl_max_charge_current": "number.foxess_modbus_adapter_max_charge_current",
        "ectl_max_discharge_current": "number.foxess_modbus_adapter_max_discharge_current",
        "ectl_max_soc": "number.foxess_modbus_adapter_max_soc",
        "ectl_netz_limit": "input_number.lastmanagement_hausanschluss_limit",
        "einfo_status": "input_text.lastmanagement_status",
        "ectl_min_soc_grid": "number.foxess_modbus_adapter_min_soc_on_grid",
        "einfo_max_leistung": "sensor.wallbox_max_ladeleistung",
        "car_soc": "sensor.lastmanagement_auto_akkustand",
        "car_range": "input_number.tavascan_reichweite",
        "car_charging": "input_boolean.tavascan_ladt",
        # Meldet das Auto sich selbst (z. B. über Tibber oder den Hersteller): Stecker, Verbindung und das im Auto eingestellte Ladeziel
        "car_plugged": "",
        "car_online": "",
        "car_limit": "",
        "car_odometer": "",  # Kilometerstand, für die Stromkosten je 100 km
        # Alarmanlage: Helfer in Home Assistant. Überwacht wird, was dort das Label "Alarmanlage" trägt.
        "alarm_zustand": "input_select.alarmanlage_zustand",
        "alarm_ausloeser": "input_text.alarmanlage_ausloser",
        "alarm_automatik": "input_boolean.alarmanlage_automatik",
        "alarm_nachtmodus": "input_boolean.alarmanlage_nachtmodus",
        "alarm_nacht_beginn": "input_datetime.alarmanlage_nacht_beginn",
        "alarm_nacht_ende": "input_datetime.alarmanlage_nacht_ende",
        "alarm_nachrichten": "input_boolean.alarmanlage_nachrichten",
        "alarm_sirenen": "input_boolean.alarmanlage_sirenen",
        "alarm_licht": "input_boolean.alarmanlage_licht",
        "alarm_ausgang": "input_number.alarmanlage_ausgangsverzogerung",
        "alarm_eingang": "input_number.alarmanlage_eingangsverzogerung",
        "alarm_sirenendauer": "input_number.alarmanlage_sirenendauer",
        "alarm_test": "script.alarmanlage_testnachricht",
        # Automationen mit der Alarm-Logik: lassen sich in der App nicht abschalten, solange die PIN-Steuerung an ist
        "alarm_automationen": ["automation.alarmanlage_zustand", "automation.alarmanlage_melder", "automation.alarmanlage_alarm"],
        # Wärmepumpe
        "heatpump_activity": "sensor.boiler_hpactivity",
        "heatpump_flow_temp": "sensor.boiler_curflowtemp",
        "heatpump_compressor": "sensor.boiler_hpcompspd",
        "outdoor_temp": "sensor.boiler_outdoortemp",
        # Außensensor, an dem die Wettervorhersage lernt. Leer = outdoor_temp
        "weather_temp": "",
        # Sensor für den Verlauf des Luftdrucks. Leer = selbst suchen
        "weather_pressure": "",
        "heatpump_return_temp": "sensor.boiler_rettemp",
        "heatpump_ww_temp": "sensor.boiler_hptw1",
        "heatpump_ww_temp_internal": "sensor.boiler_wwcurtemp",
        "heatpump_ww_setpoint": "number.boiler_wwseltemp",
        "heatpump_ww_target": "sensor.boiler_wwsettemp",       # Ziel des laufenden Ladevorgangs, 0 = kein Ladevorgang
        "heatpump_ww_program": "select.thermostat_wwmode",     # Betriebsart Warmwasser am Regler
        "heatpump_ww_charging": "binary_sensor.boiler_wwcharging",
        "heatpump_heating_active": "binary_sensor.boiler_heatingactive",
        "heatpump_aux_status": "sensor.boiler_auxheaterstatus",
        "heatpump_last_error": "sensor.boiler_lastcode",
        "heatpump_silent_mode": "select.boiler_silentmode",
        "heatpump_energy_total": "sensor.boiler_nrgconscomptotal",
        "heatpump_energy_heating": "sensor.boiler_nrgconscompheating",
        "heatpump_energy_ww": "sensor.boiler_nrgconscompww",
        "heatpump_energy_aux": "sensor.boiler_auxelecheatnrgconstotal",
        "heatpump_heat_total": "sensor.boiler_nrgsupptotal",
        "heatpump_heat_heating": "sensor.boiler_nrgsuppheating",
        "heatpump_heat_ww": "sensor.boiler_nrgsuppww",
        "heatpump_starts": "sensor.boiler_totalcompstarts",
        "heatpump_runtime": "sensor.boiler_uptimetotal",
        # Steuerung: nur diese Entities darf die App schalten (Freigabeliste)
        "heatpump_controls": [
            "switch.boiler_wwactivated", "switch.boiler_wwonetime", "number.boiler_wwseltemp",
            "number.boiler_wwseltemplow", "select.boiler_wwcomfort1",
            "select.boiler_wwcircmode", "switch.boiler_wwcirc",
            "switch.boiler_heatingactivated", "number.boiler_selflowtemp", "number.boiler_hpmaxpower",
            "select.boiler_silentmode", "number.boiler_silentfrom", "number.boiler_silentto", "select.boiler_hppumpmode",
            "switch.boiler_auxheateroff", "select.boiler_auxheatrmode", "select.boiler_maxheatheat",
            "select.boiler_maxheatcomp", "select.boiler_wwmaxheat",
            # Warmwasser-Modi: Komfort, ECO, ECO+, Sonstiges, Hysterese
            "number.boiler_wwcomfoff", "number.boiler_wwecooff", "number.boiler_wwtempecoplus", "number.boiler_wwecoplusoff",
            "number.boiler_wwmaxtemp", "number.boiler_wwseltempsingle", "number.boiler_wwdisinfectiontemp",
            "number.boiler_wwhyston", "number.boiler_wwhystoff",
        ],
    },
}

_OBSOLETE = ("heatpump_circuit",)
# Frühere Standardwerte, die beim ersten Start in settings.yaml geschrieben wurden. Steht dort noch der alte
# Standard, gilt wieder der neue (Wallbox über Modbus statt UDP und Tibber-Cloud). Eigene Werte bleiben.
_MOVED = {
    "wallbox_power": "sensor.keba_p30_charging_power",
    "wallbox_plugged": "binary_sensor.26952922_stecker",
    "wallbox_charging": "binary_sensor.26952922_ladestatus",
    "wallbox_session_energy": "sensor.keba_p30_session_energy",
    "wallbox_total_energy": "sensor.keba_p30_total_energy",
    "wallbox_max_current": "sensor.keba_p30_max_current",
    "wallbox_automation": "automation.lastmanagement_wallbox_dynamischer_ladestrom",
    "car_soc": "input_number.tavascan_akkustand",
}
_ENTITY_RE = re.compile(r"^[a-z_]+\.[a-z0-9_]+$")
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")

HEADER = (
    "# Better Energy Dashboard - Einstellungen\n"
    "# Diese Datei kann in der Oberfläche oder von Hand geändert werden.\n"
    "# Änderungen gelten sofort, ein Neustart ist nicht nötig.\n"
)


# Strompreisdiagramme: Feld -> erlaubte Werte (Menge), ("num", min, max), "color" oder bool
PRICE_OPTS: dict[str, Any] = {
    "colors": {"stufen", "verlauf", "schwellen", "einfarbig"},
    "c_lo": "color", "c_mid": "color", "c_hi": "color", "c_one": "color", "c_now": "color",
    "thr_lo": ("num", -50, 200), "thr_hi": ("num", -50, 200),
    "now_label": bool, "now_line": bool, "axis": bool, "avg": bool, "best": bool, "peak": bool,
    "past": bool, "tomorrow": bool, "legend": bool, "pv": bool, "house": bool,
    "labels": {"keine", "auto"},
    "best_h": ("int", 1, 8),
    "ruhe_hours": ("int", 4, 24),
    "ruhe_labels": {"balken", "achse", "beides", "keine"},
}


def _price(val: Any) -> dict:
    if not isinstance(val, dict):
        raise ValueError("price: Objekt erwartet")
    unknown = set(val) - set(PRICE_OPTS)
    if unknown:
        raise ValueError(f"price: unbekannte Felder {', '.join(sorted(map(str, unknown)))}")
    out: dict[str, Any] = {}
    for k, v in val.items():
        rule = PRICE_OPTS[k]
        if rule is bool:
            if not isinstance(v, bool):
                raise ValueError(f"price.{k}: true oder false")
            out[k] = v
        elif rule == "color":
            if not isinstance(v, str) or (v != "" and not _COLOR_RE.match(v)):
                raise ValueError(f"price.{k}: Farbe wie #5AA9FF oder leer")
            out[k] = v
        elif isinstance(rule, set):
            if v not in rule:
                raise ValueError(f"price.{k}: eines von {', '.join(sorted(rule))}")
            out[k] = v
        else:
            n = _num(v, rule[1], rule[2], f"price.{k}")
            out[k] = int(n) if rule[0] == "int" else n
    if "thr_lo" in out and "thr_hi" in out and out["thr_lo"] >= out["thr_hi"]:
        raise ValueError("price: Grenze günstig muss unter Grenze teuer liegen")
    return out


HINT_RANGES = {"window_min": (1, 240), "price_h": (1, 12), "ride_temp": (-10, 30), "idle_max": (1, 8)}


def _merge(base: dict, patch: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
    return out


# Karten je Seite und Zeilen (Tablet) der Seite. Muss zu web/layout.js passen.
LAYOUT_PAGES: dict[str, tuple[int, tuple[str, ...]]] = {
    "start": (8, ("personen", "vertretung", "uhr", "raeume", "fluss", "status", "preis", "kalender", "karte", "hinweise", "fenster", "wetter")),
    "wetter": (8, ("jetzt", "tage", "stunden", "druck", "quellen")),
    "uebersicht": (8, ("kpi-netz", "kpi-haus", "kpi-pv", "kpi-kosten", "fluss", "preis")),
    "e-plan": (8, ("fenster", "hinweise")),
    "e-batterie": (8, ("fahrplan", "ersparnis", "verbrauch")),
    "e-laden": (8, ("summe", "liste")),
    "e-einfach": (8, ("batterie", "schritte")),
    "e-steuer": (8, ("arbitrage", "batterie", "lastmanagement")),
    "ruhe": (8, ("uhr", "datum", "preis", "haus", "solar", "batterie", "netz", "kosten", "monat", "aussen", "auto", "termin", "preisband", "hinweise", "fenster")),
    "e-stat": (8, ("jahr", "monate", "tabelle", "prognose")),
    "auto": (8, ("fahrzeug", "laden", "vorschau")),
    "wp-live": (12, ("status", "verlauf")),
    "wp-stat": (12, ("k0", "k1", "k2", "k3", "k4", "k5", "tage", "strom")),
    "wp-ww": (12, ("tank", "einst", "vorschau")),
    "wp-modi": (12, ("modus", "m0", "m1", "m2", "m3", "m4")),
    "wp-einfach": (12, ("wasser", "heizung", "leise")),
    "wp-ctl": (12, ("g0", "g1", "g2", "g3")),
    "einst-themes": (8, ("design",)),
    "raum": (8, ("klima", "lichter", "rollos", "kamin", "geraete", "tor", "automationen")),
    "liste-lichter": (8, ("an", "aus")),
    "liste-rollos": (8, ("gruppen", "offen", "zu", "steuerung")),
    "liste-sicherheit": (8, ("unsicher", "sicher")),
    "liste-batterien": (8, ("schwach", "ok")),
    "kalender": (8, ("monat", "tag")),
    "kameras": (8, ()),      # Karten k-<Kamera>, siehe CAM_CARD_RE
    "alarm": (8, ("status", "melder")),
    "alarm-st": (8, ("scharf", "pin", "nacht", "reaktion")),
}
# Seiten, die es nicht mehr gibt (0.62.0). Eine gespeicherte Anordnung davon fällt still weg.
RETIRED_PAGES = {"alarm-an", "alarm-ab"}
# Je Kamera eine Karte, die ID kommt von Home Assistant. Muss zu camCard in web/layout.js passen.
CAM_CARD_RE = re.compile(r"^k-[A-Za-z0-9_.-]{1,80}$")
ROOM_PAGE_RE = re.compile(r"^raum-[a-z0-9-]{1,40}$")
# Eigene Karten und Ansichten. Muss zu web/eigene.js passen.
CUSTOM_ID_RE = re.compile(r"^c-[a-z0-9]{4,12}$")
CUSTOM_PAGE_RE = re.compile(r"^seite-([a-z0-9-]{1,40})$")
CARD_TYPES = ("liste", "kacheln", "wert", "anzeige", "verlauf", "tasten", "kamera", "text", "thermostat", "licht", "rollo", "medien", "wetter")
COND_OPS = ("is", "not", "above", "below")
COND_MAX = 5
CARDS_MAX = 60
CARD_ENTITIES_MAX = 40
CUSTOM_PER_PAGE = 30
PAGES_MAX = 20
# Symbole für eigene Ansichten. Muss zu web/start.js (ICONS) passen.
PAGE_ICONS = ("star", "house", "bolt", "bulb", "plug", "camera", "car", "tree", "sofa", "bed", "kitchen", "desk", "bath", "tools", "flame", "drop", "sun", "tv", "speaker", "window", "lock", "garage", "bell", "thermo", "robot", "washer", "server", "shield", "clock", "gauge")


def _cards(val: Any) -> dict:
    """Prüft display.cards. Ein Wert null löscht die Karte (wird nach dem Zusammenführen entfernt)."""
    if not isinstance(val, dict) or len(val) > CARDS_MAX * 2:
        raise ValueError("cards: Objekt erwartet")
    out: dict[str, Any] = {}
    for cid, c in val.items():
        if not isinstance(cid, str) or not CUSTOM_ID_RE.match(cid):
            raise ValueError("cards: Kartenbezeichner wie c-abc123 erwartet")
        if c is None:
            out[cid] = None
            continue
        if not isinstance(c, dict) or set(c) - {"type", "title", "entities", "opts"}:
            raise ValueError(f"cards.{cid}: type, title, entities, opts erwartet")
        if c.get("type") not in CARD_TYPES:
            raise ValueError(f"cards.{cid}: Kartentyp unbekannt")
        title = c.get("title", "")
        if not isinstance(title, str) or len(title) > 60:
            raise ValueError(f"cards.{cid}: Titel bis 60 Zeichen")
        ents = c.get("entities", [])
        if not isinstance(ents, list) or len(ents) > CARD_ENTITIES_MAX or not all(isinstance(e, str) and _ENTITY_RE.match(e) for e in ents):
            raise ValueError(f"cards.{cid}: Liste von Entity-IDs erwartet")
        opts_in = c.get("opts", {})
        if not isinstance(opts_in, dict):
            raise ValueError(f"cards.{cid}: opts als Objekt erwartet")
        opts: dict[str, Any] = {}
        for k, v in opts_in.items():
            if k in ("min", "max"):
                opts[k] = _num(v, -1e6, 1e6, f"cards.{cid}.{k}")
            elif k == "range":
                if v not in ("24h", "7d", "30d"):
                    raise ValueError(f"cards.{cid}.range: 24h, 7d oder 30d")
                opts[k] = v
            elif k == "cols":
                opts[k] = int(_num(v, 1, 8, f"cards.{cid}.cols"))
            elif k == "text":
                if not isinstance(v, str) or len(v) > 2000:
                    raise ValueError(f"cards.{cid}.text: Text bis 2000 Zeichen")
                opts[k] = v
            elif k == "fc":
                if v not in ("daily", "hourly"):
                    raise ValueError(f"cards.{cid}.fc: daily oder hourly")
                opts[k] = v
            elif k == "cond":
                # Bedingungen: Karte nur zeigen, wenn alle zutreffen. {e: Entität, op: is|not|above|below, v: Wert}
                if not isinstance(v, list) or len(v) > COND_MAX:
                    raise ValueError(f"cards.{cid}.cond: höchstens {COND_MAX} Bedingungen")
                conds = []
                for q in v:
                    if not isinstance(q, dict) or set(q) != {"e", "op", "v"} or not isinstance(q["e"], str) or not _ENTITY_RE.match(q["e"]) \
                            or q["op"] not in COND_OPS or not isinstance(q["v"], str) or len(q["v"]) > 60:
                        raise ValueError(f"cards.{cid}.cond: Entität, Vergleich und Wert erwartet")
                    if q["op"] in ("above", "below"):
                        try:
                            float(q["v"].replace(",", "."))
                        except ValueError:
                            raise ValueError(f"cards.{cid}.cond: bei über/unter eine Zahl erwarten") from None
                    conds.append({"e": q["e"], "op": q["op"], "v": q["v"]})
                opts[k] = conds
            elif k == "names":
                # eigene Anzeigenamen je Entität
                if not isinstance(v, dict) or len(v) > CARD_ENTITIES_MAX or not all(isinstance(a, str) and _ENTITY_RE.match(a) and isinstance(b, str) and len(b) <= 40 for a, b in v.items()):
                    raise ValueError(f"cards.{cid}.names: Namen bis 40 Zeichen")
                opts[k] = {a: b for a, b in v.items() if b}
            else:
                raise ValueError(f"cards.{cid}: unbekannte Option {str(k)[:20]}")
        out[cid] = {"type": c["type"], "title": title, "entities": list(dict.fromkeys(ents)), "opts": opts}
    return out


def _pages(val: Any) -> list:
    """Prüft display.pages: eigene Ansichten mit Badge."""
    if not isinstance(val, list) or len(val) > PAGES_MAX:
        raise ValueError(f"pages: Liste mit höchstens {PAGES_MAX} Ansichten erwartet")
    out, seen = [], set()
    for p in val:
        if not isinstance(p, dict) or set(p) - {"slug", "name", "icon"}:
            raise ValueError("pages: slug, name, icon erwartet")
        slug, name, icon = p.get("slug"), p.get("name"), p.get("icon", "star")
        if not isinstance(slug, str) or not re.fullmatch(r"[a-z0-9-]{1,40}", slug) or slug in seen:
            raise ValueError("pages: Kürzel aus a-z, 0-9 und - erwartet, ohne Doppelte")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 30:
            raise ValueError("pages: Name mit 1 bis 30 Zeichen erwartet")
        if icon not in PAGE_ICONS:
            raise ValueError("pages: Symbol unbekannt")
        seen.add(slug)
        out.append({"slug": slug, "name": name.strip(), "icon": icon})
    return out


def prune_cards(data: dict) -> dict:
    """Gelöschte eigene Karten (Wert null) entfernen."""
    cards = (data.get("display") or {}).get("cards")
    if isinstance(cards, dict):
        data["display"]["cards"] = {k: v for k, v in cards.items() if v is not None}
    return data
# Elemente innerhalb einer Karte (Tablet, freies Raster 48 x 48). Muss zu web/inner.js passen.
INNER_GRID = 48
INNER_PARTS: dict[str, tuple[str, ...]] = {
    "auto.fahrzeug": ("bild", "akku", "reichweite", "sitzung", "gesamt"),
    "auto.laden": ("kopf", "sw-aktiv", "sw-sofort", "t0", "t1", "t2", "t3", "t4", "t5", "t6", "t7"),
    "wp-live.status": ("kopf", "figur", "vorlauf", "ruecklauf", "aussen", "ww", "heiz", "zusatz", "fehler"),
    "wp-live.verlauf": ("kopf", "k0", "k1", "k2", "k3", "diagramm"),
    "einst-themes.design": ("kopf", "th0", "th1", "th2", "th3", "th4", "th5", "th6", "th7"),
    "uebersicht.kpi-netz": ("label", "wert", "sub"),
    "uebersicht.kpi-haus": ("label", "wert", "sub"),
    "uebersicht.kpi-pv": ("label", "wert", "sub"),
    "uebersicht.kpi-kosten": ("label", "wert", "sub"),
    "wp-stat.k0": ("label", "wert", "sub"),
    "wp-stat.k1": ("label", "wert", "sub"),
    "wp-stat.k2": ("label", "wert", "sub"),
    "wp-stat.k3": ("label", "wert", "sub"),
    "wp-stat.k4": ("label", "wert", "sub"),
    "wp-stat.k5": ("label", "wert", "sub"),
    "uebersicht.fluss": ("kopf", "diagramm"),
    "uebersicht.preis": ("kopf", "chips", "diagramm", "info"),
    "auto.vorschau": ("kopf", "ergebnis", "diagramm", "legende"),
    "wp-stat.tage": ("kopf", "diagramm", "legende"),
    "wp-stat.strom": ("kopf", "ring", "zaehler"),
    "wp-ww.tank": ("bild", "temp", "intern", "zusatz", "strom"),
    "wp-ww.einst": ("kopf", "schalter", "t0", "t1", "t2", "t3", "t4", "t5"),
    "wp-ww.vorschau": ("kopf", "zeile", "diagramm", "legende"),
    "wp-modi.modus": ("komfort", "ziel", "speicher", "regler", "banner", "hinweis"),
    "wp-modi.m0": ("kopf", "z0", "z1"),
    "wp-modi.m1": ("kopf", "z0", "z1"),
    "wp-modi.m2": ("kopf", "z0", "z1"),
    "wp-modi.m3": ("kopf", "z0", "z1", "z2"),
    "wp-modi.m4": ("kopf", "z0", "z1"),
    "wp-ctl.g0": ("kopf", "z0", "z1", "z2", "z3"),
    "wp-ctl.g1": ("kopf", "z0", "z1", "z2"),
    "wp-ctl.g2": ("kopf", "z0", "z1", "z2", "z3"),
    "e-steuer.arbitrage": ("kopf", *(f"z{i}" for i in range(9))),
    "e-steuer.batterie": ("kopf", *(f"z{i}" for i in range(7))),
    "e-steuer.lastmanagement": ("kopf", *(f"z{i}" for i in range(3))),
    "start.personen": ("p0", "p1", "p2", "p3"),
    "start.status": ("s0", "s1", "s2", "s3"),
    "start.uhr": ("zeit", "sprit"),
    "start.vertretung": ("kopf", "plan", "meldungen"),
    "start.kalender": ("kopf", "liste"),
    "start.preis": ("kopf", "diagramm"),
    "wp-ctl.g3": ("kopf", "z0", "z1", "z2", "z3", "z4", "weitere"),
}


# Raumseiten: Schlüssel "raum-<slug>.<karte>", gleiche Elemente für jeden Raum. Muss zu web/inner.js (ROOM_INNER) passen.
ROOM_INNER_PARTS: dict[str, tuple[str, ...]] = {
    "klima": ("kopf", "temp", "hum", "chips"),
    "lichter": ("kopf", "liste"),
    "rollos": ("kopf", "liste"),
    "geraete": ("kopf", "medien", "schalter", "regler"),
    "kamin": ("kopf", "stufe", "soll", "werte", "pellets", "steuerung"),
    "tor": ("kopf", "bild", "steuerung"),
    "automationen": ("kopf", "liste"),
}
ROOM_INNER_KEY = re.compile(r"^raum-[a-z0-9-]{1,40}\.([a-z]+)$")


# Badges der Raumleiste auf der Startseite: Räume wechseln, deshalb Elemente per Name statt fester Liste
BADGE_KEY = "start.raeume"
BADGE_ID = re.compile(r"^(e-(energie|heizung|tavascan|kameras|alarm|wetter)|r-[a-z0-9-]{1,40}|p-[a-z0-9-]{1,40})$")
BADGE_MAX = 40


def _inner_ids(key: Any) -> tuple[str, ...] | None:
    if key == BADGE_KEY:
        return ()
    if key in INNER_PARTS:
        return INNER_PARTS[key]
    m = ROOM_INNER_KEY.match(key) if isinstance(key, str) else None
    return ROOM_INNER_PARTS.get(m.group(1)) if m else None


def _inner(val: Any) -> dict:
    """Prüft display.inner: {Schlüssel: [{id, x, y, w, h}]}, ganze Zahlen im Raster, keine Überlappung. Leere Liste = Standard."""
    if not isinstance(val, dict):
        raise ValueError("inner: Objekt erwartet")
    out: dict[str, list] = {}
    for key, items in val.items():
        ids = _inner_ids(key)
        if ids is None:
            raise ValueError(f"inner: unbekannte Karte {str(key)[:30]}")
        badges = key == BADGE_KEY
        if not isinstance(items, list) or len(items) > (BADGE_MAX if badges else len(ids)):
            raise ValueError(f"inner.{key}: Liste von Elementen erwartet")
        seen: set[str] = set()
        taken: set[tuple[int, int]] = set()
        clean = []
        for c in items:
            if not isinstance(c, dict) or set(c) != {"id", "x", "y", "w", "h"}:
                raise ValueError(f"inner.{key}: Element braucht id, x, y, w, h")
            if not isinstance(c["id"], str) or (not BADGE_ID.match(c["id"]) if badges else c["id"] not in ids) or c["id"] in seen:
                raise ValueError(f"inner.{key}: unbekanntes oder doppeltes Element")
            vals = [c[k] for k in ("x", "y", "w", "h")]
            if any(isinstance(v, bool) or not isinstance(v, int) for v in vals):
                raise ValueError(f"inner.{key}: ganze Zahlen erwartet")
            x, y, w, h = vals
            if x < 1 or y < 1 or w < 1 or h < 1 or x + w - 1 > INNER_GRID or y + h - 1 > INNER_GRID:
                raise ValueError(f"inner.{key}: Element {c['id']} liegt außerhalb des Rasters")
            cells = {(i, j) for i in range(x, x + w) for j in range(y, y + h)}
            if cells & taken:
                raise ValueError(f"inner.{key}: Elemente überlappen")
            taken |= cells
            seen.add(c["id"])
            clean.append({"id": c["id"], "x": x, "y": y, "w": w, "h": h})
        out[key] = clean
    return out


# Einheitlich feines Raster: jede frühere Zelle ist in 4 x 4 Teile geteilt
LAYOUT_SUB = 4
LAYOUT_COLS = {"tablet": 12 * LAYOUT_SUB, "phone": 4 * LAYOUT_SUB}
LAYOUT_PHONE_ROWS = 60 * LAYOUT_SUB


def _one_map(cards: Any) -> Any:
    """Bis 0.68 hatte jede Person eine eigene Karte (karte-1 bis -3), jetzt gibt es eine gemeinsame.

    Sie kommt an die Stelle der ersten. Den Platz der übrigen bekommt die Karte direkt darunter oder darüber,
    wenn sie gleich breit ist, sonst bleibt er frei. Greift auch beim Einspielen einer älteren Sicherung.
    """
    old = ("karte-1", "karte-2", "karte-3")
    if not isinstance(cards, list) or not all(isinstance(c, dict) and set(c) == {"id", "x", "y", "w", "h"} for c in cards) \
            or not all(isinstance(c[k], int) for c in cards for k in ("x", "y", "w", "h")):
        return cards
    gone = sorted((c for c in cards if c["id"] in old), key=lambda c: c["id"])
    if not gone:
        return cards
    out = [dict(c) for c in cards if c["id"] not in old]
    if not any(c["id"] == "karte" for c in out):
        out.append(dict(gone.pop(0), id="karte"))
    for g in gone:
        near = [c for c in out if c["id"] != "karte" and c["x"] == g["x"] and c["w"] == g["w"]]
        below = next((c for c in near if c["y"] == g["y"] + g["h"]), None)
        above = next((c for c in near if c["y"] + c["h"] == g["y"]), None)
        if below:
            below["y"] = g["y"]
        if below or above:
            (below or above)["h"] += g["h"]
    return out


def _layout(val: Any) -> dict:
    """Prüft display.layout: Seiten, Karten-IDs, ganze Zahlen im Raster, keine Überlappung."""
    if not isinstance(val, dict):
        raise ValueError("layout: Objekt erwartet")
    out: dict[str, dict] = {}
    for profile, pages in val.items():
        if profile not in LAYOUT_COLS or not isinstance(pages, dict):
            raise ValueError("layout: tablet oder phone mit Seiten erwartet")
        out[profile] = {}
        for page, cards in pages.items():
            if page in RETIRED_PAGES:
                continue
            if page in LAYOUT_PAGES:
                rows_t, ids = LAYOUT_PAGES[page]
            elif isinstance(page, str) and ROOM_PAGE_RE.match(page):
                rows_t, ids = LAYOUT_PAGES["raum"]               # jeder Raum hat eine eigene Seite raum-<slug>
            elif isinstance(page, str) and CUSTOM_PAGE_RE.match(page):
                rows_t, ids = 8, ()                               # eigene Ansicht: nur eigene Karten
            else:
                raise ValueError(f"layout: unbekannte Seite {str(page)[:30]}")
            if page == "start":
                cards = _one_map(cards)
            if not isinstance(cards, list) or len(cards) > len(ids) + CUSTOM_PER_PAGE:
                raise ValueError(f"layout.{page}: Liste von Karten erwartet")
            cols = LAYOUT_COLS[profile]
            rows = rows_t * LAYOUT_SUB if profile == "tablet" else LAYOUT_PHONE_ROWS
            seen: set[str] = set()
            taken: set[tuple[int, int]] = set()
            clean = []
            for c in cards:
                if not isinstance(c, dict) or set(c) != {"id", "x", "y", "w", "h"}:
                    raise ValueError(f"layout.{page}: Karte braucht id, x, y, w, h")
                cid = c["id"] if isinstance(c["id"], str) else ""
                known = cid in ids or CUSTOM_ID_RE.match(cid) or (page == "kameras" and CAM_CARD_RE.match(cid))
                if not known or cid in seen:
                    raise ValueError(f"layout.{page}: unbekannte oder doppelte Karte")
                vals = [c[k] for k in ("x", "y", "w", "h")]
                if any(isinstance(v, bool) or not isinstance(v, int) for v in vals):
                    raise ValueError(f"layout.{page}: ganze Zahlen erwartet")
                x, y, w, h = vals
                if x < 1 or y < 1 or w < 1 or h < 1 or x + w - 1 > cols or y + h - 1 > rows:
                    raise ValueError(f"layout.{page}: Karte {c['id']} liegt außerhalb des Rasters")
                cells = {(cx, cy) for cx in range(x, x + w) for cy in range(y, y + h)}
                if cells & taken:
                    raise ValueError(f"layout.{page}: Karten überlappen sich")
                taken |= cells
                seen.add(c["id"])
                clean.append({"id": c["id"], "x": x, "y": y, "w": w, "h": h})
            out[profile][page] = clean
    return out


def _scale_list(items: Any, kx: int, ky: int | None = None, via: bool = False) -> Any:
    """Karten/Elemente {id,x,y,w,h} aus dem groben ins feine Raster: Zelle (x-1)*k+1, Breite w*k."""
    ky = ky or kx
    if not isinstance(items, list):
        return items
    out = []
    for c in items:
        if not isinstance(c, dict) or not all(isinstance(c.get(k), int) and not isinstance(c.get(k), bool) for k in ("x", "y", "w", "h")):
            out.append(c)
            continue
        n = dict(c, x=(c["x"] - 1) * kx + 1, y=(c["y"] - 1) * ky + 1, w=c["w"] * kx, h=c["h"] * ky)
        if via and isinstance(c.get("via"), list):
            n["via"] = [[p[0] * kx, p[1] * ky] if isinstance(p, (list, tuple)) and len(p) == 2 else p for p in c["via"]]
        out.append(n)
    return out


def upgrade_grid(raw: Any) -> Any:
    """Rechnet gespeicherte Layouts aus dem groben Raster (ohne display.grid_v) ins feine um. Idempotent."""
    if not isinstance(raw, dict) or not isinstance(raw.get("display"), dict):
        return raw
    d = raw["display"]
    if d.get("grid_v") == 2:
        return raw
    d = dict(d)
    lay = d.get("layout")
    if isinstance(lay, dict):
        d["layout"] = {prof: {pg: _scale_list(cards, LAYOUT_SUB) for pg, cards in pages.items()} if isinstance(pages, dict) else pages for prof, pages in lay.items()}
    inner = d.get("inner")
    if isinstance(inner, dict):
        d["inner"] = {k: _scale_list(v, 2) for k, v in inner.items()}
    fg = d.get("flow_grid")
    if d.get("flow"):
        # flow_grid fehlt = alter Standard 12
        d["flow"] = _scale_list(d["flow"], {12: 4, 24: 2, 48: 1}.get(fg if fg is not None else 12, 2), via=True)
    if d.get("flow_start"):
        d["flow_start"] = _scale_list(d["flow_start"], 2, via=True)
    d["flow_grid"] = 48
    d["grid_v"] = 2
    return dict(raw, display=d)


FLOW_IDS = ("pv", "netz", "haus", "wp", "bat", "auto", "rest")
FLOW_GRID = 48


def _flow(val: Any) -> list:
    """Prüft display.flow: bekannte Elemente, ganze Zahlen im Raster, keine Überlappung, das Haus muss dabei sein."""
    if not isinstance(val, list):
        raise ValueError("flow: Liste erwartet")
    if not val:
        return []
    if len(val) > len(FLOW_IDS):
        raise ValueError("flow: zu viele Elemente")
    seen: set[str] = set()
    taken: set[tuple[int, int]] = set()
    out = []
    for c in val:
        if not isinstance(c, dict) or not {"id", "x", "y", "w", "h"} <= set(c) or set(c) - {"id", "x", "y", "w", "h", "side", "via"}:
            raise ValueError("flow: Element braucht id, x, y, w, h (und optional side)")
        side = c.get("side") or ""
        if side not in ("", "t", "r", "b", "l"):
            raise ValueError("flow: side muss t, r, b oder l sein")
        if c["id"] not in FLOW_IDS or c["id"] in seen:
            raise ValueError("flow: unbekanntes oder doppeltes Element")
        vals = [c[k] for k in ("x", "y", "w", "h")]
        if any(isinstance(v, bool) or not isinstance(v, int) for v in vals):
            raise ValueError("flow: ganze Zahlen erwartet")
        x, y, w, h = vals
        if x < 1 or y < 1 or w < 1 or h < 1 or x + w - 1 > FLOW_GRID or y + h - 1 > FLOW_GRID:
            raise ValueError(f"flow: Element {c['id']} liegt außerhalb des Rasters")
        cells = {(cx, cy) for cx in range(x, x + w) for cy in range(y, y + h)}
        if cells & taken:
            raise ValueError("flow: Elemente überlappen sich")
        taken |= cells
        seen.add(c["id"])
        item = {"id": c["id"], "x": x, "y": y, "w": w, "h": h}
        if side:
            item["side"] = side
        via = c.get("via")
        if via:
            if not isinstance(via, list) or len(via) > 8:
                raise ValueError("flow: via ist eine Liste mit höchstens 8 Punkten")
            pts = []
            for p in via:
                if (not isinstance(p, (list, tuple)) or len(p) != 2
                        or any(isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= FLOW_GRID for v in p)):
                    raise ValueError("flow: via-Punkte sind [x, y] im Raster")
                pts.append([round(p[0] * 2) / 2, round(p[1] * 2) / 2])
            item["via"] = pts
        out.append(item)
    if "haus" not in seen:
        raise ValueError("flow: das Haus muss dabei sein")
    return out


def _num(v: Any, lo: float, hi: float, name: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
        raise ValueError(f"{name}: Zahl zwischen {lo} und {hi} erwartet")
    return float(v)


def validate(patch: Any) -> dict:
    """Prüft eine (Teil-)Einstellung und gibt sie bereinigt zurück. Wirft ValueError."""
    if not isinstance(patch, dict):
        raise ValueError("Objekt erwartet")
    unknown = set(patch) - set(DEFAULTS)
    if unknown:
        raise ValueError(f"Unbekannte Bereiche: {', '.join(sorted(unknown))}")
    out: dict[str, Any] = {}
    for section, values in patch.items():
        if not isinstance(values, dict):
            raise ValueError(f"{section}: Objekt erwartet")
        unknown = set(values) - set(DEFAULTS[section])
        if unknown:
            raise ValueError(f"{section}: unbekannte Felder {', '.join(sorted(unknown))}")
        clean: dict[str, Any] = {}
        for key, val in values.items():
            if section == "entities":
                items = val if isinstance(val, list) else [val]
                if not all(isinstance(i, str) and (i == "" or _ENTITY_RE.match(i)) for i in items):
                    raise ValueError(f"entities.{key}: ungültige Entity-ID")
                clean[key] = val
            elif section == "display":
                if key in ("width", "height", "top_offset"):
                    clean[key] = int(_num(val, 0, 8000, key))
                elif key == "dpr":
                    clean[key] = _num(val, 0.5, 4, key)
                elif key in ("profile",):
                    if not isinstance(val, str) or len(val) > 40:
                        raise ValueError("profile: Text erwartet")
                    clean[key] = val
                elif key == "theme":
                    if val not in THEMES:
                        raise ValueError(f"theme: eines von {', '.join(THEMES)}")
                    clean[key] = val
                elif key == "accent":
                    if not isinstance(val, str) or (val != "" and not _COLOR_RE.match(val)):
                        raise ValueError("accent: Farbe wie #5AA9FF oder leer")
                    clean[key] = val
                elif key == "layout":
                    clean[key] = _layout(val)
                elif key == "price":
                    clean[key] = _price(val)
                elif key == "flow":
                    clean[key] = _flow(val)
                elif key == "inner":
                    clean[key] = _inner(val)
                elif key == "flow_start":
                    clean[key] = _flow(val)
                elif key == "flow_grid":
                    if val not in (12, 24, 48) or isinstance(val, bool):
                        raise ValueError("flow_grid: 12, 24 oder 48")
                    clean[key] = val
                elif key == "cards":
                    clean[key] = _cards(val)
                elif key == "pages":
                    clean[key] = _pages(val)
                elif key == "grid_v":
                    if val != 2 or isinstance(val, bool):
                        raise ValueError("grid_v: 2")
                    clean[key] = val
                elif key == "animations":
                    if not isinstance(val, bool):
                        raise ValueError("animations: true oder false")
                    clean[key] = val
            elif section == "home":
                if key == "reminders":
                    if not isinstance(val, list) or len(val) > 30:
                        raise ValueError("home.reminders: Liste mit höchstens 30 Regeln erwartet")
                    rules = []
                    for r in val:
                        if not isinstance(r, dict) or set(r) - {"word", "lead", "say"}:
                            raise ValueError("home.reminders: Regel mit word, lead, say erwartet")
                        word = r.get("word")
                        if not isinstance(word, str) or not 2 <= len(word.strip()) <= 40:
                            raise ValueError("home.reminders.word: Stichwort mit 2 bis 40 Zeichen")
                        say = r.get("say", "")
                        if not isinstance(say, str) or len(say) > 40:
                            raise ValueError("home.reminders.say: Text bis 40 Zeichen")
                        rules.append({"word": word.strip().lower(), "lead": int(_num(r.get("lead", 8), 1, 72, "home.reminders.lead")), "say": say.strip()})
                    clean[key] = rules
                elif key == "hints":
                    if not isinstance(val, dict) or set(val) - set(DEFAULTS["home"]["hints"]):
                        raise ValueError("home.hints: unbekannter Hinweis")
                    hints: dict[str, Any] = {}
                    for k, v in val.items():
                        if k in HINT_RANGES:
                            hints[k] = int(_num(v, *HINT_RANGES[k], f"home.hints.{k}"))
                        elif isinstance(v, bool):
                            hints[k] = v
                        else:
                            raise ValueError(f"home.hints.{k}: true oder false")
                    clean[key] = hints
                elif key == "battery_low":
                    clean[key] = int(_num(val, 1, 60, "battery_low"))
                elif key == "fuel":
                    # Spritpreise: je ein Sensor für Diesel und Super, dazu optional der Name der Tankstelle
                    if not isinstance(val, dict) or set(val) - {"diesel", "super", "place"}:
                        raise ValueError("home.fuel: diesel, super, place erwartet")
                    fuel: dict[str, str] = {}
                    for k, v in val.items():
                        if k == "place":
                            if not isinstance(v, str) or len(v) > 40:
                                raise ValueError("home.fuel.place: Text bis 40 Zeichen")
                        elif not isinstance(v, str) or not (v == "" or _ENTITY_RE.match(v)):
                            raise ValueError(f"home.fuel.{k}: ungültige Entity-ID")
                        fuel[k] = v
                    clean[key] = fuel
                elif key == "fireplace":
                    # Kamin: Entitäten des Pelletofens und der Kaminsteuerung, leer blendet den Teil aus
                    from .home import FIREPLACE_DEFAULTS
                    if not isinstance(val, dict) or set(val) - set(FIREPLACE_DEFAULTS):
                        raise ValueError("home.fireplace: unbekannter Schlüssel")
                    fp: dict[str, str] = {}
                    for k, v in val.items():
                        if k in ("room", "name"):
                            if not isinstance(v, str) or len(v) > 40:
                                raise ValueError(f"home.fireplace.{k}: Text bis 40 Zeichen")
                        elif not isinstance(v, str) or not (v == "" or _ENTITY_RE.match(v)):
                            raise ValueError(f"home.fireplace.{k}: ungültige Entity-ID")
                        fp[k] = v
                    clean[key] = fp
                elif key == "room_temp":
                    # fester Temperatursensor je Raum: {raum-slug: sensor.<name>}, leer = Durchschnitt aller Sensoren des Raums
                    if not isinstance(val, dict) or len(val) > 60:
                        raise ValueError("home.room_temp: Zuordnung Raum -> Sensor erwartet")
                    clean[key] = {}
                    for k, v in val.items():
                        if not isinstance(k, str) or not re.match(r"^[a-z0-9-]{1,40}$", k) or not isinstance(v, str) or not (v == "" or re.match(r"^sensor\.[a-z0-9_]+$", v)):
                            raise ValueError("home.room_temp: Raum-Slug und sensor.<name> erwartet")
                        clean[key][k] = v
                elif key == "rooms":
                    # je Raum {name: Anzeigename, hidden: true/false}; Schlüssel ist der Raum-Slug
                    if not isinstance(val, dict) or len(val) > 60:
                        raise ValueError("home.rooms: Zuordnung Raum-Slug -> {name, hidden} erwartet")
                    clean[key] = {}
                    for k, v in val.items():
                        if not isinstance(k, str) or not re.match(r"^[a-z0-9-]{1,40}$", k) or not isinstance(v, dict) or not set(v) <= {"name", "hidden"}:
                            raise ValueError("home.rooms: Raum-Slug und {name, hidden} erwartet")
                        if "name" in v and (not isinstance(v["name"], str) or len(v["name"]) > 30):
                            raise ValueError("home.rooms: name ist Text bis 30 Zeichen")
                        if "hidden" in v and not isinstance(v["hidden"], bool):
                            raise ValueError("home.rooms: hidden ist true oder false")
                        clean[key][k] = dict(v)
                elif key == "calendars":
                    if not isinstance(val, list) or len(val) > 8 or not all(isinstance(i, str) and re.match(r"^calendar\.[a-z0-9_]+$", i) for i in val):
                        raise ValueError("home.calendars: Liste mit bis zu 8 Kalendern (calendar.<name>)")
                    clean[key] = list(dict.fromkeys(val))
                elif key == "map_tiles":
                    if not isinstance(val, str) or (val and not (val.startswith("https://") and all(t in val for t in ("{z}", "{x}", "{y}")) and len(val) <= 300)):
                        raise ValueError("map_tiles: https-Adresse mit {z}, {x} und {y} oder leer")
                    clean[key] = val
                elif key == "school":
                    # Vertretungsplan: Sensor mit Attribut vertretungen, optional Änderungs-Hinweis und Quittier-Skript
                    if not isinstance(val, dict) or set(val) - {"who", "entity", "changed", "ack_script"}:
                        raise ValueError("home.school: who, entity, changed, ack_script erwartet")
                    school: dict[str, str] = {}
                    for k, v in val.items():
                        if k == "who":
                            if not isinstance(v, str) or len(v) > 40:
                                raise ValueError("home.school.who: Text bis 40 Zeichen")
                        elif not isinstance(v, str) or not (v == "" or _ENTITY_RE.match(v)):
                            raise ValueError(f"home.school.{k}: ungültige Entity-ID")
                        elif k == "ack_script" and v and not v.startswith("script."):
                            raise ValueError("home.school.ack_script: script.<name> erwartet")
                        school[k] = v
                    clean[key] = school
                elif key == "persons":
                    if not isinstance(val, dict) or len(val) > 20:
                        raise ValueError("home.persons: Objekt erwartet")
                    persons: dict[str, Any] = {}
                    for pid, mine in val.items():
                        if not isinstance(pid, str) or not re.match(r"^person\.[a-z0-9_]+$", pid) or not isinstance(mine, dict):
                            raise ValueError("home.persons: person.<name> mit Kürzel und Farbe erwartet")
                        entry: dict[str, str] = {}
                        ini, col = mine.get("initials"), mine.get("color")
                        if ini is not None:
                            if not isinstance(ini, str) or not 1 <= len(ini) <= 4:
                                raise ValueError("home.persons.initials: 1 bis 4 Zeichen")
                            entry["initials"] = ini
                        if col is not None:
                            if not isinstance(col, str) or not _COLOR_RE.match(col):
                                raise ValueError("home.persons.color: Farbe wie #3DD68C")
                            entry["color"] = col
                        persons[pid] = entry
                    clean[key] = persons
            elif section == "system":
                if key == "pv_kwp":
                    clean[key] = _num(val, 0, 1000, key)
                elif key == "back_url":
                    if not isinstance(val, str) or (val and (not val.startswith("/") or val.startswith("//") or len(val) > 200)):
                        raise ValueError("back_url: Pfad wie /dashboard-strategy oder leer")
                    clean[key] = val.strip()
                elif key in ("control_enabled", "allow_direct_access"):
                    if not isinstance(val, bool):
                        raise ValueError(f"{key}: true oder false")
                    clean[key] = val
            elif section == "sun_blinds":
                if key == "enabled":
                    if not isinstance(val, bool):
                        raise ValueError("sun_blinds.enabled: true oder false")
                    clean[key] = val
                elif key in ("open_enabled", "close_enabled"):
                    if val is not None and not isinstance(val, bool):
                        raise ValueError(f"sun_blinds.{key}: true oder false")
                    clean[key] = val
                elif key == "open_elevation":
                    clean[key] = round(_num(val, -10, 30, key) * 2) / 2
                elif key == "close_elevation":
                    clean[key] = round(_num(val, -20, 20, key) * 2) / 2
                elif key in ("open_days", "close_days"):
                    if not isinstance(val, list) or len(val) > 7 or not all(isinstance(i, int) and not isinstance(i, bool) and 0 <= i <= 6 for i in val):
                        raise ValueError(f"sun_blinds.{key}: Liste mit Wochentagen 0 (Montag) bis 6 (Sonntag)")
                    clean[key] = sorted(set(val))
                elif key == "open_times":
                    # eigene früheste Öffnen-Uhrzeit je Wochentag {"0": "06:30", ...}, leer = keine Grenze, fehlt = allgemeine Zeit
                    if not isinstance(val, dict) or not all(k in {"0", "1", "2", "3", "4", "5", "6"} and isinstance(v, str) and (v == "" or _TIME_RE.match(v)) for k, v in val.items()):
                        raise ValueError("sun_blinds.open_times: Wochentag 0 bis 6 mit Uhrzeit wie 06:30 oder leer")
                    clean[key] = dict(sorted(val.items()))
                elif key == "open_not_before":
                    if not isinstance(val, str) or not (val == "" or _TIME_RE.match(val)):
                        raise ValueError("sun_blinds.open_not_before: Uhrzeit wie 06:30 oder leer")
                    clean[key] = val
                elif key in ("exclude", "exclude_open", "exclude_close"):
                    if val is None and key != "exclude":
                        clean[key] = None  # keine eigene Liste: es gilt die gemeinsame
                    elif not isinstance(val, list) or len(val) > 80 or not all(isinstance(i, str) and re.match(r"^cover\.[a-z0-9_]+$", i) for i in val):
                        raise ValueError(f"sun_blinds.{key}: Liste mit cover.<name>")
                    else:
                        clean[key] = sorted(set(val))
            elif section == "ww_auto":
                if key == "enabled":
                    if not isinstance(val, bool):
                        raise ValueError("ww_auto.enabled: true oder false")
                    clean[key] = val
                elif key == "limit_ct":
                    clean[key] = round(_num(val, -50, 200, "limit_ct"), 2)
                elif key == "plan_hours":
                    clean[key] = round(_num(val, 0, 12, "plan_hours") * 4) / 4
                elif key == "pv_surplus_w":
                    clean[key] = int(_num(val, 0, 30000, "pv_surplus_w"))
                elif key == "base_temp":
                    clean[key] = int(_num(val, 35, 60, "base_temp"))
                elif key == "boost_temp":
                    clean[key] = int(_num(val, 35, 65, "boost_temp"))
                elif key == "hold_min":
                    clean[key] = int(_num(val, 5, 180, "hold_min"))
            elif section == "battery_plan":
                if key == "learn_load":
                    if not isinstance(val, bool):
                        raise ValueError("battery_plan.learn_load: true oder false")
                    clean[key] = val
                elif key == "feed_in_ct":
                    clean[key] = round(_num(val, 0, 100, "feed_in_ct"), 2)
                elif key == "inverter_loss":
                    clean[key] = round(_num(val, 0, 30, "inverter_loss"), 1)
            elif section == "pv_forecast":
                if key == "adjust":
                    if not isinstance(val, bool):
                        raise ValueError("pv_forecast.adjust: true oder false")
                    clean[key] = val
            elif section == "weather":
                if key == "online":
                    if not isinstance(val, bool):
                        raise ValueError("weather.online: true oder false")
                    clean[key] = val
            elif section == "car":
                if key == "name":
                    if not isinstance(val, str) or not 1 <= len(val) <= 40:
                        raise ValueError("car.name: Text bis 40 Zeichen")
                    clean[key] = val.strip()
                elif key == "battery_kwh":
                    clean[key] = round(_num(val, 10, 250, "battery_kwh"), 1)
                elif key == "target_soc":
                    clean[key] = int(_num(val, 20, 100, "target_soc"))
                elif key == "ready_by":
                    if not isinstance(val, str) or not _TIME_RE.match(val):
                        raise ValueError("car.ready_by: Uhrzeit wie 08:00")
                    clean[key] = val
        out[section] = clean
    return out


def validate_lenient(raw: Any) -> dict:
    """Wie validate, aber ein ungültiger Teil verwirft nur sich selbst, nicht die ganze Datei.

    Nach einem Update kann ein gespeicherter Wert nicht mehr passen (Karte umbenannt, Feld entfernt).
    Dann fällt nur dieser eine Wert auf den Standard zurück, alle anderen eigenen Einstellungen bleiben.
    """
    out: dict[str, Any] = {}
    if not isinstance(raw, dict):
        return out

    def take(section: str, key: str, val: Any, path: str) -> None:
        try:
            got = validate({section: {key: val}})
        except ValueError as exc:
            print(f"[settings] {path} wird ignoriert (Standard gilt): {exc}", flush=True)
            return
        out.setdefault(section, {}).update(got.get(section, {}))

    for section, values in raw.items():
        if section not in DEFAULTS or not isinstance(values, dict):
            print(f"[settings] Bereich {str(section)[:30]} wird ignoriert", flush=True)
            continue
        for key, val in values.items():
            if key not in DEFAULTS[section]:
                continue  # Feld aus älterer Version
            if section == "display" and key == "layout" and isinstance(val, dict):
                # Seite für Seite prüfen: eine veraltete Seite lässt die anderen Layouts unberührt
                for prof, pages in val.items():
                    for page, cards in (pages.items() if isinstance(pages, dict) else []):
                        try:
                            got = _layout({prof: {page: cards}})
                        except ValueError as exc:
                            print(f"[settings] layout.{prof}.{page} wird ignoriert (Standard gilt): {exc}", flush=True)
                            continue
                        out.setdefault("display", {}).setdefault("layout", {}).setdefault(prof, {}).update(got.get(prof, {}))
            elif section == "display" and key == "price" and isinstance(val, dict):
                # Feld für Feld: ein ungültiger Wert setzt nur dieses Feld auf den Standard zurück
                for pk, pv in val.items():
                    try:
                        got = _price({pk: pv})
                    except ValueError as exc:
                        print(f"[settings] display.price.{str(pk)[:30]} wird ignoriert: {exc}", flush=True)
                        continue
                    out.setdefault("display", {}).setdefault("price", {}).update(got)
            else:
                take(section, key, val, f"{section}.{key}")
    return out


class Settings:
    def __init__(self, directory: Path):
        self.path = Path(directory) / "settings.yaml"
        self._lock = threading.Lock()
        self._data: dict = copy.deepcopy(DEFAULTS)
        self._mtime = 0.0
        self._load(first=True)
        self._backup_on_update()

    def _load(self, first: bool = False) -> None:
        try:
            mtime = self.path.stat().st_mtime
        except FileNotFoundError:
            if first:
                self._write(self._data)
            return
        except OSError:
            return
        if mtime == self._mtime:
            return
        try:
            raw = upgrade_grid(yaml.safe_load(self.path.read_text(encoding="utf-8")) or {})
            ents = raw.get("entities") or {}
            for gone in _OBSOLETE:  # Felder aus älteren Versionen ignorieren
                ents.pop(gone, None)
            for key, old in _MOVED.items():
                if ents.get(key) == old:
                    ents.pop(key)
            data = prune_cards(_merge(DEFAULTS, validate_lenient(raw)))
        except (OSError, yaml.YAMLError, ValueError) as exc:
            # Kaputte Datei: weiter mit den letzten guten Werten.
            print(f"[settings] {self.path} nicht lesbar: {exc}", flush=True)
            self._mtime = mtime
            return
        self._data = data
        self._mtime = mtime

    def _backup_on_update(self) -> None:
        """Bei neuer App-Version einmal eine Kopie der Einstellungen ablegen (settings.backup-<alt>.yaml, die letzten 5)."""
        try:
            version = os.environ.get("BED_VERSION", "dev")
            marker = self.path.parent / ".bed-version"
            old = marker.read_text(encoding="utf-8").strip() if marker.exists() else ""
            if old and old != version and self.path.exists():
                safe = re.sub(r"[^0-9A-Za-z._-]", "_", old)[:30]
                shutil.copy2(self.path, self.path.parent / f"settings.backup-{safe}.yaml")
                for extra in sorted(self.path.parent.glob("settings.backup-*.yaml"), key=lambda f: f.stat().st_mtime)[:-5]:
                    extra.unlink()
            if old != version:
                marker.write_text(version, encoding="utf-8")
        except OSError as exc:
            print(f"[settings] Sicherung nicht möglich: {exc}", flush=True)

    def _write(self, data: dict) -> None:
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=self.path.parent, prefix=".settings-", suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                fh.write(HEADER)
                yaml.safe_dump(data, fh, sort_keys=False, allow_unicode=True)
            os.replace(tmp, self.path)
            self._mtime = self.path.stat().st_mtime
        except OSError as exc:
            print(f"[settings] Speichern nicht möglich ({self.path}): {exc}", flush=True)

    def view(self) -> dict:
        """Einstellungen nur zum Lesen, ohne sie zu kopieren: für den Stand, der rund einmal pro Sekunde entsteht."""
        with self._lock:
            self._load()
            return self._data

    def get(self) -> dict:
        with self._lock:
            self._load()
            return copy.deepcopy(self._data)

    def update(self, patch: Any) -> dict:
        clean = validate(patch)
        with self._lock:
            self._load()
            merged = prune_cards(_merge(self._data, clean))
            if merged["ww_auto"]["boost_temp"] < merged["ww_auto"]["base_temp"]:
                raise ValueError("ww_auto: boost_temp muss mindestens so hoch wie base_temp sein")
            self._data = merged
            # In die Datei kommt nur, was schon dort stand oder jetzt geändert wurde. So bleiben
            # neue Standardwerte (z. B. weitere freigegebene Regler) nach einem Update wirksam.
            try:
                raw = upgrade_grid(yaml.safe_load(self.path.read_text(encoding="utf-8")) or {})
            except (OSError, yaml.YAMLError):
                raw = copy.deepcopy(DEFAULTS)
            self._write(prune_cards(_merge(raw if isinstance(raw, dict) else {}, clean)))
            return copy.deepcopy(self._data)
