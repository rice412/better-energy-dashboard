"""Statistik-Popup: Verlauf einzelner Sensoren für einen wählbaren Zeitraum.

Messwerte mit Langzeitstatistik (state_class measurement) kommen als Mittel mit Minimum und Maximum,
Zählerstände (total, total_increasing, z. B. kWh) als Verbrauch je Stunde, Tag oder Monat.
Alles andere kommt aus dem normalen Verlauf von Home Assistant, Ein/Aus- und Textwerte als Zeitabschnitte.
"""
from __future__ import annotations

import time
from datetime import datetime, timedelta, timezone
from typing import Any

from .ha import HAClient

DOMAINS = ("sensor", "binary_sensor", "number", "input_number")
MAX_IDS = 6
MAX_POINTS = 360        # Verlauf ohne Statistik wird auf so viele Zeitabschnitte verdichtet
MAX_SEGMENTS = 2000
# Zeitraum -> (Länge, Statistik-Periode für Messwerte, Periode für Zählerstände)
RANGES = {
    "24h": (timedelta(hours=24), "5minute", "hour"),
    "7d": (timedelta(days=7), "hour", "day"),
    "30d": (timedelta(days=30), "hour", "day"),
    "1y": (timedelta(days=365), "day", "month"),
}
_cache: dict[tuple, dict] = {}
CACHE_S = 60


class SensorError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f and f not in (float("inf"), float("-inf")) else None


def _ms(v: Any) -> int:
    """Zeitpunkt aus Home Assistant (Millisekunden, Sekunden oder ISO-Text) in Millisekunden."""
    if isinstance(v, (int, float)):
        return int(v if v > 1e11 else v * 1000)
    return int(datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp() * 1000)


def check_ids(states: dict, excluded, raw: Any) -> list[str]:
    """Nur Sensoren, die es gibt und die nicht vom Dashboard ausgeschlossen sind."""
    ids = [i for i in dict.fromkeys(str(raw or "").split(",")) if i]
    if not ids or len(ids) > MAX_IDS:
        raise SensorError(422, f"1 bis {MAX_IDS} Sensoren erwartet")
    for eid in ids:
        if eid.split(".", 1)[0] not in DOMAINS or eid not in states or excluded(eid):
            raise SensorError(403, "Dieser Sensor ist nicht freigegeben")
    return ids


def _kind(st: dict) -> str:
    a = st.get("attributes") or {}
    if st.get("entity_id", "").startswith("binary_sensor.") or _num(st.get("state")) is None and not a.get("unit_of_measurement"):
        return "state"
    sc = a.get("state_class")
    if sc in ("total", "total_increasing"):
        return "bars"
    return "stat" if sc == "measurement" else "line"


def _bucket(points: list[tuple[int, float]], start: int, end: int, prev: float | None) -> list[list]:
    """Rohwerte auf feste Zeitabschnitte verdichten: [Beginn, Mittel, Min, Max]. Der Wert gilt bis zur nächsten Änderung."""
    n = MAX_POINTS
    step = (end - start) / n
    out, i, last = [], 0, prev
    for k in range(n):
        a, b = start + k * step, start + (k + 1) * step
        vals = [last] if last is not None else []
        while i < len(points) and points[i][0] < b:
            if points[i][0] >= a or not vals:
                vals.append(points[i][1])
            last = points[i][1]
            i += 1
        if vals:
            out.append([int(a), round(sum(vals) / len(vals), 3), round(min(vals), 3), round(max(vals), 3)])
    return out


async def _history(ha: HAClient, ids: list[str], start: datetime, end: datetime) -> dict[str, list[dict]]:
    raw = await ha.rest_get(f"/history/period/{start.isoformat()}", {
        "filter_entity_id": ",".join(ids), "end_time": end.isoformat(), "minimal_response": "1", "no_attributes": "1",
    })
    out: dict[str, list[dict]] = {}
    for rows in raw or []:
        if rows:
            out[rows[0].get("entity_id")] = rows
    return out


async def _statistics(ha: HAClient, ids: list[str], start: datetime, end: datetime, period: str, types: list[str]) -> dict:
    if not ids:
        return {}
    return await ha.command({"type": "recorder/statistics_during_period", "start_time": start.isoformat(), "end_time": end.isoformat(),
                             "statistic_ids": ids, "period": period, "types": types}) or {}


async def history(ha: HAClient, ids: list[str], rng: str) -> dict:
    if rng not in RANGES:
        raise SensorError(422, "Unbekannter Zeitraum")
    key = (tuple(ids), rng)
    hit = _cache.get(key)
    if hit and time.time() - hit["at"] < CACHE_S:
        return hit["data"]
    span, line_period, bar_period = RANGES[rng]
    end = datetime.now(timezone.utc)
    start = end - span
    s_ms, e_ms = int(start.timestamp() * 1000), int(end.timestamp() * 1000)
    kinds = {i: _kind({**ha.states[i], "entity_id": i}) for i in ids}
    stat = await _statistics(ha, [i for i in ids if kinds[i] == "stat"], start, end, line_period, ["mean", "min", "max"])
    bars = await _statistics(ha, [i for i in ids if kinds[i] == "bars"], start, end, bar_period, ["change"])
    # Ohne Langzeitstatistik (oder wenn Home Assistant keine liefert): normaler Verlauf
    need = [i for i in ids if kinds[i] in ("line", "state") or (kinds[i] == "stat" and not stat.get(i)) or (kinds[i] == "bars" and not bars.get(i))]
    hist = await _history(ha, need, start, end) if need else {}

    series = []
    for eid in ids:
        st = ha.states[eid]
        a = st.get("attributes") or {}
        s = {"id": eid, "name": str(a.get("friendly_name") or eid), "unit": a.get("unit_of_measurement") or "",
             "device_class": a.get("device_class") or "", "now": st.get("state"), "kind": kinds[eid]}
        if kinds[eid] == "stat" and stat.get(eid):
            s["points"] = [[_ms(r["start"]), _r(r.get("mean")), _r(r.get("min")), _r(r.get("max"))] for r in stat[eid] if r.get("mean") is not None]
        elif kinds[eid] == "bars" and bars.get(eid):
            s["bars"] = [[_ms(r["start"]), _r(r.get("change"))] for r in bars[eid] if r.get("change") is not None]
            s["period"] = bar_period
        elif kinds[eid] == "state":
            rows = hist.get(eid) or []
            s["segments"] = [[max(s_ms, _ms(r.get("last_changed") or r.get("lu"))), str(r.get("state"))] for r in rows][-MAX_SEGMENTS:]
        else:
            rows = hist.get(eid) or []
            pts = [(max(s_ms, _ms(r.get("last_changed") or r.get("lu"))), v) for r in rows if (v := _num(r.get("state"))) is not None]
            s["kind"] = "stat"
            s["points"] = _bucket(pts, s_ms, e_ms, None)
        series.append(s)
    data = {"range": rng, "start": s_ms, "end": e_ms, "series": series}
    _cache[key] = {"at": time.time(), "data": data}
    if len(_cache) > 200:
        _cache.clear()
    return data


def _r(v: Any) -> float | None:
    f = _num(v)
    return None if f is None else round(f, 3)
