"""Termine aus Home-Assistant-Kalendern für die Startseite und die Kalenderseite.

Die Kalender stehen in settings.yaml unter home.calendars. Alle fünf Minuten wird ab Monatsanfang für etwa
zwei Monate geladen. Doppelte Termine (gleicher Titel am gleichen Tag in mehreren Kalendern) erscheinen einmal.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any

from .ha import HAClient

log = logging.getLogger("bed.agenda")

REFRESH_S = 300
DAYS_AHEAD = 62
MAX_EVENTS = 300
MAX_CALENDARS = 8


class Agenda:
    def __init__(self) -> None:
        self.events: list[dict] = []
        self.key = ""  # welche Kalender zuletzt geladen wurden

    def set(self, events: list[dict], key: str) -> None:
        self.events, self.key = events, key


def _day(v: Any) -> str:
    return str(v or "")[:10]


def normalize(raw: list[Any], cal: int) -> list[dict]:
    out = []
    for ev in raw if isinstance(raw, list) else []:
        if not isinstance(ev, dict):
            continue
        start, end = ev.get("start"), ev.get("end")
        if isinstance(start, dict):  # Format der Kalender-Dienste: {"date": ...} oder {"dateTime": ...}
            all_day, s, e = "date" in start, start.get("date") or start.get("dateTime"), (end or {}).get("date") or (end or {}).get("dateTime")
        else:  # Format der REST-Schnittstelle: Text, nur Datum = ganztägig
            s, e = start, end
            all_day = isinstance(s, str) and len(s) == 10
        title = str(ev.get("summary") or "").strip()
        if not s or not title:
            continue
        out.append({"title": title[:80], "start": str(s), "end": str(e or s), "all_day": bool(all_day), "cal": cal,
                    "place": str(ev.get("location") or "")[:60]})
    return out


def merge(lists: list[list[dict]]) -> list[dict]:
    seen: set[tuple[str, str]] = set()
    out = []
    for lst in lists:
        for ev in lst:
            k = (ev["title"].lower(), _day(ev["start"]))
            if k in seen:
                continue
            seen.add(k)
            out.append(ev)
    out.sort(key=lambda e: (_day(e["start"]), not e["all_day"], e["start"], e["title"].lower()))
    return out[:MAX_EVENTS]


async def fetch(ha: HAClient, calendars: list[str], today: date) -> list[dict]:
    start = datetime.combine(today.replace(day=1), datetime.min.time(), tzinfo=timezone.utc) - timedelta(days=1)
    end = datetime.combine(today, datetime.min.time(), tzinfo=timezone.utc) + timedelta(days=DAYS_AHEAD)
    params = {"start": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "end": end.strftime("%Y-%m-%dT%H:%M:%SZ")}

    async def one(i: int, eid: str) -> list[dict]:
        try:
            return normalize(await ha.rest_get(f"/calendars/{eid}", params), i)
        except Exception as exc:  # noqa: BLE001
            log.warning("Kalender %s nicht lesbar: %s", eid, exc)
            return []

    return merge(await asyncio.gather(*(one(i, e) for i, e in enumerate(calendars))))


async def run(ha: HAClient, agenda: Agenda, get_cfg, today) -> None:
    """Lädt die Termine beim Start, bei geänderter Einstellung und danach alle fünf Minuten."""
    waited = REFRESH_S
    while True:
        cals = list((get_cfg().get("home") or {}).get("calendars") or [])[:MAX_CALENDARS]
        key = ",".join(cals)
        if ha.connected and cals and (key != agenda.key or waited >= REFRESH_S):
            agenda.set(await fetch(ha, cals, today()), key)
            waited = 0
        elif not cals and agenda.key:
            agenda.set([], "")
        await asyncio.sleep(10)
        waited += 10
