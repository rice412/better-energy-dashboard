"""Wärmepumpe: Verlauf der letzten 24 Stunden und Tageswerte aus der Langzeitstatistik von Home Assistant."""
from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone

from .compute import _ids
from .ha import HAClient

_cache: dict[str, dict] = {}


def _cached(key: str, ttl: float):
    hit = _cache.get(key)
    if hit and time.time() - hit["at"] < ttl:
        return hit["data"]
    return None


def _store(key: str, data: dict) -> dict:
    _cache[key] = {"at": time.time(), "data": data}
    return data


async def _stats(ha: HAClient, ids: list[str], start: datetime, end: datetime, period: str, types: list[str]) -> dict:
    if not ids:
        return {}
    res = await ha.command({
        "type": "recorder/statistics_during_period",
        "start_time": start.isoformat(),
        "end_time": end.isoformat(),
        "statistic_ids": ids,
        "period": period,
        "types": types,
    })
    return res or {}


def _by_start(rows: list[dict] | None, key: str) -> dict[int, float]:
    out: dict[int, float] = {}
    for row in rows or []:
        v = row.get(key)
        if v is not None:
            out[int(row["start"])] = float(v)
    return out


async def last_24h(ha: HAClient, cfg: dict) -> dict:
    """Stundenmittel der letzten 24 Stunden (Leistung, Vorlauf, Rücklauf, Außen, Warmwasser)."""
    if (hit := _cached("h24", 120)) is not None:
        return hit
    e = cfg["entities"]
    keys = {"power": "heatpump_power", "flow": "heatpump_flow_temp", "ret": "heatpump_return_temp",
            "outdoor": "outdoor_temp", "ww": "heatpump_ww_temp"}
    ids = {k: (_ids(e.get(v)) or [None])[0] for k, v in keys.items()}
    now = datetime.now(timezone.utc)
    end_hour = now.replace(minute=0, second=0, microsecond=0)
    starts = [end_hour - timedelta(hours=h) for h in range(23, -1, -1)]  # inkl. laufender Stunde
    raw = await _stats(ha, [i for i in ids.values() if i], starts[0], now + timedelta(hours=1), "hour", ["mean"])
    out: dict = {"start": int(starts[0].timestamp() * 1000), "step_min": 60}
    for k, sid in ids.items():
        rows = _by_start(raw.get(sid), "mean") if sid else {}
        vals = [rows.get(int(s.timestamp() * 1000)) for s in starts]
        out[k] = [None if v is None else round(v, 1) for v in vals]
    return _store("h24", out)


async def last_days(ha: HAClient, cfg: dict, days: int = 15) -> dict:
    """Täglicher Stromverbrauch (Kompressor, Heizen, Warmwasser, Zusatzheizer) und Wärmeabgabe."""
    if (hit := _cached("days", 600)) is not None:
        return hit
    e = cfg["entities"]
    keys = {"cons": "heatpump_energy_total", "heat": "heatpump_energy_heating", "ww": "heatpump_energy_ww",
            "aux": "heatpump_energy_aux", "supply": "heatpump_heat_total"}
    ids = {k: (_ids(e.get(v)) or [None])[0] for k, v in keys.items()}
    now = datetime.now(timezone.utc)
    start = (now - timedelta(days=days + 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    raw = await _stats(ha, [i for i in ids.values() if i], start, now + timedelta(hours=1), "day", ["change"])
    series = {k: _by_start(raw.get(sid), "change") if sid else {} for k, sid in ids.items()}
    starts = sorted(set().union(*[set(s) for s in series.values()]))[-days:]
    rows = []
    for st in starts:
        cons = series["cons"].get(st)
        aux = series["aux"].get(st) or 0.0
        supply = series["supply"].get(st)
        total = None if cons is None else cons + aux
        rows.append({
            "start": st,
            "cons": None if cons is None else round(cons, 2),
            "heat": _r(series["heat"].get(st)), "ww": _r(series["ww"].get(st)), "aux": round(aux, 2),
            "supply": _r(supply),
            "cop": round(supply / total, 2) if (supply and total and total > 0.5) else None,
        })
    return _store("days", {"days": rows})


def _r(v: float | None) -> float | None:
    return None if v is None else round(v, 2)
