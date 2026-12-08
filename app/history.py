"""Tagesverlauf (PV, Verbrauch, Netz, Batterie, Wärmepumpe) aus der Home-Assistant-Historie, in Viertelstunden gemittelt."""
from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from .compute import _ENERGY, _POWER, _float, _ids, _unit  # noqa: F401
from .ha import HAClient

_STEP_MIN = 5
_cache: dict = {"at": 0.0, "data": None}
_tz_cache: dict = {"tz": None}


async def _timezone(ha: HAClient):
    if _tz_cache["tz"] is None:
        try:
            cfg = await ha.rest_get("/config")
            _tz_cache["tz"] = ZoneInfo(cfg["time_zone"])
        except Exception:  # noqa: BLE001
            _tz_cache["tz"] = datetime.now().astimezone().tzinfo or timezone.utc
    return _tz_cache["tz"]


def _samples(entries: list[dict], factor_of, start: datetime, now: datetime) -> list[float | None]:
    """Stufenverlauf auf ein festes Raster (alle 5 Minuten) legen."""
    points: list[tuple[datetime, float | None]] = []
    for item in entries:
        stamp = item.get("last_changed") or item.get("last_updated")
        if not stamp:
            continue
        try:
            when = datetime.fromisoformat(stamp.replace("Z", "+00:00"))
        except ValueError:
            continue
        value = _float({"state": item.get("state")})
        points.append((when, None if value is None else value * factor_of))
    points.sort(key=lambda p: p[0])
    out: list[float | None] = []
    i, current = 0, None
    t = start
    while t <= now:
        while i < len(points) and points[i][0] <= t:
            current = points[i][1]
            i += 1
        out.append(current)
        t += timedelta(minutes=_STEP_MIN)
    return out


SLOT_MIN = 15
SLOTS = 24 * 60 // SLOT_MIN  # 96 Viertelstunden pro Tag


def _slots(values: list[float | None]) -> list[float | None]:
    per = SLOT_MIN // _STEP_MIN
    out: list[float | None] = []
    for n in range(SLOTS):
        chunk = [v for v in values[n * per:(n + 1) * per] if v is not None]
        out.append(round(sum(chunk) / len(chunk), 0) if chunk else None)
    return out


async def day_series(ha: HAClient, cfg: dict) -> dict:
    if _cache["data"] is not None and time.time() - _cache["at"] < 120:
        return _cache["data"]

    e = cfg["entities"]
    keys = ["pv_power", "grid_import_power", "grid_export_power",
            "battery_charge_power", "battery_discharge_power", "house_power", "heatpump_power"]
    wanted = {k: _ids(e.get(k)) for k in keys}
    all_ids = sorted({i for ids in wanted.values() for i in ids})
    if not all_ids:
        empty = [None] * SLOTS
        return {"slot_min": SLOT_MIN, "pv": empty, "house": empty, "grid": empty, "battery": empty, "heatpump": empty}

    tz = await _timezone(ha)
    now = datetime.now(tz)
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    path = f"/history/period/{start.isoformat()}"
    params = {
        "filter_entity_id": ",".join(all_ids),
        "end_time": now.isoformat(),
        "minimal_response": "1",
        "no_attributes": "1",
    }
    raw = await ha.rest_get(path, params)

    hourly: dict[str, list[float | None]] = {}
    for entries in raw:
        if not entries:
            continue
        eid = entries[0].get("entity_id")
        live = ha.states.get(eid)
        factor = _POWER.get(_unit(live), 1.0) if live else 1.0
        hourly[eid] = _slots(_samples(entries, factor, start, now))

    def combine(key: str) -> list[float | None]:
        rows = [hourly[i] for i in wanted[key] if i in hourly]
        if not rows:
            return [None] * SLOTS
        return [None if all(r[n] is None for r in rows) else sum(r[n] or 0 for r in rows) for n in range(SLOTS)]

    pv = combine("pv_power")
    imp, exp = combine("grid_import_power"), combine("grid_export_power")
    chg, dis = combine("battery_charge_power"), combine("battery_discharge_power")
    house = combine("house_power")
    if all(v is None for v in house):
        house = []
        for n in range(SLOTS):
            if all(p is None for p in (pv[n], imp[n], dis[n])):
                house.append(None)
            else:
                house.append(max(0.0, (pv[n] or 0) + (imp[n] or 0) + (dis[n] or 0) - (exp[n] or 0) - (chg[n] or 0)))
    # Netz: + Bezug, - Einspeisung. Batterie: + entlädt, - lädt.
    grid = [None if imp[n] is None and exp[n] is None else (imp[n] or 0) - (exp[n] or 0) for n in range(SLOTS)]
    battery = [None if chg[n] is None and dis[n] is None else (dis[n] or 0) - (chg[n] or 0) for n in range(SLOTS)]
    heatpump = combine("heatpump_power")

    data = {"slot_min": SLOT_MIN, "pv": pv, "house": house, "grid": grid, "battery": battery, "heatpump": heatpump}
    _cache.update(at=time.time(), data=data)
    return data
