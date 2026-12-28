"""Popup für jede Entität im Dashboard, angelehnt an den Dialog in Home Assistant.

Liefert Zustand und Attribute, die Aktivität (Logbuch) und führt erlaubte Aktionen aus. Erlaubt sind nur
Entitäten, die im Dashboard vorkommen (Räume, Listen, Energie-Einstellungen), und je Art nur passende Dienste
mit geprüften Werten.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from . import home
from .compute import _ids
from .ha import HAClient

# Art -> erlaubte Dienste
SERVICES: dict[str, set[str]] = {
    "switch": {"turn_on", "turn_off", "toggle"}, "input_boolean": {"turn_on", "turn_off", "toggle"},
    "light": {"turn_on", "turn_off", "toggle"}, "siren": {"turn_on", "turn_off"}, "humidifier": {"turn_on", "turn_off"},
    "fan": {"turn_on", "turn_off", "toggle", "set_percentage"},
    "automation": {"turn_on", "turn_off", "trigger"}, "script": {"turn_on", "turn_off"}, "scene": {"turn_on"},
    "button": {"press"}, "input_button": {"press"},
    "lock": {"lock", "unlock", "open"},
    "select": {"select_option"}, "input_select": {"select_option"},
    "number": {"set_value"}, "input_number": {"set_value"},
    "climate": {"turn_on", "turn_off", "set_temperature", "set_hvac_mode", "set_preset_mode"},
    "water_heater": {"set_temperature"},
    "media_player": {"turn_on", "turn_off", "media_play_pause", "media_next_track", "media_previous_track", "volume_set", "volume_mute", "select_source"},
    "cover": {"open_cover", "close_cover", "stop_cover", "set_cover_position"},
    "valve": {"open_valve", "close_valve"},
    "vacuum": {"start", "pause", "stop", "return_to_base"},
}
HIDE_ATTRS = {"friendly_name", "icon", "entity_picture", "supported_features", "entity_id", "attribution", "editable", "id"}
MAX_ATTR_LEN = 400


class EntityError(home.HomeError):
    pass


def _walk(obj: Any, states: dict, out: set) -> None:
    if isinstance(obj, str):
        if obj in states:
            out.add(obj)
    elif isinstance(obj, dict):
        for v in obj.values():
            _walk(v, states, out)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            _walk(v, states, out)


def allowed_ids(states: dict, reg: home.Registry, cfg: dict) -> set[str]:
    """Alle Entitäten, die das Dashboard zeigt: was in den Raum- und Listendaten steckt plus die Energie-Einstellungen."""
    out: set[str] = set()
    data = home.build(states, reg, cfg)
    if data is not None:
        _walk(data, states, out)
    for spec in (cfg.get("entities") or {}).values():
        out.update(i for i in _ids(spec) if i in states)
    out.update(e for e in custom_ids(cfg) if e in states)   # was der Benutzer auf eigene Karten gelegt hat
    return {e for e in out if not reg.excluded(e)}


def custom_ids(cfg: dict) -> set[str]:
    """Entitäten aller eigenen Karten (display.cards), auch die aus Bedingungen."""
    cards = [c for c in ((cfg.get("display") or {}).get("cards") or {}).values() if isinstance(c, dict)]
    ids = {e for c in cards for e in c.get("entities") or []}
    ids |= {k.get("e") for c in cards for k in (c.get("opts") or {}).get("cond") or [] if isinstance(k, dict) and k.get("e")}
    return ids


async def picture(ha: HAClient, reg: home.Registry, cfg: dict, eid: Any) -> tuple[bytes, str]:
    """Bild einer Entität (Cover eines Medienplayers), über Home Assistant geholt. Nur freigegebene, nur HA-eigene Pfade."""
    st = _check(ha.states, reg, cfg, eid)
    pic = (st.get("attributes") or {}).get("entity_picture")
    if not isinstance(pic, str) or not pic.startswith("/api/"):
        raise EntityError(404, "Kein Bild")
    import aiohttp
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=15)) as sess:
        async with sess.get(ha.rest_url[: -len("/api")] + pic if ha.rest_url.endswith("/api") else ha.rest_url + pic[4:],
                            headers={"Authorization": f"Bearer {ha.token}"}) as resp:
            if resp.status != 200:
                raise EntityError(502, "Bild nicht erreichbar")
            ctype = resp.headers.get("Content-Type", "image/jpeg")
            if not ctype.startswith("image/"):
                raise EntityError(502, "Kein Bild")
            return await resp.read(), ctype


_fc_cache: dict[tuple, tuple[float, Any]] = {}


async def forecast(ha: HAClient, reg: home.Registry, cfg: dict, eid: Any, kind: str) -> dict:
    """Wettervorhersage (weather.get_forecasts), 10 Minuten zwischengespeichert."""
    import time
    if kind not in ("daily", "hourly"):
        raise EntityError(422, "daily oder hourly")
    _check(ha.states, reg, cfg, eid)
    if not str(eid).startswith("weather."):
        raise EntityError(422, "Keine Wetter-Entität")
    hit = _fc_cache.get((eid, kind))
    if hit and time.time() - hit[0] < 600:
        return hit[1]
    res = await ha.call_service("weather", "get_forecasts", {"entity_id": eid, "type": kind}, return_response=True)
    fc = (((res or {}).get("response") or {}).get(eid) or {}).get("forecast") or []
    out = {"forecast": [{k: _safe(f.get(k)) for k in ("datetime", "condition", "temperature", "templow", "precipitation", "precipitation_probability", "wind_speed") if k in f} for f in fc[:24] if isinstance(f, dict)]}
    _fc_cache[(eid, kind)] = (time.time(), out)
    return out


# Attribute, die eigene Karten zum Zeichnen brauchen (der Rest bleibt fürs Popup im Abruf von /api/entity)
CUSTOM_ATTRS = ("friendly_name", "unit_of_measurement", "device_class", "current_position", "brightness", "hvac_action",
                "temperature", "current_temperature", "hvac_mode", "media_title", "percentage", "options", "min", "max", "step",
                "supported_features", "state_class", "battery_level",
                # Thermostat, Medienplayer, Wetter
                "min_temp", "max_temp", "target_temp_step", "hvac_modes", "preset_mode", "media_artist", "media_album_name",
                "volume_level", "is_volume_muted", "source", "entity_picture", "humidity", "wind_speed", "wind_speed_unit",
                "temperature_unit", "pressure", "precipitation_unit")


def custom_states(states: dict, reg: home.Registry, cfg: dict) -> dict[str, dict]:
    """Zustände der Entitäten auf eigenen Karten, für den laufenden Stand an die Oberfläche. Ausgeschlossene fehlen."""
    out: dict[str, dict] = {}
    for e in sorted(custom_ids(cfg)):
        st = states.get(e)
        if not st or reg.excluded(e):
            continue
        a = st.get("attributes") or {}
        out[e] = {"s": st.get("state"), "a": {k: _safe(a[k]) for k in CUSTOM_ATTRS if k in a}, "t": st.get("last_changed") or ""}
    return out


def all_entities(states: dict, reg: home.Registry) -> list[dict]:
    """Alle Entitäten für die Auswahl in eigenen Karten: Bezeichner, Name, Art, Bereich, Zustand. Ohne ausgeschlossene."""
    areas = {aid: (a.get("name") or aid) for aid, a in reg.areas.items()}
    out = []
    for e, st in states.items():
        if reg.excluded(e) or "." not in e:
            continue
        a = st.get("attributes") or {}
        aid = reg.area_of(e)
        out.append({"id": e, "name": str(a.get("friendly_name") or e)[:80], "domain": e.split(".", 1)[0], "area": areas.get(aid, "") if aid else "",
                    "state": str(st.get("state"))[:40], "unit": str(a.get("unit_of_measurement") or "")[:12], "dc": str(a.get("device_class") or "")[:24]})
    return sorted(out, key=lambda x: (x["domain"], x["name"].lower()))


def _check(states: dict, reg: home.Registry, cfg: dict, eid: Any) -> dict:
    if not isinstance(eid, str) or eid not in states:
        raise EntityError(404, "Diese Entität gibt es nicht")
    if not reg.ready:
        raise EntityError(503, "Home Assistant ist noch nicht geladen")
    if eid not in allowed_ids(states, reg, cfg):
        raise EntityError(403, "Diese Entität ist im Dashboard nicht freigegeben")
    return states[eid]


def _safe(v: Any, depth: int = 0) -> Any:
    """Attributwerte so kürzen, dass sie sicher und lesbar als JSON rausgehen."""
    if isinstance(v, (bool, int, float)) or v is None:
        return v
    if isinstance(v, str):
        return v[:MAX_ATTR_LEN]
    if isinstance(v, (list, tuple)) and depth < 2:
        return [_safe(x, depth + 1) for x in list(v)[:50]]
    if isinstance(v, dict) and depth < 2:
        return {str(k): _safe(x, depth + 1) for k, x in list(v.items())[:50]}
    return str(v)[:MAX_ATTR_LEN]


def info(states: dict, reg: home.Registry, cfg: dict, eid: Any) -> dict:
    st = _check(states, reg, cfg, eid)
    attrs = st.get("attributes") or {}
    area = reg.area_of(eid)
    return {
        "id": eid, "domain": eid.split(".", 1)[0], "state": st.get("state"),
        "name": str(attrs.get("friendly_name") or eid), "area": (reg.areas.get(area) or {}).get("name", "") if area else "",
        "features": int(attrs.get("supported_features") or 0), "last_changed": st.get("last_changed"), "last_updated": st.get("last_updated"),
        "attributes": {k: _safe(v) for k, v in attrs.items() if k not in HIDE_ATTRS},
        "services": sorted(SERVICES.get(eid.split(".", 1)[0], set())),
    }


async def logbook(ha: HAClient, reg: home.Registry, cfg: dict, eid: Any, hours: int = 24) -> list[dict]:
    """Aktivität der letzten Stunden wie im Dialog von Home Assistant, neueste zuerst."""
    _check(ha.states, reg, cfg, eid)
    end = datetime.now(timezone.utc)
    rows = await ha.command({"type": "logbook/get_events", "start_time": (end - timedelta(hours=hours)).isoformat(),
                             "end_time": end.isoformat(), "entity_ids": [eid]}) or []
    out = []
    for r in rows[-60:]:
        when = r.get("when")
        out.append({"when": when * 1000 if isinstance(when, (int, float)) else when, "state": r.get("state"), "message": r.get("message"),
                    "by": r.get("context_entity_id_name") or r.get("context_name") or r.get("context_user_id") and "Benutzer" or "",
                    "via": r.get("context_event_type") or ("" if not r.get("context_domain") else f"{r.get('context_domain')}.{r.get('context_service')}")})
    return list(reversed(out))


def _num(v: Any) -> float | None:
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float("inf") else None


async def action(ha: HAClient, reg: home.Registry, cfg: dict, eid: Any, service: Any, value: Any = None) -> dict:
    if not cfg["system"].get("control_enabled", True):
        raise EntityError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    st = _check(ha.states, reg, cfg, eid)
    domain = eid.split(".", 1)[0]
    if service not in SERVICES.get(domain, set()):
        raise EntityError(422, "Diese Aktion ist für diese Entität nicht möglich")
    a = st.get("attributes") or {}
    data: dict[str, Any] = {"entity_id": eid}
    v = _num(value)

    def need_range(lo: Any, hi: Any, label: str) -> None:
        if v is None:
            raise EntityError(422, f"{label}: Zahl erwartet")
        lo_, hi_ = _num(lo), _num(hi)
        if (lo_ is not None and v < lo_) or (hi_ is not None and v > hi_):
            raise EntityError(422, f"{label} außerhalb von {lo} bis {hi}")

    def need_in(options: Any, label: str) -> None:
        if not isinstance(value, str) or not isinstance(options, list) or value not in options:
            raise EntityError(422, f"Unbekannte {label}")

    if service == "set_value":
        need_range(a.get("min"), a.get("max"), "Wert")
        data["value"] = v
    elif service == "select_option":
        need_in(a.get("options"), "Auswahl")
        data["option"] = value
    elif service == "set_temperature":
        need_range(a.get("min_temp"), a.get("max_temp"), "Temperatur")
        data["temperature"] = v
    elif service == "set_hvac_mode":
        need_in(a.get("hvac_modes"), "Betriebsart")
        data["hvac_mode"] = value
    elif service == "set_preset_mode":
        need_in(a.get("preset_modes"), "Voreinstellung")
        data["preset_mode"] = value
    elif service == "select_source":
        need_in(a.get("source_list"), "Quelle")
        data["source"] = value
    elif service == "volume_set":
        need_range(0, 1, "Lautstärke")
        data["volume_level"] = v
    elif service == "volume_mute":
        if not isinstance(value, bool):
            raise EntityError(422, "true oder false erwartet")
        data["is_volume_muted"] = value
    elif service in ("set_percentage", "set_cover_position"):
        need_range(0, 100, "Prozent")
        data["percentage" if service == "set_percentage" else "position"] = int(round(v))
    elif service == "trigger":
        data["skip_condition"] = True   # wie „Ausführen“ in Home Assistant
    elif service == "turn_on" and domain == "light" and value is not None:
        need_range(1, 100, "Helligkeit")   # Helligkeitsschieber eigener Karten
        data["brightness_pct"] = int(round(v))
    await ha.call_service(domain, service, data)
    return {"ok": True}
