"""Monats- und Jahresstatistik aus der Langzeitstatistik von Home Assistant (recorder, period=month, change).

Gelesen werden die Tageszähler aus den Einstellungen (Netzbezug, Einspeisung, PV, Hausverbrauch, Kosten). Home Assistant
führt für sie eine fortlaufende Summe, auch wenn der Sensor täglich auf null springt; "change" je Monat ist deshalb
die Menge in diesem Monat. Daraus: Autarkie (Anteil des Verbrauchs, der nicht aus dem Netz kam) und Eigenverbrauch
(Anteil der PV-Erzeugung, der im Haus blieb).
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from .compute import _ids
from .ha import HAClient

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


def months_from(raw: dict, ids: dict[str, list[str]], tz) -> list[dict]:
    """Rohdaten (statistic_id -> Zeilen) zu Monaten zusammenfassen; mehrere Sensoren je Größe werden addiert."""
    months: dict[str, dict] = {}
    for key, sids in ids.items():
        for sid in sids:
            for row in raw.get(sid) or []:
                ch = row.get("change")
                if not isinstance(ch, (int, float)):
                    continue
                st = row.get("start")
                when = datetime.fromtimestamp(st / 1000, tz) if isinstance(st, (int, float)) else datetime.fromisoformat(str(st)).astimezone(tz)
                m = months.setdefault(f"{when.year:04d}-{when.month:02d}", {})
                m[key] = (m.get(key) or 0.0) + max(0.0, float(ch))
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
    except Exception as exc:  # noqa: BLE001
        raise StatsError(502, f"Statistik von Home Assistant nicht lesbar: {exc}") from exc
    months = months_from(raw, ids, tz)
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
