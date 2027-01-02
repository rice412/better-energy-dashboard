"""Haus-Daten für die Startseite: Räume, Lichter, Rollos, Kontakte, Batterien und Personen.

Räume kommen aus den Bereichen von Home Assistant. Eine Entität gehört zu dem Bereich, den sie selbst hat,
sonst zu dem ihres Geräts. Alles mit dem Label "no-dboard" (an der Entität oder am Gerät) wird nie angezeigt
und nie geschaltet. Geschaltet werden können nur Lichter und Rollos, die hier in der Liste stehen.
"""
from __future__ import annotations

import asyncio
import gc
import logging
import re
import time
import unicodedata
from datetime import date, datetime, timedelta
from typing import Any

from . import alarm
from .ha import HAClient
from .states import ids_of

log = logging.getLogger("bed.home")

EXCLUDE_LABEL = "no_dboard"
REFRESH_S = 60
GATHER_S = 2
FULL_S = 1800   # zur Sicherheit auch ohne Meldung neu laden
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
        self.labels: dict[str, dict] = {}
        self.ready = False
        self._area: dict[str, str | None] = {}      # gemerkte Antworten von area_of und excluded, bis neu geladen wird
        self._excl: dict[str, bool] = {}
        self._dev: dict[str, list[str]] | None = None

    def load(self, areas: list, devices: list, entities: list, labels: list | None = None) -> None:
        self.areas = {a["area_id"]: a for a in areas if a.get("area_id")}
        self.devices = {d["id"]: d for d in devices if d.get("id")}
        self.entities = {e["entity_id"]: e for e in entities if e.get("entity_id")}
        if labels is not None:
            self.labels = {lb["label_id"]: lb for lb in labels if lb.get("label_id")}
        self.forget()
        self.ready = True

    def forget(self) -> None:
        self._area.clear()
        self._excl.clear()
        self._dev = None

    def of_device(self, device_id: str | None) -> list[str]:
        """Alle Entitäten eines Geräts. Aus einem Verzeichnis, statt jedes Mal die ganze Liste zu durchsuchen."""
        if self._dev is None:
            self._dev = {}
            for eid, ent in self.entities.items():
                if ent.get("device_id"):
                    self._dev.setdefault(ent["device_id"], []).append(eid)
        return self._dev.get(device_id or "", [])

    def area_of(self, entity_id: str) -> str | None:
        if entity_id not in self._area:
            self._area[entity_id] = self._find_area(entity_id)
        return self._area[entity_id]

    def excluded(self, entity_id: str) -> bool:
        if entity_id not in self._excl:
            self._excl[entity_id] = self._is_excluded(entity_id)
        return self._excl[entity_id]

    def _find_area(self, entity_id: str) -> str | None:
        ent = self.entities.get(entity_id)
        if not ent:
            return None
        if ent.get("area_id"):
            return ent["area_id"]
        dev = self.devices.get(ent.get("device_id") or "")
        return dev.get("area_id") if dev else None

    def _is_excluded(self, entity_id: str) -> bool:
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
    try:
        labels = await ha.command({"type": "config/label_registry/list"})
    except Exception as exc:  # noqa: BLE001
        log.warning("Labels nicht lesbar: %s", exc)
        labels = None
    reg.load(areas, devices, entities, labels)


# --- Labels einer Entität (Zahnrad im Popup) ----------------------------------------------

def _check_entity(states: dict, reg: Registry, eid: Any) -> dict:
    if not isinstance(eid, str) or eid not in states:
        raise HomeError(404, "Diese Entität gibt es nicht")
    if not reg.ready:
        raise HomeError(503, "Home Assistant ist noch nicht geladen")
    ent = reg.entities.get(eid)
    if ent is None:
        raise HomeError(409, "Diese Entität hat keine eindeutige ID. Home Assistant kann ihr keine Labels geben.")
    return ent


def entity_labels(states: dict, reg: Registry, eid: Any) -> dict:
    """Alle Labels aus Home Assistant, dazu die der Entität und die, die sie von ihrem Gerät erbt."""
    ent = _check_entity(states, reg, eid)
    dev = reg.devices.get(ent.get("device_id") or "") or {}
    return {
        "id": eid,
        "labels": sorted(({"id": k, "name": v.get("name") or k, "color": v.get("color") or "", "icon": v.get("icon") or "",
                           "description": v.get("description") or ""} for k, v in reg.labels.items()), key=lambda x: x["name"].lower()),
        "selected": [x for x in (ent.get("labels") or []) if x in reg.labels],
        "device": [x for x in (dev.get("labels") or []) if x in reg.labels],
        "exclude": EXCLUDE_LABEL,
    }


async def set_entity_labels(ha: HAClient, reg: Registry, eid: Any, labels: Any) -> dict:
    ent = _check_entity(ha.states, reg, eid)
    if not isinstance(labels, list) or not all(isinstance(x, str) for x in labels) or len(labels) > 100:
        raise HomeError(422, "Liste mit Labels erwartet")
    unknown = [x for x in labels if x not in reg.labels]
    if unknown:
        raise HomeError(422, f"Unbekanntes Label: {', '.join(unknown)}")
    keep = [x for x in (ent.get("labels") or []) if x not in reg.labels]   # Labels, die gerade nicht in der Liste stehen, nicht verlieren
    new = list(dict.fromkeys(keep + labels))
    res = await ha.command({"type": "config/entity_registry/update", "entity_id": eid, "labels": new})
    entry = (res or {}).get("entity_entry") if isinstance(res, dict) else None
    reg.entities[eid] = entry if isinstance(entry, dict) and entry.get("entity_id") == eid else {**ent, "labels": new}
    reg.forget()
    return entity_labels(ha.states, reg, eid)


async def _follow(ha: HAClient) -> asyncio.Queue | None:
    """Meldungen von Home Assistant, wenn sich Bereiche, Geräte, Entitäten oder Labels ändern. None, wenn das nicht geht."""
    q: asyncio.Queue = asyncio.Queue()
    try:
        for kind in ("area", "device", "entity", "label"):
            await ha.subscribe({"type": "subscribe_events", "event_type": f"{kind}_registry_updated"}, queue=q)
    except Exception as exc:  # noqa: BLE001
        log.info("Änderungen der Registry kommen nicht von allein, lade sie jede Minute: %s", exc)
        return None
    return q


async def run(ha: HAClient, reg: Registry) -> None:
    """Lädt die Registry, sobald Home Assistant verbunden ist, und danach nur noch, wenn sich darin etwas ändert.

    Die Listen sind bei ein paar tausend Entitäten mehrere MB groß, sie jede Minute zu holen war unnötige Arbeit."""
    q: asyncio.Queue | None = None
    while True:
        if ha.connected:
            try:
                if q is None:
                    q = await _follow(ha)   # vor dem Laden, damit dazwischen keine Änderung verloren geht
                first = not reg.ready
                await fetch(ha, reg)
                if first and reg.ready:
                    gc.collect()
                    gc.freeze()   # der große, bleibende Bestand muss bei der Speicherbereinigung nicht jedes Mal durchsucht werden
                ha.changed.set()   # sofort anzeigen, nicht erst bei der nächsten Zustandsänderung
            except Exception as exc:  # noqa: BLE001
                log.warning("Registry nicht lesbar: %s", exc)
                q = None
                await asyncio.sleep(5)
                continue
        if q is None:
            # Vor der ersten Registry zeigt die Startseite Beispieldaten: Verbindung deshalb eng abwarten
            await asyncio.sleep(REFRESH_S if reg.ready and ha.connected else 0.2)
            continue
        loaded = time.monotonic()
        try:
            event = await asyncio.wait_for(q.get(), FULL_S)
        except asyncio.TimeoutError:
            continue
        # Oft ändert sich vieles auf einmal (neues Gerät): kurz sammeln, und nie öfter als einmal je Minute laden
        if event is not None:
            await asyncio.sleep(max(GATHER_S, REFRESH_S - (time.monotonic() - loaded)))
        while event is not None and not q.empty():
            event = q.get_nowait()
        if event is None:   # Verbindung war weg: neu anmelden
            q = None


# Feste Temperatursensoren je Raum (Raum-Slug -> sensor). Ohne Eintrag zählt der Durchschnitt aller Temperatursensoren des Raums.
# In settings.yaml unter home.room_temp änderbar, ein leerer Eintrag schaltet den festen Sensor für den Raum ab.
ROOM_TEMP_DEFAULTS: dict[str, str] = {"wohnzimmer": "sensor.wohnzimmer_blu_ht_temperature"}


# Anzeigenamen und ausgeblendete Räume (Raum-Slug -> {name, hidden}). Die Slugs bleiben gleich, damit Layouts und Links weiter passen.
# In settings.yaml unter home.rooms änderbar; ein Eintrag dort ersetzt den Standard des Raums.
ROOM_DEFAULTS: dict[str, dict] = {
    "unklar": {"hidden": True},
    "wohnzimmer": {"name": "Wohnen"},
    "kinderzimmer": {"name": "Kind"},
    "schlafzimmer": {"name": "Schlafen"},
    "bastelraum": {"name": "Basteln"},
}


# Sensoren, die zwar „Temperatur“ heißen, aber nichts über die Raumluft sagen (Prozessor, Server, Ofen, Heizung …)
_NOT_AMBIENT = re.compile(r"cpu|radio|server|gateway|unraid|boiler|rauch|schacht|akku|batter|inverter|wechselricht|boost|gpu|ssd|nvme|disk|prozessor|vorlauf|rücklauf|ruecklauf|kessel|abgas|motor", re.I)


def _ambient(eid: str, st: dict, reg: Registry) -> bool:
    """Misst der Sensor die Raumluft? Diagnose-Entitäten und technische Temperaturen zählen nicht."""
    if (reg.entities.get(eid) or {}).get("entity_category"):
        return False
    return not _NOT_AMBIENT.search(f"{eid} {(st.get('attributes') or {}).get('friendly_name') or ''}")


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
    ids = list(ids_of(states, "person"))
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
    return {"diesel": price(conf.get("diesel")), "super": price(conf.get("super")), "fuel_place": conf.get("place") or "",
            "fuel_ids": {k: conf[k] for k in ("diesel", "super") if conf.get(k)}}


COLOR_MODES = {"hs", "rgb", "rgbw", "rgbww", "xy"}
DIM_MODES = COLOR_MODES | {"brightness", "color_temp", "white"}


def _light_extra(st: dict) -> dict:
    """Was das Licht-Popup braucht. Die Effektliste selbst kommt erst beim Öffnen (light_effects), sie ist bei WLED sehr lang."""
    a = st.get("attributes") or {}
    modes = set(a.get("supported_color_modes") or [])
    on = str(st.get("state")) == "on"
    bri = _num(a.get("brightness"))
    hs = a.get("hs_color")
    kmin, kmax = _num(a.get("min_color_temp_kelvin")), _num(a.get("max_color_temp_kelvin"))
    fx = a.get("effect_list") if isinstance(a.get("effect_list"), list) else []
    out = {
        "can": {"bri": bool(modes & DIM_MODES), "color": bool(modes & COLOR_MODES), "ct": "color_temp" in modes and bool(kmin and kmax), "fx": bool(fx)},
        "bri": round(bri / 255 * 100) if on and bri is not None else None,
        "changed": st.get("last_changed") or "",
    }
    if out["can"]["ct"]:
        out["ct"] = {"v": int(_num(a.get("color_temp_kelvin")) or 0) or None, "min": int(kmin), "max": int(kmax)}
    if out["can"]["color"]:
        out["hs"] = [round(float(hs[0])), round(float(hs[1]))] if on and isinstance(hs, (list, tuple)) and len(hs) == 2 else None
        out["mode"] = a.get("color_mode") or ""
    if fx:
        out["effect"] = a.get("effect") if a.get("effect") in fx else None
    return out


def _cover_extra(st: dict) -> dict:
    """Was das Rollo-Popup zusätzlich braucht: Fähigkeiten, Fahrtrichtung, letzte Änderung."""
    feat = int((st.get("attributes") or {}).get("supported_features") or 0)
    state = str(st.get("state"))
    return {
        "can": {"pos": bool(feat & 4), "stop": bool(feat & 8)},
        "moving": state if state in ("opening", "closing") else "",
        "changed": st.get("last_changed") or "",
    }


# --- Kameras ---------------------------------------------------------------------------------

CAM_FUNC_DOMAINS = ("switch", "light", "siren", "button", "select", "number", "binary_sensor", "sensor")
CAM_LOW = ("sub", "fluent", "standard", "ausgewogen", "balanced", "low", "niedrig")
CAM_HIGH = ("main", "clear", "hoch", "high", "hd")
# Klingeltaste einer Türklingel: Reolink nennt den Sensor "visitor" (deutsch "Besucher"). Nicht nach "klingel" im Namen
# suchen: das steht bei einer Klingel in jeder Entität des Geräts (Bewegung, Person …).
BELL_ENDS = ("_besucher", "_visitor", "_doorbell", "_ding", "_klingeltaste")


def _bell_sensor(funcs: list[str], reg: "Registry") -> str | None:
    for e in funcs:
        if not e.startswith("binary_sensor."):
            continue
        tk = str((reg.entities.get(e) or {}).get("translation_key") or "").lower()
        if tk in ("visitor", "doorbell") or e.endswith(BELL_ENDS):
            return e
    return None
CAM_STREAM = 2   # supported_features: Livestream


def _cameras(states: dict[str, dict], reg: Registry, slugs: dict[str, str]) -> list[dict]:
    """Eine Karte je Kamera-Gerät: niedrige Auflösung für die Karte, hohe fürs Popup, dazu alle Funktionen des Geräts."""
    groups: dict[str, list[str]] = {}
    for eid in ids_of(states, "camera"):
        st = states[eid]
        if reg.excluded(eid) or st.get("state") == "unavailable" or "snapshot" in eid:
            continue
        dev = (reg.entities.get(eid) or {}).get("device_id") or eid
        groups.setdefault(dev, []).append(eid)
    out = []
    for dev, cams in groups.items():
        cams.sort(key=lambda e: (not int((states[e].get("attributes") or {}).get("supported_features") or 0) & CAM_STREAM, e))
        low = next((e for e in cams if any(k in e.split(".", 1)[1] for k in CAM_LOW)), cams[0])
        high = next((e for e in cams if e != low and any(k in e.split(".", 1)[1] for k in CAM_HIGH)), None)
        d = reg.devices.get(dev) or {}
        name = d.get("name_by_user") or d.get("name") or (states[low].get("attributes") or {}).get("friendly_name") or low
        aid = reg.area_of(low)
        funcs = sorted(e for e in reg.of_device(dev) if dev in reg.devices
                       and e.split(".", 1)[0] in CAM_FUNC_DOMAINS and e in states and not reg.excluded(e))
        alarm = [e for e in funcs if e.startswith("binary_sensor.") and states[e].get("state") == "on"]
        bell = _bell_sensor(funcs, reg)
        out.append({"id": dev, "name": str(name), "room": slugs.get(aid, "") if aid else "", "stream": low, "hd": high,
                    "cams": cams, "entities": funcs, "alarm": alarm,
                    "bell": bell, "ringing": bool(bell and states[bell].get("state") == "on")})
    return sorted(out, key=lambda c: c["name"].lower())


def camera_info(states: dict[str, dict], reg: Registry, cfg: dict, cam_id: Any) -> dict:
    """Alles fürs Kamera-Popup: Streams und die Funktionen des Geräts mit Zustand und Angaben zur Bedienung."""
    home = build(states, reg, cfg)
    if home is None:
        raise HomeError(503, "Räume sind noch nicht geladen")
    cam = next((c for c in home["cameras"] if c["id"] == cam_id), None)
    if cam is None:
        raise HomeError(404, "Diese Kamera gibt es nicht")
    dev_name = str(cam["name"])
    ents = []
    for e in cam["entities"]:
        st = states[e]
        a = st.get("attributes") or {}
        nm = str(a.get("friendly_name") or e)
        short = nm[len(dev_name):].strip(" -:") if nm.lower().startswith(dev_name.lower()) and len(nm) > len(dev_name) else nm
        ents.append({"id": e, "domain": e.split(".", 1)[0], "name": short, "state": st.get("state"),
                     "category": (reg.entities.get(e) or {}).get("entity_category") or "", "device_class": a.get("device_class") or "",
                     "unit": a.get("unit_of_measurement") or "", "options": a.get("options") if isinstance(a.get("options"), list) else None,
                     "min": a.get("min"), "max": a.get("max"), "step": a.get("step"), "mode": a.get("mode")})
    return {**cam, "entities": ents}


def camera_entity_ok(states: dict[str, dict], reg: Registry, cfg: dict, eid: Any) -> bool:
    if not isinstance(eid, str):
        return False
    # Kamera auf einer eigenen Karte (display.cards), sofern nicht ausgeschlossen
    cards = ((cfg.get("display") or {}).get("cards") or {}).values()
    if eid.startswith("camera.") and eid in states and not reg.excluded(eid) and any(eid in (c.get("entities") or []) for c in cards if isinstance(c, dict)):
        return True
    home = build(states, reg, cfg)
    return bool(home) and any(eid in c["cams"] for c in home["cameras"])


def build(states: dict[str, dict], reg: Registry, cfg: dict, events: list[dict] | None = None) -> dict | None:
    """Nutzdaten für die Startseite. None, solange die Registry noch nicht geladen ist."""
    if not reg.ready:
        return None
    area_names = {aid: a.get("name") or aid for aid, a in reg.areas.items()}
    slugs = {aid: slugify(n) or slugify(aid) for aid, n in area_names.items()}
    low = int((cfg.get("home") or {}).get("battery_low", BATTERY_LOW))
    rooms: dict[str, dict] = {aid: {"slug": slugs[aid], "name": area_names[aid], "icon": room_icon(area_names[aid]), "temps": [], "hums": [], "temp_ids": [], "hum_ids": [], "lights": 0, "heating": False} for aid in reg.areas}
    lights, covers, contacts, batteries, automations = [], [], [], [], []

    for eid in ids_of(states, "light", "cover", "lock", "binary_sensor", "sensor", "climate", "automation"):
        st, domain = states[eid], eid.split(".", 1)[0]
        # Die meisten Sensoren (Leistung, Spannung, Zähler …) kommen hier nicht vor: gleich weiter
        if domain == "sensor" and (st.get("attributes") or {}).get("device_class") not in ("battery", "temperature", "humidity"):
            continue
        if reg.excluded(eid):
            continue
        aid = reg.area_of(eid)
        attrs = st.get("attributes") or {}
        state = str(st.get("state"))
        dc = attrs.get("device_class")
        room = slugs.get(aid) if aid else None
        aname = area_names.get(aid, "")

        if domain == "automation":
            # Automationen erscheinen in dem Raum, dem sie in Home Assistant zugeordnet sind
            if room:
                automations.append({"id": eid, "room": room, "name": _name(st, aname), "on": state == "on", "available": state in ("on", "off"),
                                    "last": attrs.get("last_triggered") or "", "running": (_num(attrs.get("current")) or 0) > 0})
            continue
        if domain == "light" and room and state != "unavailable":
            on = state == "on"
            lights.append({"id": eid, "room": room, "name": _name(st, aname), "on": on, **_light_extra(st)})
            rooms[aid]["lights"] += int(on)
        elif domain == "cover" and state != "unavailable" and isinstance(attrs.get("entity_id"), list):
            # Gruppen (z. B. „Alle Rollläden“, auch ohne Raum): eigene Zeile, zählen nicht doppelt in der Statistik
            pos = _num(attrs.get("current_position"))
            pos = pos if pos is not None else (0 if state == "closed" else 100)
            covers.append({"id": eid, "room": room or "", "name": str(attrs.get("friendly_name") or eid), "pos": int(pos), "group": True, "members": len(attrs["entity_id"]), "member_ids": list(attrs["entity_id"]), **_cover_extra(st)})
        elif domain == "cover" and room and state != "unavailable":
            if dc in COVER_SKIP:
                contacts.append({"id": eid, "room": room, "name": _name(st, aname), "type": "garage", "open": state != "closed"})
            else:
                pos = _num(attrs.get("current_position"))
                pos = pos if pos is not None else (0 if state == "closed" else 100)
                covers.append({"id": eid, "room": room, "name": _name(st, aname), "pos": int(pos), **_cover_extra(st)})
        elif domain == "lock" and room and state != "unavailable":
            contacts.append({"id": eid, "room": room, "name": _name(st, aname), "type": "lock", "open": state != "locked"})
        elif domain == "binary_sensor" and dc in CONTACT_CLASSES and room and state in ("on", "off"):
            kind = "door" if dc == "door" else "garage" if dc == "garage_door" else "window"
            contacts.append({"id": eid, "room": room, "name": _name(st, aname), "type": kind, "open": state == "on", "since": st.get("last_changed") or ""})
        elif domain == "binary_sensor" and dc == "battery" and room and state in ("on", "off"):
            batteries.append({"id": eid, "room": room, "name": _name(st, aname), "pct": 5 if state == "on" else 100})
        elif domain == "sensor" and dc == "battery" and room:
            pct = _num(state)
            if pct is not None:
                batteries.append({"id": eid, "room": room, "name": _name(st, aname), "pct": int(round(pct))})
        elif domain == "sensor" and dc == "temperature" and aid and _ambient(eid, st, reg):
            t = _num(state)
            if t is not None and -40 < t < 60 and attrs.get("unit_of_measurement") in ("°C", None):
                rooms[aid]["temps"].append(t)
                rooms[aid]["temp_ids"].append(eid)
        elif domain == "sensor" and dc == "humidity" and aid and _ambient(eid, st, reg):
            h = _num(state)
            if h is not None and 0 <= h <= 100:
                rooms[aid]["hums"].append(h)
                rooms[aid]["hum_ids"].append(eid)
        elif domain == "climate" and aid:
            t = _num(attrs.get("current_temperature"))
            if t is not None:
                rooms[aid]["temps"].append(t)
            # Heizt gerade: laut Regler (hvac_action) oder, wenn der keinen meldet, Heizbetrieb mit Soll über Ist
            soll = _num(attrs.get("temperature"))
            if attrs.get("hvac_action") == "heating" or (attrs.get("hvac_action") is None and state in ("heat", "auto") and soll is not None and t is not None and soll > t + 0.3):
                rooms[aid]["heating"] = True

    fixed = {**ROOM_TEMP_DEFAULTS, **((cfg.get("home") or {}).get("room_temp") or {})}
    room_cfg = {**ROOM_DEFAULTS, **((cfg.get("home") or {}).get("rooms") or {})}
    out_rooms = []
    for aid, r in rooms.items():
        rc = room_cfg.get(r["slug"]) or {}
        if rc.get("hidden"):
            continue
        if rc.get("name"):
            r["name"] = rc["name"]  # Symbol bleibt nach dem ursprünglichen Namen gewählt
        temps = r.pop("temps")
        r["temp"] = round(sum(temps) / len(temps), 1) if temps else None
        t_fix = _num((states.get(fixed.get(r["slug"]) or "") or {}).get("state"))
        if t_fix is not None and -40 < t_fix < 60:  # fester Sensor des Raums, sofern er gerade einen Wert liefert
            r["temp"] = round(t_fix, 1)
            r["temp_ids"] = [fixed[r["slug"]]]
        hums = r.pop("hums")
        r["hum"] = round(sum(hums) / len(hums)) if hums else None
        out_rooms.append(r)
    out_rooms.sort(key=lambda r: r["name"].lower())
    persons = _persons(states, cfg)
    return {
        "demo": False,
        "persons": persons,
        "alarm": alarm.block(states, reg, cfg, persons),
        "rooms": out_rooms,
        "lights": lights, "covers": covers, "contacts": contacts, "batteries": batteries, "automations": automations,
        "cameras": _cameras(states, reg, slugs),
        "battery_low": low,
        "school": _school(states, cfg),
        "info": _fuel(states, cfg),
        "calendar": events or [],
        "hints": (cfg.get("home") or {}).get("hints") or {},
        "reminders": (cfg.get("home") or {}).get("reminders") or [],
        "calendar_names": [str((states.get(c) or {}).get("attributes", {}).get("friendly_name") or c) for c in ((cfg.get("home") or {}).get("calendars") or [])],
        "map_tiles": (cfg.get("home") or {}).get("map_tiles") or "",
        "fireplace": _fireplace(states, cfg),
        "devices": _devices(states, reg, cfg, area_names, slugs),
        "gates": _gates(states, reg, slugs),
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


# --- Kamin (Pelletofen) im Wohnzimmer ---------------------------------------------------------
# Standardwerte für den Aduro H3 und die vorhandene Kaminsteuerung. In settings.yaml unter home.fireplace änderbar,
# ein leerer Eintrag blendet den jeweiligen Teil aus.
FIREPLACE_DEFAULTS: dict[str, str] = {
    "room": "wohnzimmer", "name": "Kamin",
    "power": "switch.aduro_h3_power", "state": "sensor.aduro_h3_state", "level": "number.aduro_h3_heat_level",
    "target": "number.aduro_h3_target_temperature", "temp": "sensor.aduro_h3_boiler_temp", "pellets": "sensor.aduro_h3_pellet_percentage",
    "smoke": "sensor.aduro_h3_smoke_temp", "power_kw": "sensor.aduro_h3_power_kw",
    "auto": "automation.wohnzimmer_kaminsteuerung", "start": "input_datetime.kamin_start", "end": "input_datetime.kamin_ende",
    "temp_on": "input_number.kamin_temp_ein", "temp_off": "input_number.kamin_temp_aus", "sensor": "sensor.wohnzimmer_blu_ht_temperature",
}
FIREPLACE_KEYS = frozenset(FIREPLACE_DEFAULTS)


def fireplace_cfg(cfg: dict) -> dict[str, str]:
    return {**FIREPLACE_DEFAULTS, **{k: v for k, v in ((cfg.get("home") or {}).get("fireplace") or {}).items() if k in FIREPLACE_KEYS}}


def _spec(st: dict | None) -> dict | None:
    """Wert und Grenzen eines number/input_number."""
    if not st:
        return None
    a = st.get("attributes") or {}
    v = _num(st.get("state"))
    if v is None:
        return None
    return {"v": v, "min": _num(a.get("min")) if _num(a.get("min")) is not None else 0, "max": _num(a.get("max")) if _num(a.get("max")) is not None else 100,
            "step": _num(a.get("step")) or 1}


def _fireplace(states: dict[str, dict], cfg: dict) -> dict | None:
    fp = fireplace_cfg(cfg)
    power = states.get(fp["power"])
    if not fp["power"] or power is None:
        return None
    g = lambda k: states.get(fp[k]) if fp[k] else None  # noqa: E731
    val = lambda k: _num((g(k) or {}).get("state"))  # noqa: E731
    st = g("state")
    ok = lambda x: x is not None and str(x.get("state")) not in ("unavailable", "unknown")  # noqa: E731
    clock = lambda k: str((g(k) or {}).get("state") or "")[:5] if ok(g(k)) else None  # noqa: E731
    temp = val("sensor") if val("sensor") is not None else val("temp")
    auto = g("auto")
    return {
        "room": fp["room"], "name": fp["name"] or "Kamin",
        "available": str(power.get("state")) != "unavailable",
        "on": str(power.get("state")) == "on",
        "state": (str(st.get("state")) if ok(st) else ""),
        "level": _spec(g("level")), "target": _spec(g("target")),
        "temp": temp, "pellets": val("pellets"), "smoke": val("smoke"), "power_kw": val("power_kw"),
        "ids": {k: fp[k] for k in ("sensor", "temp", "pellets", "smoke", "power_kw") if fp.get(k) and str(fp[k]).split(".", 1)[0] in ("sensor", "number", "input_number")},
        "auto": ({"on": str(auto.get("state")) == "on"} if ok(auto) else None),
        "start": clock("start"), "end": clock("end"),
        "temp_on": _spec(g("temp_on")), "temp_off": _spec(g("temp_off")),
    }


# --- Geräte im Raum (Fernseher, Lautsprecher, Schalter, Auswahlfelder, Zahlen, Szenen, Skripte, Thermostate) ----------------------
DEVICE_DOMAINS = ("media_player", "switch", "fan", "select", "number", "scene", "script", "climate")
MAX_DEVICES = 300
MEDIA_FEATURES = {"pause": 1, "vol_set": 4, "mute": 8, "prev": 16, "next": 32, "on": 128, "off": 256, "vol_step": 1024, "source": 2048, "play": 16384}


def _fireplace_ids(states: dict[str, dict], reg: Registry, cfg: dict) -> set[str]:
    """Alle Entitäten des Kamins (eingestellte Entitäten und alles auf demselben Gerät): sie haben ihre eigene Karte."""
    fp = fireplace_cfg(cfg)
    ids = {v for v in fp.values() if isinstance(v, str) and "." in v}
    dev = (reg.entities.get(fp["power"] or "") or {}).get("device_id")
    if dev:
        ids |= set(reg.of_device(dev))
    return ids


def _device(eid: str, st: dict, room: str, aname: str) -> dict | None:
    domain = eid.split(".", 1)[0]
    attrs = st.get("attributes") or {}
    state = str(st.get("state"))
    if state == "unavailable" or (state == "unknown" and domain not in ("scene", "script")):  # Szenen sind bis zur ersten Nutzung „unknown“
        return None
    base = {"id": eid, "room": room, "name": _name(st, aname), "kind": domain}
    if domain == "media_player":
        feats = int(_num(attrs.get("supported_features")) or 0)
        has = {k: bool(feats & bit) for k, bit in MEDIA_FEATURES.items()}
        vol = _num(attrs.get("volume_level"))
        sources = [str(x) for x in (attrs.get("source_list") or [])][:40] if isinstance(attrs.get("source_list"), list) else []
        title = " – ".join(str(attrs[k]) for k in ("media_artist", "media_title") if attrs.get(k))
        return {**base, "mirror": bool(attrs.get("mass_player_type")), "tv": attrs.get("device_class") == "tv", "on": state not in ("off", "standby"), "playing": state == "playing",
                "state": state, "title": title, "source": str(attrs.get("source") or ""), "sources": sources if has["source"] else [],
                "vol": None if vol is None else round(vol, 2), "muted": bool(attrs.get("is_volume_muted")),
                "can": {"power": has["on"] or has["off"], "step": has["vol_step"], "vol": has["vol_set"], "mute": has["mute"],
                        "play": has["play"] or has["pause"], "skip": has["prev"] and has["next"]}}
    if domain in ("switch", "fan"):
        return {**base, "on": state == "on"}
    if domain == "select":
        opts = attrs.get("options")
        if not isinstance(opts, list) or not opts:
            return None
        return {**base, "value": state, "options": [str(o) for o in opts][:60]}
    if domain == "number":
        v = _num(state)
        if v is None:
            return None
        lo, hi = _num(attrs.get("min")), _num(attrs.get("max"))
        return {**base, "v": v, "min": 0 if lo is None else lo, "max": 100 if hi is None else hi, "step": _num(attrs.get("step")) or 1,
                "unit": str(attrs.get("unit_of_measurement") or "")}
    if domain in ("scene", "script"):
        return base
    if domain == "climate":
        t = _num(attrs.get("temperature"))
        if t is None:
            return None
        lo, hi = _num(attrs.get("min_temp")), _num(attrs.get("max_temp"))
        return {**base, "v": t, "min": 5 if lo is None else lo, "max": 35 if hi is None else hi,
                "step": _num(attrs.get("target_temp_step")) or 0.5, "cur": _num(attrs.get("current_temperature")), "mode": state}
    return None


def _devices(states: dict[str, dict], reg: Registry, cfg: dict, area_names: dict[str, str], slugs: dict[str, str]) -> list[dict]:
    skip = _fireplace_ids(states, reg, cfg)
    out: list[dict] = []
    for eid in ids_of(states, *DEVICE_DOMAINS):
        st = states[eid]
        if eid in skip or reg.excluded(eid):
            continue
        ent = reg.entities.get(eid) or {}
        if ent.get("entity_category"):  # Konfiguration und Diagnose (Neustart, Firmware, Empfindlichkeit …) gehören nicht auf die Raumseite
            continue
        aid = reg.area_of(eid)
        if not aid or aid not in slugs:
            continue
        d = _device(eid, st, slugs[aid], area_names.get(aid, ""))
        if d:
            out.append(d)
        if len(out) >= MAX_DEVICES:
            break
    # Ein Fernseher taucht in HA oft mehrfach auf (Music-Assistant-Spiegel, Cast, zweite Integration). Gibt es im Raum einen echten
    # Fernseher (device_class tv), bleiben nur er und Geräte mit anderem Namen übrig.
    tvs: dict[str, set[str]] = {}
    for d in out:
        if d["kind"] == "media_player" and d["tv"]:
            tvs.setdefault(d["room"], set()).add(d["name"].lower())
    return [d for d in out if not (d["kind"] == "media_player" and not d["tv"] and d["room"] in tvs and (d["mirror"] or d["name"].lower() in tvs[d["room"]]))]


class HomeError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


async def act(ha: HAClient, reg: Registry, cfg: dict, op: str, ids: Any, value: Any = None) -> dict:
    """Lichter und Rollos schalten. Erlaubt sind nur Entitäten, die gerade in der Liste der Startseite stehen."""
    if not cfg["system"].get("control_enabled", True):
        raise HomeError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    if op not in ("toggle", "on", "off", "open", "close", "stop", "position", "brightness", "color_temp", "color", "effect", "trigger"):
        raise HomeError(422, "Unbekannte Aktion")
    if not isinstance(ids, list) or not ids or len(ids) > MAX_ACTION_IDS or not all(isinstance(i, str) for i in ids):
        raise HomeError(422, "Liste mit Entitäten erwartet")
    is_num = not isinstance(value, bool) and isinstance(value, (int, float))
    if op == "position" and not (is_num and 0 <= value <= 100):
        raise HomeError(422, "Position zwischen 0 und 100 erwartet")
    if op == "brightness" and not (is_num and 1 <= value <= 100):
        raise HomeError(422, "Helligkeit zwischen 1 und 100 erwartet")
    if op == "color_temp" and not is_num:
        raise HomeError(422, "Farbtemperatur in Kelvin erwartet")
    if op == "color" and not (isinstance(value, list) and len(value) == 2 and all(not isinstance(x, bool) and isinstance(x, (int, float)) for x in value)
                              and 0 <= value[0] <= 360 and 0 <= value[1] <= 100):
        raise HomeError(422, "Farbe als [Farbton 0–360, Sättigung 0–100] erwartet")
    if op == "effect" and not (isinstance(value, str) and 0 < len(value) <= 100):
        raise HomeError(422, "Effekt erwartet")
    home = build(ha.states, reg, cfg)
    if home is None:
        raise HomeError(503, "Räume sind noch nicht geladen")
    lights = {x["id"]: x for x in home["lights"]}
    covers = {x["id"]: x for x in home["covers"]}
    autos = {x["id"]: x for x in home["automations"]}
    calls: dict[tuple[str, str], list[str]] = {}
    extra: dict = {}
    for eid in dict.fromkeys(ids):
        lt = lights.get(eid)
        if lt and op in ("brightness", "color_temp", "color", "effect"):
            can = lt["can"]
            if op == "brightness" and can["bri"]:
                extra = {"brightness_pct": int(round(value))}
            elif op == "color_temp" and can["ct"] and lt["ct"]["min"] <= value <= lt["ct"]["max"]:
                extra = {"color_temp_kelvin": int(round(value))}
            elif op == "color" and can["color"]:
                extra = {"hs_color": [round(float(value[0]), 1), round(float(value[1]), 1)]}
            elif op == "effect" and can["fx"] and value in ((ha.states.get(eid) or {}).get("attributes") or {}).get("effect_list", []):
                extra = {"effect": value}
            else:
                raise HomeError(403, "Das kann dieses Licht nicht")
            calls.setdefault(("light", "turn_on"), []).append(eid)
        elif eid in autos and op in ("toggle", "on", "off") and autos[eid]["available"]:
            want_on = (not autos[eid]["on"]) if op == "toggle" else op == "on"
            calls.setdefault(("automation", "turn_on" if want_on else "turn_off"), []).append(eid)
        elif eid in autos and op == "trigger" and autos[eid]["available"]:
            calls.setdefault(("automation", "trigger"), []).append(eid)
        elif eid in lights and op in ("toggle", "on", "off"):
            want_on = (not lights[eid]["on"]) if op == "toggle" else op == "on"
            calls.setdefault(("light", "turn_on" if want_on else "turn_off"), []).append(eid)
        elif eid in covers and op in ("open", "close"):
            calls.setdefault(("cover", "open_cover" if op == "open" else "close_cover"), []).append(eid)
        elif eid in covers and op == "stop" and covers[eid]["can"]["stop"]:
            calls.setdefault(("cover", "stop_cover"), []).append(eid)
        elif eid in covers and op == "position" and covers[eid]["can"]["pos"]:
            calls.setdefault(("cover", "set_cover_position"), []).append(eid)
        else:
            raise HomeError(403, "Diese Entität ist nicht freigegeben")
    for (domain, service), entity_ids in calls.items():
        log.info("Haus: %s.%s %s", domain, service, ", ".join(entity_ids))
        try:
            data = {"entity_id": entity_ids}
            if service == "set_cover_position":
                data["position"] = int(round(value))
            data.update(extra if domain == "light" else {})
            if service == "trigger":
                data["skip_condition"] = True   # wie „Ausführen“ in Home Assistant: Aktionen sofort, ohne Bedingungen
            await ha.call_service(domain, service, data)
        except Exception as exc:  # noqa: BLE001
            log.warning("Schalten fehlgeschlagen: %s", exc)
            raise HomeError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True, "count": sum(len(v) for v in calls.values())}


def light_effects(states: dict[str, dict], reg: Registry, cfg: dict, eid: Any) -> list[str]:
    """Effekte eines Lichts für das Popup. Nur für Lichter aus der Liste der Startseite."""
    home = build(states, reg, cfg)
    if home is None:
        raise HomeError(503, "Räume sind noch nicht geladen")
    if not any(x["id"] == eid for x in home["lights"]):
        raise HomeError(403, "Dieses Licht ist nicht freigegeben")
    fx = ((states.get(eid) or {}).get("attributes") or {}).get("effect_list")
    return [str(x) for x in fx][:400] if isinstance(fx, list) else []


_CLOCK_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


# --- Tore (Garagentor, Hoftor): eigene Karte mit Animation ---------------------------------------
GATE_CLASSES = {"garage", "gate"}
GATE_EXTRAS = {"vent": "Lüften", "half": "Halb öffnen"}  # Tasten desselben Geräts, z. B. Hörmann-Bridge: ..._vent, ..._half
_GATE_STATES = {"open", "closed", "opening", "closing"}


def _gates(states: dict[str, dict], reg: Registry, slugs: dict[str, str]) -> list[dict]:
    out = []
    for eid in ids_of(states, "cover"):
        st = states[eid]
        attrs = st.get("attributes") or {}
        state = str(st.get("state"))
        if attrs.get("device_class") not in GATE_CLASSES or isinstance(attrs.get("entity_id"), list) or reg.excluded(eid):
            continue
        aid = reg.area_of(eid)
        feat = int(attrs.get("supported_features") or 0)
        pos = _num(attrs.get("current_position"))
        extras = []
        dev = (reg.entities.get(eid) or {}).get("device_id")
        if dev:
            for beid in reg.of_device(dev):
                if beid.startswith("button.") and not reg.excluded(beid) and (states.get(beid) or {}).get("state") not in (None, "unavailable"):
                    key = beid.rsplit("_", 1)[-1]
                    if key in GATE_EXTRAS:
                        extras.append({"op": key, "label": GATE_EXTRAS[key]})
        out.append({
            "id": eid, "room": slugs.get(aid, "") if aid else "", "name": str(attrs.get("friendly_name") or eid),
            "state": state if state in _GATE_STATES else "unknown", "available": state != "unavailable",
            "pos": None if pos is None else int(max(0, min(100, pos))),
            "can": {"stop": bool(feat & 8)},
            "extras": sorted(extras, key=lambda x: x["op"]),
        })
    return out


async def gate_act(ha: HAClient, reg: Registry, cfg: dict, eid: Any, op: Any) -> dict:
    """Tor bedienen. Erlaubt sind nur Tore aus der Liste der Seite und nur öffnen, schließen, stoppen sowie ihre Tasten (Lüften, Halb)."""
    if not cfg["system"].get("control_enabled", True):
        raise HomeError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    if not isinstance(eid, str) or not isinstance(op, str):
        raise HomeError(422, "Tor und Aktion erwartet")
    gates = {g["id"]: g for g in (build(ha.states, reg, cfg) or {}).get("gates", [])}
    g = gates.get(eid)
    if g is None:
        raise HomeError(403, "Dieses Tor ist nicht freigegeben")
    if not g["available"]:
        raise HomeError(409, "In Home Assistant gerade nicht verfügbar")
    if op in ("open", "close", "stop"):
        domain, service, data = "cover", {"open": "open_cover", "close": "close_cover", "stop": "stop_cover"}[op], {"entity_id": eid}
    elif op in GATE_EXTRAS and any(x["op"] == op for x in g["extras"]):
        dev = (reg.entities.get(eid) or {}).get("device_id")
        target = next((b for b in reg.of_device(dev) if b.startswith("button.") and b.rsplit("_", 1)[-1] == op), None)
        if not target:
            raise HomeError(403, "Diese Taste ist nicht freigegeben")
        domain, service, data = "button", "press", {"entity_id": target}
    else:
        raise HomeError(422, "Unbekannte Aktion")
    log.info("Tor: %s.%s %s", domain, service, data["entity_id"])
    try:
        await ha.call_service(domain, service, data)
    except Exception as exc:  # noqa: BLE001
        log.warning("Tor schalten fehlgeschlagen: %s", exc)
        raise HomeError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True}


async def fireplace_act(ha: HAClient, cfg: dict, key: str, value: Any) -> dict:
    """Kamin schalten und einstellen. Erlaubt sind nur die eingestellten Entitäten des Kamins, Zahlen nur innerhalb der Grenzen aus Home Assistant."""
    if not cfg["system"].get("control_enabled", True):
        raise HomeError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    fp = fireplace_cfg(cfg)
    eid = fp.get(key) if key in ("power", "auto", "level", "target", "temp_on", "temp_off", "start", "end") else None
    if not eid:
        raise HomeError(403, "Diese Einstellung ist nicht freigegeben")
    st = ha.states.get(eid)
    if st is None or str(st.get("state")) == "unavailable":
        raise HomeError(409, "In Home Assistant gerade nicht verfügbar")
    domain = eid.split(".", 1)[0]
    if key in ("power", "auto"):
        if not isinstance(value, bool):
            raise HomeError(422, "true oder false erwartet")
        service, data = ("turn_on" if value else "turn_off"), {"entity_id": eid}
    elif key in ("level", "target", "temp_on", "temp_off"):
        spec = _spec(st)
        if spec is None or domain not in ("number", "input_number"):
            raise HomeError(409, "Wert ist gerade nicht lesbar")
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value or abs(value) == float("inf"):
            raise HomeError(422, "Zahl erwartet")
        if not spec["min"] <= value <= spec["max"]:
            raise HomeError(422, f"Wert außerhalb von {spec['min']:g} bis {spec['max']:g}")
        value = round(round(value / spec["step"]) * spec["step"], 3)
        if key in ("temp_on", "temp_off"):
            other = _spec(ha.states.get(fp["temp_off" if key == "temp_on" else "temp_on"] or ""))
            if other and ((key == "temp_on" and value > other["v"]) or (key == "temp_off" and value < other["v"])):
                raise HomeError(422, "Einschalttemperatur muss unter der Ausschalttemperatur liegen")
        service, data = "set_value", {"entity_id": eid, "value": value}
    else:
        if domain != "input_datetime" or not isinstance(value, str) or not _CLOCK_RE.match(value):
            raise HomeError(422, "Uhrzeit HH:MM erwartet")
        service, data = "set_datetime", {"entity_id": eid, "time": f"{value}:00"}
    log.info("Kamin: %s %s -> %s", key, eid, value)
    try:
        await ha.call_service(domain, service, data)
    except Exception as exc:  # noqa: BLE001
        log.warning("Kamin schalten fehlgeschlagen: %s", exc)
        raise HomeError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True}


async def device_act(ha: HAClient, reg: Registry, cfg: dict, eid: Any, op: Any, value: Any) -> dict:
    """Ein Gerät im Raum bedienen. Erlaubt sind nur Geräte, die gerade in der Liste der Raumseiten stehen, und nur passende Aktionen."""
    if not cfg["system"].get("control_enabled", True):
        raise HomeError(403, "Steuerung ist in den Einstellungen ausgeschaltet")
    if not isinstance(eid, str) or not isinstance(op, str):
        raise HomeError(422, "Gerät und Aktion erwartet")
    home = build(ha.states, reg, cfg)
    if home is None:
        raise HomeError(503, "Räume sind noch nicht geladen")
    dev = next((d for d in home["devices"] if d["id"] == eid), None)
    if dev is None:
        raise HomeError(403, "Dieses Gerät ist nicht freigegeben")
    kind = dev["kind"]
    num_ok = isinstance(value, (int, float)) and not isinstance(value, bool) and value == value and abs(value) != float("inf")
    domain, service, data = kind, "", {"entity_id": eid}
    if kind in ("switch", "fan") and op == "power":
        if not isinstance(value, bool):
            raise HomeError(422, "true oder false erwartet")
        service = "turn_on" if value else "turn_off"
    elif kind == "media_player":
        can = dev["can"]
        if op == "power" and can["power"] and isinstance(value, bool):
            service = "turn_on" if value else "turn_off"
        elif op == "mute" and can["mute"] and isinstance(value, bool):
            service, data["is_volume_muted"] = "volume_mute", value
        elif op == "vol_step" and value in (-1, 1) and (can["step"] or can["vol"]):
            if can["step"]:
                service = "volume_up" if value > 0 else "volume_down"
            else:
                service, data["volume_level"] = "volume_set", round(min(1.0, max(0.0, (dev["vol"] or 0) + 0.05 * value)), 2)
        elif op == "source" and isinstance(value, str) and value in dev["sources"]:
            service, data["source"] = "select_source", value
        elif op == "play_pause" and can["play"]:
            service = "media_play_pause"
        elif op in ("next", "previous") and can["skip"]:
            service = "media_next_track" if op == "next" else "media_previous_track"
        else:
            raise HomeError(422, "Aktion für dieses Gerät nicht möglich")
    elif kind == "select" and op == "option":
        if not isinstance(value, str) or value not in dev["options"]:
            raise HomeError(422, "Unbekannte Auswahl")
        service, data["option"] = "select_option", value
    elif kind in ("number", "climate") and op == "value":
        if not num_ok:
            raise HomeError(422, "Zahl erwartet")
        if not dev["min"] <= value <= dev["max"]:
            raise HomeError(422, f"Wert außerhalb von {dev['min']:g} bis {dev['max']:g}")
        value = round(round(value / dev["step"]) * dev["step"], 3)
        if kind == "number":
            service, data["value"] = "set_value", value
        else:
            service, data["temperature"] = "set_temperature", value
    elif kind == "scene" and op == "run":
        service = "turn_on"
    elif kind == "script" and op == "run":
        service = "turn_on"
    else:
        raise HomeError(422, "Aktion für dieses Gerät nicht möglich")
    log.info("Gerät: %s.%s %s", domain, service, eid)
    try:
        await ha.call_service(domain, service, data)
    except Exception as exc:  # noqa: BLE001
        log.warning("Gerät schalten fehlgeschlagen: %s", exc)
        raise HomeError(502, "Home Assistant hat den Befehl nicht angenommen") from exc
    return {"ok": True}
