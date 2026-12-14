"""Haus-Daten für die Startseite: Räume, Lichter, Rollos, Kontakte, Batterien und Personen.

Räume kommen aus den Bereichen von Home Assistant. Eine Entität gehört zu dem Bereich, den sie selbst hat,
sonst zu dem ihres Geräts. Alles mit dem Label "no-dboard" (an der Entität oder am Gerät) wird nie angezeigt
und nie geschaltet. Geschaltet werden können nur Lichter und Rollos, die hier in der Liste stehen.
"""
from __future__ import annotations

import asyncio
import logging
import re
import unicodedata
from datetime import date, datetime, timedelta
from typing import Any

from .ha import HAClient

log = logging.getLogger("bed.home")

EXCLUDE_LABEL = "no_dboard"
REFRESH_S = 60
BATTERY_LOW = 20
COVER_SKIP = {"garage", "gate", "door"}  # Tore zählen als Kontakt (Sicherheit), nicht als Rollo
CONTACT_CLASSES = {"door", "window", "opening", "garage_door"}
PALETTE = ["#3DD68C", "#E86AB5", "#5AA9FF", "#F5B73B", "#9B7BFF", "#2EC4D6"]
MAX_ACTION_IDS = 200

_ICON_WORDS = (
    ("sofa", ("wohn", "living")), ("kitchen", ("küche", "kueche", "kitchen")), ("hanger", ("ankleide", "kleider")),
    ("tools", ("bastel", "werkstatt", "keller")), ("desk", ("büro", "buero", "arbeit", "office")),
    ("door", ("flur", "diele", "eingang")), ("car", ("garage", "carport")), ("tree", ("garten", "terrasse", "balkon")),
    ("bath", ("bad", "wc", "dusche")), ("washer", ("hwr", "wasch", "hauswirtschaft")), ("star", ("kind", "spiel")),
    ("bed", ("schlaf", "gäste", "gaeste")), ("house", ("vorgarten", "haus")), ("server", ("control", "server", "technik")),
)


def slugify(text: str) -> str:
    t = unicodedata.normalize("NFKD", text.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss"))
    return re.sub(r"[^a-z0-9]+", "-", t.encode("ascii", "ignore").decode()).strip("-")


def room_icon(name: str) -> str:
    low = name.lower()
    for icon, words in _ICON_WORDS:
        if any(w in low for w in words):
            return icon
    return "house"


class Registry:
    """Bereiche, Geräte, Entitäten und Labels aus Home Assistant. Wird regelmäßig neu geladen."""

    def __init__(self) -> None:
        self.areas: dict[str, dict] = {}
        self.devices: dict[str, dict] = {}
        self.entities: dict[str, dict] = {}
        self.ready = False

    def load(self, areas: list, devices: list, entities: list) -> None:
        self.areas = {a["area_id"]: a for a in areas if a.get("area_id")}
        self.devices = {d["id"]: d for d in devices if d.get("id")}
        self.entities = {e["entity_id"]: e for e in entities if e.get("entity_id")}
        self.ready = True

    def area_of(self, entity_id: str) -> str | None:
        ent = self.entities.get(entity_id)
        if not ent:
            return None
        if ent.get("area_id"):
            return ent["area_id"]
        dev = self.devices.get(ent.get("device_id") or "")
        return dev.get("area_id") if dev else None

    def excluded(self, entity_id: str) -> bool:
        ent = self.entities.get(entity_id)
        if not ent:
            return False
        if EXCLUDE_LABEL in (ent.get("labels") or []) or ent.get("hidden_by") or ent.get("disabled_by"):
            return True
        dev = self.devices.get(ent.get("device_id") or "")
        return bool(dev and EXCLUDE_LABEL in (dev.get("labels") or []))


async def fetch(ha: HAClient, reg: Registry) -> None:
    areas, devices, entities = await asyncio.gather(
        ha.command({"type": "config/area_registry/list"}),
        ha.command({"type": "config/device_registry/list"}),
        ha.command({"type": "config/entity_registry/list"}),
    )
    reg.load(areas, devices, entities)


async def run(ha: HAClient, reg: Registry) -> None:
    """Lädt die Registry beim Start und danach jede Minute."""
    while True:
        if ha.connected:
            try:
                await fetch(ha, reg)
            except Exception as exc:  # noqa: BLE001
                log.warning("Registry nicht lesbar: %s", exc)
        await asyncio.sleep(5 if not reg.ready else REFRESH_S)


def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def _name(st: dict, area_name: str) -> str:
    raw = str((st.get("attributes") or {}).get("friendly_name") or st["entity_id"])
    if area_name and raw.lower().startswith(area_name.lower() + " "):
        raw = raw[len(area_name) + 1:]
    return raw.strip() or st["entity_id"]


def _initials(name: str) -> str:
    parts = [p for p in re.split(r"[\s_-]+", name) if p]
    return ("".join(p[0] for p in parts[:3]) or "?").upper()


def _person_state(state: str) -> tuple[str, bool]:
    if state == "home":
        return "Zuhause", True
    if state in ("not_home", "unknown", "unavailable"):
        return "Unterwegs" if state == "not_home" else "unbekannt", False
    return state, False


def _persons(states: dict[str, dict], cfg: dict) -> list[dict]:
    own = (cfg.get("home") or {}).get("persons") or {}
    out = []
    ids = sorted(e for e in states if e.startswith("person."))
    order = [e for e in own if e in states] + [e for e in ids if e not in own]
    for i, eid in enumerate(order):
        st = states[eid]
        attrs = st.get("attributes") or {}
        name = str(attrs.get("friendly_name") or eid.split(".", 1)[1])
        text, home = _person_state(str(st.get("state")))
        mine = own.get(eid) or {}
        out.append({
            "id": slugify(eid.split(".", 1)[1]), "entity_id": eid, "name": name,
            "initials": mine.get("initials") or _initials(name), "state": text, "home": home,
            "color": mine.get("color") or PALETTE[i % len(PALETTE)], "place": text,
            "lat": _num(attrs.get("latitude")), "lon": _num(attrs.get("longitude")),
        })
    return out


_MONTHS = {m: i + 1 for i, m in enumerate(("januar", "februar", "märz", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "dezember"))}
_WEEKDAYS = ("Mo", "Di", "Mi", "Do", "Fr", "Sa", "So")


def _today() -> date:
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Europe/Berlin")).date()
    except Exception:  # noqa: BLE001  (keine Zeitzonendaten im Container)
        return datetime.now().date()


def _plan_date(text: Any) -> date | None:
    """'Montag · 14. Dezember 2026' -> date(2026, 12, 14)."""
    m = re.search(r"(\d{1,2})\.\s*([A-Za-zÄÖÜäöü]+)\s+(\d{4})", str(text or ""))
    if not m or m.group(2).lower() not in _MONTHS:
        return None
    try:
        return date(int(m.group(3)), _MONTHS[m.group(2).lower()], int(m.group(1)))
    except ValueError:
        return None


def _school(states: dict[str, dict], cfg: dict) -> dict | None:
    conf = (cfg.get("home") or {}).get("school") or {}
    st = states.get(conf.get("entity") or "")
    if not st:
        return None
    attrs = st.get("attributes") or {}
    items = attrs.get("vertretungen")
    items = items if isinstance(items, list) else []
    lst = []
    for it in items:
        if not isinstance(it, dict):
            continue
        room = str(it.get("raum") or "").strip()
        info = str(it.get("info") or "").strip()
        lst.append({"lesson": str(it.get("stunde") or "").strip(), "subject": str(it.get("fach") or "").strip() or "–",
                    "text": " · ".join(x for x in (info, f"Raum {room}" if room else "") if x)})
    d = _plan_date(attrs.get("plan_date"))
    today = _today()
    if d is None:
        label = "Plan"
    elif d == today:
        label = "Heute"
    elif d == today + timedelta(days=1):
        label = "Morgen"
    else:
        label = f"{_WEEKDAYS[d.weekday()]}, {d.day}.{d.month}."
    ch = states.get(conf.get("changed") or "")
    return {
        "who": conf.get("who") or "", "days": [{"label": label, "list": lst, "stale": bool(d and d < today)}],
        "messages": [], "changed": bool(ch and ch.get("state") == "on"),
        "can_ack": bool(conf.get("ack_script")), "updated": attrs.get("last_update"),
    }


def _fuel(states: dict[str, dict], cfg: dict) -> dict:
    conf = (cfg.get("home") or {}).get("fuel") or {}
    price = lambda eid: _num((states.get(eid or "") or {}).get("state"))  # noqa: E731
    return {"diesel": price(conf.get("diesel")), "super": price(conf.get("super")), "fuel_place": conf.get("place") or ""}


def build(states: dict[str, dict], reg: Registry, cfg: dict, events: list[dict] | None = None) -> dict | None:
    """Nutzdaten für die Startseite. None, solange die Registry noch nicht geladen ist."""
    if not reg.ready:
        return None
    area_names = {aid: a.get("name") or aid for aid, a in reg.areas.items()}
    slugs = {aid: slugify(n) or slugify(aid) for aid, n in area_names.items()}
    low = int((cfg.get("home") or {}).get("battery_low", BATTERY_LOW))
    rooms: dict[str, dict] = {aid: {"slug": slugs[aid], "name": area_names[aid], "icon": room_icon(area_names[aid]), "temps": [], "lights": 0} for aid in reg.areas}
    lights, covers, contacts, batteries = [], [], [], []

    for eid, st in sorted(states.items()):
        domain = eid.split(".", 1)[0]
        if domain not in ("light", "cover", "lock", "binary_sensor", "sensor", "climate"):
            continue
        if reg.excluded(eid):
            continue
        aid = reg.area_of(eid)
        attrs = st.get("attributes") or {}
        state = str(st.get("state"))
        dc = attrs.get("device_class")
        room = slugs.get(aid) if aid else None
        aname = area_names.get(aid, "")

        if domain == "light" and room and state != "unavailable":
            on = state == "on"
            lights.append({"id": eid, "room": room, "name": _name(st, aname), "on": on})
            rooms[aid]["lights"] += int(on)
        elif domain == "cover" and state != "unavailable" and isinstance(attrs.get("entity_id"), list):
            # Gruppen (z. B. „Alle Rollläden“, auch ohne Raum): eigene Zeile, zählen nicht doppelt in der Statistik
            pos = _num(attrs.get("current_position"))
            pos = pos if pos is not None else (0 if state == "closed" else 100)
            covers.append({"id": eid, "room": room or "", "name": str(attrs.get("friendly_name") or eid), "pos": int(pos), "group": True, "members": len(attrs["entity_id"])})
        elif domain == "cover" and room and state != "unavailable":
            if dc in COVER_SKIP:
                contacts.append({"id": eid, "room": room, "name": _name(st, aname), "type": "garage", "open": state != "closed"})
            else:
                pos = _num(attrs.get("current_position"))
                pos = pos if pos is not None else (0 if state == "closed" else 100)
                covers.append({"id": eid, "room": room, "name": _name(st, aname), "pos": int(pos)})
        elif domain == "lock" and room and state != "unavailable":
            contacts.append({"id": eid, "room": room, "name": _name(st, aname), "type": "lock", "open": state != "locked"})
        elif domain == "binary_sensor" and dc in CONTACT_CLASSES and room and state in ("on", "off"):
            kind = "door" if dc == "door" else "garage" if dc == "garage_door" else "window"
            contacts.append({"id": eid, "room": room, "name": _name(st, aname), "type": kind, "open": state == "on"})
        elif domain == "binary_sensor" and dc == "battery" and room and state in ("on", "off"):
            batteries.append({"id": eid, "room": room, "name": _name(st, aname), "pct": 5 if state == "on" else 100})
        elif domain == "sensor" and dc == "battery" and room:
            pct = _num(state)
            if pct is not None:
                batteries.append({"id": eid, "room": room, "name": _name(st, aname), "pct": int(round(pct))})
        elif domain == "sensor" and dc == "temperature" and aid:
            t = _num(state)
            if t is not None and -40 < t < 60 and attrs.get("unit_of_measurement") in ("°C", None):
                rooms[aid]["temps"].append(t)
        elif domain == "climate" and aid:
            t = _num(attrs.get("current_temperature"))
            if t is not None:
                rooms[aid]["temps"].append(t)

    out_rooms = []
    for aid, r in rooms.items():
        temps = r.pop("temps")
        r["temp"] = round(sum(temps) / len(temps), 1) if temps else None
        out_rooms.append(r)
    out_rooms.sort(key=lambda r: r["name"].lower())
    return {
        "demo": False,
        "persons": _persons(states, cfg),
        "rooms": out_rooms,
        "lights": lights, "covers": covers, "contacts": contacts, "batteries": batteries,
        "battery_low": low,
        "school": _school(states, cfg),
        "info": _fuel(states, cfg),
        "calendar": events or [],
        "calendar_names": [str((states.get(c) or {}).get("attributes", {}).get("friendly_name") or c) for c in ((cfg.get("home") or {}).get("calendars") or [])],
        "map_tiles": (cfg.get("home") or {}).get("map_tiles") or "",
        "counts": {
            "lights": sum(1 for x in lights if x["on"]),
            "covers": sum(1 for x in covers if x["pos"] > 0 and not x.get("group")),
            "unsafe": sum(1 for x in contacts if x["open"]),
            "batteries": sum(1 for x in batteries if x["pct"] <= low),
        },
    }


async def ack_school(ha: HAClient, cfg: dict) -> dict:
    """Änderungs-Hinweis der Schule quittieren: startet genau das eingestellte Skript, sonst nichts."""
    if not cfg["system"].get("control_enabled", True):
        raise HomeError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    script = ((cfg.get("home") or {}).get("school") or {}).get("ack_script") or ""
    if not script.startswith("script."):
        raise HomeError(403, "Kein Quittier-Skript eingestellt")
    log.info("Schule: Änderung quittiert (%s)", script)
    try:
        await ha.call_service("script", "turn_on", {"entity_id": script})
    except Exception as exc:  # noqa: BLE001
        raise HomeError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True}


class HomeError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


async def act(ha: HAClient, reg: Registry, cfg: dict, op: str, ids: Any) -> dict:
    """Lichter und Rollos schalten. Erlaubt sind nur Entitäten, die gerade in der Liste der Startseite stehen."""
    if not cfg["system"].get("control_enabled", True):
        raise HomeError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    if op not in ("toggle", "on", "off", "open", "close"):
        raise HomeError(422, "Unbekannte Aktion")
    if not isinstance(ids, list) or not ids or len(ids) > MAX_ACTION_IDS or not all(isinstance(i, str) for i in ids):
        raise HomeError(422, "Liste mit Entitäten erwartet")
    home = build(ha.states, reg, cfg)
    if home is None:
        raise HomeError(503, "Räume sind noch nicht geladen")
    lights = {x["id"]: x for x in home["lights"]}
    covers = {x["id"]: x for x in home["covers"]}
    calls: dict[tuple[str, str], list[str]] = {}
    for eid in dict.fromkeys(ids):
        if eid in lights and op in ("toggle", "on", "off"):
            want_on = (not lights[eid]["on"]) if op == "toggle" else op == "on"
            calls.setdefault(("light", "turn_on" if want_on else "turn_off"), []).append(eid)
        elif eid in covers and op in ("open", "close"):
            calls.setdefault(("cover", "open_cover" if op == "open" else "close_cover"), []).append(eid)
        else:
            raise HomeError(403, "Diese Entität ist nicht freigegeben")
    for (domain, service), entity_ids in calls.items():
        log.info("Haus: %s.%s %s", domain, service, ", ".join(entity_ids))
        try:
            await ha.call_service(domain, service, {"entity_id": entity_ids})
        except Exception as exc:  # noqa: BLE001
            log.warning("Schalten fehlgeschlagen: %s", exc)
            raise HomeError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True, "count": sum(len(v) for v in calls.values())}
