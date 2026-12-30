"""Alarmanlage: Zustand, überwachte Entitäten und Schalter für die Ansicht "Alarm".

Die Logik (scharf schalten, Melder auswerten, Alarm auslösen) läuft in Automationen von Home Assistant und damit auch,
wenn diese App nicht läuft. Was dazugehört, bestimmt dort das Label "Alarmanlage"; ein neuer Melder erscheint hier von
selbst. Anders als sonst zählt das Label "no-dboard" nicht: Wer überwacht wird, soll in dieser Ansicht auch stehen.
"""
from __future__ import annotations

from typing import Any

from .compute import _BAD, _ids, alarm_control_ids, control_spec, ALARM_CTL  # noqa: F401

LABEL = "alarmanlage"
LABEL_OUT = "alarmanlage_aussen"
CONTACTS = {"door", "window", "garage_door", "opening"}
MOTION = {"motion", "occupancy"}
UNWATCHED = {"opening"}     # für diese Klasse hat Home Assistant keinen Auslöser "geöffnet" über Labels
GONE = {"unavailable", "unknown", ""}


def _labels(reg: Any, eid: str) -> set[str]:
    ent = reg.entities.get(eid) or {}
    dev = reg.devices.get(ent.get("device_id") or "") or {}
    return set(ent.get("labels") or []) | set(dev.get("labels") or [])


def _kind(domain: str, dc: str) -> str | None:
    if domain == "binary_sensor":
        return "contact" if dc in CONTACTS else "motion" if dc in MOTION else "other"
    return {"cover": "contact", "lock": "lock", "siren": "siren", "camera": "camera", "light": "light"}.get(domain)


def _active(kind: str, domain: str, state: str) -> bool:
    if domain == "cover":
        return state != "closed"
    if kind == "lock":
        return state != "locked"
    return state == "on"


def _short(name: str, room: str) -> str:
    """Technische Anhängsel und den Raum vorn weglassen, der steht darunter."""
    for tail in (" Window", " Motion", " Door"):
        name = name.removesuffix(tail)
    if room and name.lower().startswith(room.lower() + " "):
        name = name[len(room) + 1:]
    return name.strip()


def block(states: dict[str, dict], reg: Any, cfg: dict, persons: list[dict]) -> dict | None:
    """Daten für Badge und Ansicht. None, wenn es die Alarmanlage in Home Assistant nicht gibt."""
    e = cfg.get("entities") or {}
    sid = next(iter(_ids(e.get("alarm_zustand"))), "")
    st = states.get(sid)
    if not st:
        return None
    ctl = {}
    for role, key in ALARM_CTL.items():
        for eid in _ids(e.get(key))[:1]:
            spec = control_spec(eid, states.get(eid))
            if spec:
                spec["upd"] = None
                ctl[role] = spec
    items, home_ids = [], set()
    for eid in sorted(states):
        domain = eid.split(".", 1)[0]
        if domain not in ("binary_sensor", "cover", "lock", "siren", "camera", "light", "person"):
            continue
        labels = _labels(reg, eid)
        if LABEL not in labels:
            continue
        if domain == "person":
            home_ids.add(eid)
            continue
        s = states[eid]
        attrs = s.get("attributes") or {}
        dc = str(attrs.get("device_class") or "")
        kind = _kind(domain, dc)
        if not kind:
            continue
        state = str(s.get("state") or "")
        room = str((reg.areas.get(reg.area_of(eid) or "") or {}).get("name") or "")
        # Sirenen melden vor dem ersten Einsatz "unknown", das ist kein Ausfall
        ok = state != "unavailable" if kind in ("siren", "camera") else state not in GONE
        items.append({"id": eid, "name": _short(str(attrs.get("friendly_name") or eid), room), "room": room, "kind": kind, "class": dc or domain,
                      "outside": LABEL_OUT in labels, "ok": ok, "on": ok and _active(kind, domain, state), "since": s.get("last_changed") or "",
                      "watched": kind in ("contact", "motion") and dc not in UNWATCHED})
    trig = str((states.get(next(iter(_ids(e.get("alarm_ausloeser"))), "")) or {}).get("state") or "")
    return {"id": sid, "state": str(st.get("state")), "since": st.get("last_changed") or "", "trigger": "" if trig.lower() in _BAD else trig,
            "ctl": ctl, "items": items, "persons": [p["entity_id"] for p in persons if p["entity_id"] in home_ids]}
