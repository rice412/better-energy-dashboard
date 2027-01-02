"""Monats- und Jahresstatistik aus der Langzeitstatistik von Home Assistant (recorder, period=month, change).

Gelesen werden die Tageszähler aus den Einstellungen (Netzbezug, Einspeisung, PV, Hausverbrauch, Kosten). Home Assistant
führt für sie eine fortlaufende Summe, auch wenn der Sensor täglich auf null springt; "change" je Monat ist deshalb
die Menge in diesem Monat. Daraus: Autarkie (Anteil des Verbrauchs, der nicht aus dem Netz kam) und Eigenverbrauch
(Anteil der PV-Erzeugung, der im Haus blieb).

Ausnahme Kosten: Tibber meldet den Tageszähler der Kosten ohne Angabe, wann er zurückgesetzt wurde. Home Assistant hält den
Sprung auf null um Mitternacht dann für eine Gutschrift, und "change" über einen Monat ist ungefähr null. Deshalb werden
hier die Endstände der einzelnen Tage addiert. Dasselbe gilt für Netzbezug und Einspeisung, wenn "change" negativ ist.
"""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from .compute import _ids, number
from .ha import HAClient

log = logging.getLogger("bed.stats")

DAILY = ("imp", "exp", "cost")   # dafür werden auch die Endstände der Tage gelesen
CACHE_S = 3600   # Monatswerte ändern sich langsam; eine Stunde reicht
KEYS = {"imp": "grid_import_today", "exp": "grid_export_today", "pv": "pv_energy_today", "house": "house_energy_today", "cost": "cost_today"}
_cache: dict = {"at": 0.0, "key": None, "data": None}
_tz: dict = {"tz": None}


class StatsError(Exception):
    def __init__(self, status: int, msg: str):
        super().__init__(msg)
        self.status = status


async def _timezone(ha: HAClient):
    if _tz["tz"] is None:
        try:
            _tz["tz"] = ZoneInfo((await ha.rest_get("/config"))["time_zone"])
        except Exception:  # noqa: BLE001 - ohne Zeitzone von HA: die des Servers
            _tz["tz"] = datetime.now().astimezone().tzinfo or timezone.utc
    return _tz["tz"]


def _r(v: float | None, d: int = 1) -> float | None:
    return None if v is None else round(v, d)


def summarize(m: dict) -> dict:
    """Kennzahlen eines Monats oder Jahres aus den Mengen (kWh, €)."""
    imp, exp, pv, house, cost = (m.get(k) for k in ("imp", "exp", "pv", "house", "cost"))
    # Ohne eigenen Zähler für den Hausverbrauch: aus Erzeugung und Netz (Batterieverluste bleiben unberücksichtigt)
    if house is None and pv is not None and imp is not None:
        house = max(0.0, pv + imp - (exp or 0))
    autarky = max(0.0, min(100.0, (1 - imp / house) * 100)) if (house and imp is not None) else None
    self_use = max(0.0, min(100.0, (1 - (exp or 0) / pv) * 100)) if pv else None
    return {"imp": _r(imp), "exp": _r(exp), "pv": _r(pv), "house": _r(house), "cost": _r(cost, 2),
            "autarky": _r(autarky, 0), "self_use": _r(self_use, 0)}


def _when(st, tz) -> datetime:
    return datetime.fromtimestamp(st / 1000, tz) if isinstance(st, (int, float)) else datetime.fromisoformat(str(st)).astimezone(tz)


def day_values(rows: list[dict] | None, tz) -> dict[date, float]:
    """Endstand eines Tageszählers je Tag."""
    return {_when(r["start"], tz).date(): float(r["state"]) for r in rows or [] if isinstance(r.get("state"), (int, float))}


def _month_sums(days: dict[date, float]) -> dict[str, float]:
    out: dict[str, float] = {}
    for d, v in days.items():
        k = f"{d.year:04d}-{d.month:02d}"
        out[k] = out.get(k, 0.0) + v
    return out


def months_from(raw: dict, ids: dict[str, list[str]], tz, daily: dict[str, dict[date, float]] | None = None) -> list[dict]:
    """Rohdaten (statistic_id -> Zeilen) zu Monaten zusammenfassen; mehrere Sensoren je Größe werden addiert.
    daily: Endstände je Tag (statistic_id -> Tag -> Wert), für Kosten und für unbrauchbare Monatswerte."""
    months: dict[str, dict] = {}
    for key, sids in ids.items():
        for sid in sids:
            sums = _month_sums((daily or {}).get(sid) or {})
            if key == "cost" and sums:
                for name, v in sums.items():
                    m = months.setdefault(name, {})
                    m[key] = (m.get(key) or 0.0) + v
                continue
            for row in raw.get(sid) or []:
                ch = row.get("change")
                if not isinstance(ch, (int, float)):
                    continue
                when = _when(row.get("start"), tz)
                name = f"{when.year:04d}-{when.month:02d}"
                v = float(ch) if ch >= 0 else sums.get(name, 0.0)
                m = months.setdefault(name, {})
                m[key] = (m.get(key) or 0.0) + max(0.0, v)
    return [{"month": k, **summarize(v)} for k, v in sorted(months.items())]


def year_sum(months: list[dict], year: int, upto_month: int | None = None) -> dict:
    """Summe eines Jahres; mit upto_month nur bis einschließlich dieses Monats (fairer Vergleich mit dem laufenden Jahr)."""
    tot: dict[str, float] = {}
    for m in months:
        y, mo = (int(x) for x in m["month"].split("-"))
        if y != year or (upto_month and mo > upto_month):
            continue
        for k in KEYS:
            if m.get(k) is not None:
                tot[k] = tot.get(k, 0.0) + m[k]
    return summarize(tot) if tot else {}


async def _read_days(ha: HAClient, sids: list[str], start: datetime, end: datetime, tz) -> dict[str, dict[date, float]]:
    raw = await ha.command({"type": "recorder/statistics_during_period", "start_time": start.isoformat(), "end_time": end.isoformat(),
                            "statistic_ids": sids, "period": "day", "types": ["state"]}, timeout=30) or {}
    return {sid: day_values(raw.get(sid), tz) for sid in sids}


class MonthCost:
    """Stromkosten des laufenden Monats: abgeschlossene Tage aus der Statistik plus der aktuelle Stand von heute."""

    EVERY_S = 600
    SETTLE_S = 180   # so lange nach Mitternacht warten, bis der Zähler auf null steht und der letzte Tag gespeichert ist

    def __init__(self, ha: HAClient, settings):
        self.ha, self.settings = ha, settings
        self.day: date | None = None
        self.sids: list[str] = []
        self.past = self.today = 0.0
        self.tz = None
        self.last: float | None = None

    async def refresh(self) -> None:
        sids = [i for i in _ids(self.settings.get()["entities"].get("cost_today")) if i.startswith("sensor.")]
        tz = await _timezone(self.ha)
        now = datetime.now(tz)
        first = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        days = await _read_days(self.ha, sids, first, now, tz) if sids else {}
        today = now.date()
        self.past = sum(v for d in days.values() for k, v in d.items() if first.date() <= k < today)
        self.today = sum(d.get(today, 0.0) for d in days.values())
        self.sids, self.tz, self.day = sids, tz, today

    def value(self, now: datetime | None = None) -> float | None:
        if not self.sids or self.day is None:
            return None
        # Kurz nach Mitternacht passt "heute" nicht zu den gespeicherten Tagen: bis zum Nachrechnen bleibt der letzte Wert stehen
        if (now or datetime.now(self.tz)).date() != self.day:
            return self.last
        live = [v for s in self.sids if (v := number(self.ha.states, s)) is not None]
        self.last = round(self.past + (sum(live) if live else self.today), 2)
        return self.last

    async def run(self) -> None:
        while True:
            wait = 30
            try:
                if self.ha.connected:
                    now = datetime.now(await _timezone(self.ha))
                    if now.hour or now.minute * 60 + now.second >= self.SETTLE_S:
                        await self.refresh()
                        self.ha.changed.set()
                        # Nicht über Mitternacht hinaus schlafen, sonst bleibt der Wert von gestern zu lange stehen
                        left = 86400 - (now.hour * 3600 + now.minute * 60 + now.second)
                        wait = min(self.EVERY_S, left + self.SETTLE_S)
                else:
                    wait = 3   # beim Start: gleich nach dem Verbinden rechnen
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                log.warning("Monatskosten: %s", str(exc)[:200] or type(exc).__name__)
            await asyncio.sleep(wait)


async def stats(ha: HAClient, cfg: dict) -> dict:
    ent = cfg["entities"]
    ids = {k: [i for i in _ids(ent.get(v)) if i.startswith("sensor.")] for k, v in KEYS.items()}
    if not any(ids.values()):
        raise StatsError(404, "Keine Energiezähler eingestellt")
    key = tuple(sorted((k, tuple(v)) for k, v in ids.items()))
    if _cache["data"] and _cache["key"] == key and time.time() - _cache["at"] < CACHE_S:
        return _cache["data"]
    tz = await _timezone(ha)
    now = datetime.now(tz)
    start = datetime(now.year - 1, 1, 1, tzinfo=tz)   # Vorjahr komplett, für den Vergleich
    all_ids = sorted({i for v in ids.values() for i in v})
    try:
        raw = await ha.command({"type": "recorder/statistics_during_period", "start_time": start.isoformat(), "end_time": now.isoformat(),
                                "statistic_ids": all_ids, "period": "month", "types": ["change"]}, timeout=30) or {}
        day_ids = sorted({i for k in DAILY for i in ids[k]})
        daily = await _read_days(ha, day_ids, start, now, tz) if day_ids else {}
    except Exception as exc:  # noqa: BLE001
        raise StatsError(502, f"Statistik von Home Assistant nicht lesbar: {exc}") from exc
    for sid in ids["cost"]:   # heute zählt der aktuelle Stand, die Statistik hinkt bis zu einer Stunde hinterher
        live = number(ha.states, sid)
        if live is not None:
            daily.setdefault(sid, {})[now.date()] = live
    months = months_from(raw, ids, tz, daily)
    data = {
        "months": months,
        "year": now.year, "month": now.month,
        "this_year": year_sum(months, now.year),
        "last_year_same": year_sum(months, now.year - 1, now.month),   # Vorjahr bis zum gleichen Monat
        "last_year": year_sum(months, now.year - 1),
        "missing": [k for k, v in ids.items() if not v],
    }
    _cache.update(at=time.time(), key=key, data=data)
    return data
