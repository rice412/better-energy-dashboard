"""Wärmepumpe, Batterie und Lastmanagement schalten: nur Entities aus der Freigabeliste, nur Werte innerhalb sicherer Grenzen."""
from __future__ import annotations

import logging
import math
import re
from typing import Any

from .compute import ALARM_SET, _ids, alarm_control_ids, car_control_ids, control_spec, energy_control_ids, wallbox_control_ids
from .ha import HAClient

log = logging.getLogger("bed.control")


class ControlError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


async def apply(ha: HAClient, cfg: dict, entity_id: str, value: Any) -> dict:
    if not cfg["system"].get("control_enabled", True):
        raise ControlError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    allowed = _ids(cfg["entities"].get("heatpump_controls")) + wallbox_control_ids(cfg["entities"]) + energy_control_ids(cfg["entities"]) + car_control_ids(cfg["entities"]) + alarm_control_ids(cfg["entities"])
    if entity_id not in allowed:
        raise ControlError(403, "Dieser Regler ist nicht freigegeben")
    st = ha.states.get(entity_id)
    if st is None or str(st.get("state", "")).lower() == "unavailable":
        raise ControlError(409, "Regler ist in Home Assistant gerade nicht verfügbar")
    spec = control_spec(entity_id, st)
    domain = spec["domain"]
    if domain in ("switch", "input_boolean", "automation"):
        if not isinstance(value, bool):
            raise ControlError(422, "Schalter erwartet true oder false")
        service, data = ("turn_on" if value else "turn_off"), {"entity_id": entity_id}
    elif domain in ("number", "input_number"):
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            raise ControlError(422, "Zahl erwartet")
        if not spec["min"] <= value <= spec["max"]:
            raise ControlError(422, f"Wert außerhalb von {spec['min']:g} bis {spec['max']:g}")
        step = spec["step"] or 1
        value = round(round(value / step) * step, 3)
        service, data = "set_value", {"entity_id": entity_id, "value": value}
    elif domain == "input_datetime":
        if not isinstance(value, str) or not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value):
            raise ControlError(422, "Uhrzeit wie 08:00 erwartet")
        service, data = "set_datetime", {"entity_id": entity_id, "time": f"{value}:00"}
    elif domain == "input_select" and entity_id in _ids(cfg["entities"].get("alarm_zustand")):
        if value not in ALARM_SET:
            raise ControlError(422, "Dieser Zustand lässt sich nicht von Hand setzen")
        service, data = "select_option", {"entity_id": entity_id, "option": value}
    elif domain == "script":
        if value is not True:
            raise ControlError(422, "Skripte lassen sich nur starten")
        service, data = "turn_on", {"entity_id": entity_id}
    elif domain in ("select", "input_select"):
        if value not in spec["options"]:
            raise ControlError(422, "Unbekannte Auswahl")
        service, data = "select_option", {"entity_id": entity_id, "option": value}
    else:
        raise ControlError(422, "Nicht unterstützter Reglertyp")
    log.info("Steuerung: %s %s -> %s (vorher %s)", domain, entity_id, value, st.get("state"))
    try:
        await ha.call_service(domain, service, data)
    except Exception as exc:  # noqa: BLE001
        log.warning("Steuerung fehlgeschlagen: %s", exc)
        raise ControlError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True, "entity_id": entity_id, "value": value}
