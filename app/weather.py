"""Wettervorhersage aus mehreren Quellen: Die App vergleicht sie mit dem eigenen Außensensor und gewichtet danach.

Quellen sind alle Wetter-Einträge in Home Assistant und, wenn der Benutzer es einschaltet, weitere Wettermodelle von
Open-Meteo. Jede Stunde merkt sich die App, was jede Quelle für in 3, 12, 24 und 48 Stunden ansagt. Ist die Stunde da,
zeigt der Außensensor, wer recht hatte. Daraus folgen je Quelle eine Korrektur (sie liegt am Haus z. B. immer 1 Grad zu
hoch) und ein Gewicht. Auch die eigene Mischung wird so geprüft, damit sichtbar ist, ob sie wirklich besser ist.

Gelernt wird nur die Temperatur, denn nur sie wird am Haus gemessen. Regen, Wind und Himmel sind gleich gewichtet.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import os
import time
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

import aiohttp

from .compute import _ids
from .energy_stats import _timezone
from .states import ids_of
from .tiles import USER_AGENT

log = logging.getLogger("bed.weather")

HOUR = 3600
LEADS = (3, 12, 24, 48)     # Stunden im Voraus, für die geprüft wird
SHOWN = 2                   # Stelle in LEADS, die die Oberfläche zeigt: 24 Stunden vorher
LEARN_DAYS = 30
HALF_LIFE = 10.0            # Tage, nach denen ein Vergleich nur noch halb zählt
PRIOR_N = 24.0              # so viele Stunden wiegt die Annahme "alle gleich gut" gegen das Gemessene
PRIOR_MSE = 2.0
MIN_N = 24                  # so viele Vergleiche, bevor eine Genauigkeit angezeigt wird
MAX_BIAS = 4.0
NOW_TAU = 3.0               # Stunden, in denen der Abstand zum jetzt gemessenen Wert abklingt
DAYS = 7
KEEP_S = 3 * HOUR           # so lange gilt ein Ergebnis bzw. ein Abruf, wenn der nächste scheitert
MIX = "mix"

ONLINE_URL = "https://api.open-meteo.com/v1/forecast"
# Kennung: (Name, Modell bei Open-Meteo)
ONLINE = {"om_icon": ("ICON (Deutschland, fein)", "dwd_icon_seamless"), "om_ecmwf": ("ECMWF (Europa)", "ecmwf_ifs"),
          "om_mf": ("Météo-France", "meteofrance_seamless")}
ONLINE_VARS = "temperature_2m,precipitation,precipitation_probability,weather_code,wind_speed_10m,wind_gusts_10m,pressure_msl"

WET = ("lightning-rainy", "lightning", "hail", "pouring", "snowy", "snowy-rainy", "rainy")     # nach Schwere
DRY = ("fog", "cloudy", "partlycloudy", "sunny")
SENSOR_WORDS = ("aussen", "außen", "outdoor", "outside", "garten", "garden", "terrasse", "balkon", "wetter", "weather")


# --- Quellen vereinheitlichen -----------------------------------------------------------------

def _f(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _hour(iso: Any) -> int | None:
    try:
        d = datetime.fromisoformat(str(iso).replace("Z", "+00:00"))
    except ValueError:
        return None
    return int(d.timestamp() // HOUR * HOUR)


def from_ha(rows: list, attrs: dict) -> dict[int, dict]:
    """Antwort von weather.get_forecasts: {Stundenbeginn: {t, mm, p, w, g, c, hp}} in °C, mm, km/h und hPa."""
    fahrenheit = attrs.get("temperature_unit") == "°F"
    wind = {"m/s": 3.6, "mph": 1.609, "kn": 1.852}.get(attrs.get("wind_speed_unit"), 1.0)
    rain = 25.4 if attrs.get("precipitation_unit") == "in" else 1.0
    press = {"inHg": 33.864, "mmHg": 1.3332, "psi": 68.948, "kPa": 10.0}.get(attrs.get("pressure_unit"), 1.0)
    out: dict[int, dict] = {}
    for r in rows or []:
        t = _hour(r.get("datetime")) if isinstance(r, dict) else None
        temp = _f(r.get("temperature")) if t is not None else None
        if temp is None:
            continue
        mm, w, g, hp = (_f(r.get(k)) for k in ("precipitation", "wind_speed", "wind_gust_speed", "pressure"))
        out[t] = {"t": (temp - 32) / 1.8 if fahrenheit else temp, "mm": None if mm is None else mm * rain,
                  "p": _f(r.get("precipitation_probability")), "w": None if w is None else w * wind,
                  "g": None if g is None else g * wind, "c": r.get("condition"), "hp": None if hp is None else hp * press}
    return out


def _code(c: float | None) -> str | None:
    """WMO-Wettercode in die Zustände von Home Assistant."""
    if c is None:
        return None
    c = int(c)
    if c <= 1:
        return "sunny"
    for top, name in ((2, "partlycloudy"), (3, "cloudy"), (48, "fog"), (55, "rainy"), (57, "snowy-rainy"), (63, "rainy"), (65, "pouring"),
                      (67, "snowy-rainy"), (77, "snowy"), (81, "rainy"), (82, "pouring"), (86, "snowy"), (95, "lightning-rainy"), (99, "hail")):
        if c <= top:
            return name
    return None


def from_online(j: dict) -> dict[int, dict]:
    h = (j or {}).get("hourly") or {}
    times = h.get("time") or []

    def col(name: str) -> list:
        v = h.get(name) or []
        return [_f(x) for x in v] + [None] * (len(times) + 1 - len(v))

    temp, mm, p, code, w, g, hp = (col(n) for n in ONLINE_VARS.split(","))
    out: dict[int, dict] = {}
    for i, t in enumerate(times):
        if temp[i] is not None and isinstance(t, (int, float)):
            # Regen und Böen gelten bei Open-Meteo für die Stunde davor, bei Home Assistant für die Stunde danach
            out[int(t // HOUR * HOUR)] = {"t": temp[i], "mm": mm[i + 1], "p": p[i + 1], "w": w[i], "g": g[i + 1], "c": _code(code[i]), "hp": hp[i]}
    return out


def pick(states: dict) -> list[tuple[str, str, str]]:
    """Wetter-Einträge als (Kennung, Name, Entität). Mehrere vom selben Dienst zählen nur einmal, sonst hätte er doppelt Stimme."""
    out, seen = [], set()
    for eid in ids_of(states, "weather"):
        st = states[eid]
        a = st.get("attributes") or {}
        if st.get("state") in ("unavailable", "unknown", None) or not int(a.get("supported_features") or 0) & 2:   # 2 = stündlich
            continue
        by = str(a.get("attribution") or "").strip().lower()
        if by and by in seen:
            continue
        seen.add(by)
        if "met.no" in by:
            out.append(("metno", "met.no (Norwegen)", eid))
        elif "deutscher wetterdienst" in by:
            out.append(("dwd", "Deutscher Wetterdienst", eid))
        else:
            out.append((eid, str(a.get("friendly_name") or eid), eid))
    return out


# --- Lernen -----------------------------------------------------------------------------------

def learn(fc: dict[int, dict], obs: dict[int, float], tz, now: float) -> dict:
    """Je Quelle und Vorlauf: Korrektur (gesamt und je Tagesviertel) und mittlerer quadratischer Fehler danach."""
    rows: dict[str, list[list]] = {}
    for t, by in fc.items():
        if t not in obs or t + HOUR > now:
            continue
        w, part = 0.5 ** ((now - t) / 86400 / HALF_LIFE), datetime.fromtimestamp(t, tz).hour // 6
        for src, vals in by.items():
            lists = rows.setdefault(src, [[] for _ in LEADS])
            for i, v in enumerate(vals[:len(LEADS)]):
                if v is not None:
                    lists[i].append((w, v - obs[t], part))
    out: dict = {}
    for src, lists in rows.items():
        if src == MIX:
            continue
        res = []
        for r in lists:
            sw = sum(x[0] for x in r)
            bias = sum(w * e for w, e, _ in r) / (sw + PRIOR_N)
            parts = []
            for q in range(4):
                rq = [(w, e - bias) for w, e, p in r if p == q]
                parts.append(max(-MAX_BIAS, min(MAX_BIAS, bias + sum(w * e for w, e in rq) / (sum(w for w, _ in rq) + PRIOR_N))))
            mse = (sum(w * (e - parts[p]) ** 2 for w, e, p in r) + PRIOR_N * PRIOR_MSE) / (sw + PRIOR_N)
            res.append({"bias": parts, "mse": max(mse, 0.05)})
        out[src] = res
    return out


def score(fc: dict[int, dict], obs: dict[int, float], now: float, lead: int = SHOWN) -> dict[str, dict]:
    """Mittlere Abweichung in Grad je Quelle und der Mischung, nur über Stunden, für die es die Mischung schon gab."""
    out: dict[str, list[float]] = {}
    for t, by in fc.items():
        if t in obs and t + HOUR <= now and by.get(MIX) and by[MIX][lead] is not None:
            for src, vals in by.items():
                if vals[lead] is not None:
                    out.setdefault(src, []).append(abs(vals[lead] - obs[t]))
    return {s: {"n": len(v), "mae": round(sum(v) / len(v), 2) if len(v) >= MIN_N else None} for s, v in out.items()}


def _at(res: list[dict] | None, lead: float, part: int) -> tuple[float, float]:
    """Korrektur und Fehler für einen beliebigen Vorlauf, zwischen den geprüften gerade verbunden."""
    if not res:
        return 0.0, PRIOR_MSE
    lead = min(max(lead, LEADS[0]), LEADS[-1])
    i = next(n for n in range(1, len(LEADS)) if lead <= LEADS[n])
    a, b, x = res[i - 1], res[i], (lead - LEADS[i - 1]) / (LEADS[i] - LEADS[i - 1])
    return a["bias"][part] * (1 - x) + b["bias"][part] * x, a["mse"] * (1 - x) + b["mse"] * x


# --- Mischen ----------------------------------------------------------------------------------

def _mean(v: list) -> float | None:
    v = [x for x in v if x is not None]
    return sum(v) / len(v) if v else None


def _vote(names: list[str], order: tuple[str, ...]) -> str | None:
    c = Counter(n for n in names if n in order)
    return min(c, key=lambda n: (-c[n], order.index(n))) if c else None


def blend(src: dict[str, dict[int, dict]], learned: dict, tz, now: float, measured: float | None = None) -> dict[int, dict]:
    """Eine Vorhersage je Stunde aus allen Quellen."""
    cur = int(now // HOUR * HOUR)
    out: dict[int, dict] = {}
    for t in range(cur, cur + (DAYS + 1) * 86400, HOUR):
        rows = [(k, s[t]) for k, s in src.items() if t in s]
        if not rows:
            continue
        part = datetime.fromtimestamp(t, tz).hour // 6
        temps = []
        for k, r in rows:
            bias, mse = _at(learned.get(k), (t - cur) / HOUR, part)
            temps.append((r["t"] - bias, 1 / mse))
        names = [{"clear-night": "sunny", "windy": "sunny", "windy-variant": "partlycloudy"}.get(r["c"], r["c"]) for _, r in rows if r["c"]]
        mm = _mean([r["mm"] for _, r in rows]) or 0.0
        wet = [r["mm"] >= 0.1 if r["mm"] is not None else r["c"] in WET for _, r in rows]
        share, given = 100 * sum(wet) / len(wet), _mean([r["p"] for _, r in rows])
        p = share if given is None else 0.7 * given + 0.3 * share      # sind sich die Quellen einig, zählt das mit
        if (p >= 50 and mm >= 0.05) or mm >= 0.5:
            cond = _vote(names, WET) or "rainy"
            if cond == "rainy" and mm >= 4:
                cond = "pouring"
        else:
            cond = _vote(names, DRY) or "cloudy"
        out[t] = {"t": sum(v * w for v, w in temps) / sum(w for _, w in temps), "lo": min(v for v, _ in temps), "hi": max(v for v, _ in temps),
                  "mm": mm, "p": p, "w": _mean([r["w"] for _, r in rows]), "g": _mean([r["g"] for _, r in rows]), "hp": _mean([r.get("hp") for _, r in rows]), "c": cond, "n": len(rows)}
    # Die nächsten Stunden schließen an den Wert an, den der Sensor gerade misst
    if measured is not None and out and min(out) <= cur + HOUR:
        first = min(out)      # manche Quellen beginnen erst mit der nächsten vollen Stunde
        x = max(0.0, (now - first) / HOUR)
        d = measured - (out[first]["t"] * (1 - x) + out.get(first + HOUR, out[first])["t"] * x)
        d = max(-3.0, min(3.0, d))
        for t, r in out.items():
            f = d * math.exp(-max(0.0, (t - now) / HOUR) / NOW_TAU)
            r["t"], r["lo"], r["hi"] = r["t"] + f, r["lo"] + f, r["hi"] + f
    return out


def pressure(mix: dict[int, dict], obs: dict[int, float], now: float) -> dict | None:
    """Luftdruck jetzt, Verlauf der letzten 24 Stunden und Tendenz in hPa je 3 Stunden.

    Ein Sensor am Haus misst je nach Höhenlage weniger als die Vorhersage, die auf Meereshöhe rechnet. Der Verlauf wird
    deshalb an die Vorhersage angeschlossen: Es zählt, ob der Druck steigt oder fällt.
    """
    ahead = [(t, r["hp"]) for t, r in sorted(mix.items()) if r.get("hp") is not None]
    if not ahead:
        return None
    first, cur = ahead[0]
    past = [(t, v) for t, v in sorted(obs.items()) if first - 86400 <= t < first]
    # Ein Stundenmittel gilt für die Mitte der Stunde
    past = [(t + HOUR // 2, v) for t, v in past]
    hist: list = []
    if past and first - past[-1][0] <= 3 * HOUR:
        off = cur - past[-1][1]
        hist = [[t * 1000, round(v + off, 1)] for t, v in past]
    old = min(past, key=lambda x: abs(x[0] - (past[-1][0] - 3 * HOUR))) if hist else None
    d3 = round(past[-1][1] - old[1], 1) if old and 2.5 * HOUR <= past[-1][0] - old[0] <= 3.5 * HOUR else None

    def later(h: int) -> float | None:
        v = next((v for t, v in ahead if t == first + h * HOUR), None)
        return None if v is None else round(v - cur, 1)
    return {"now": round(cur, 1), "d3": d3, "n3": later(3), "n24": later(24), "hist": hist}


def night(states: dict, tz):
    """Prüft, ob es zu einer Stunde dunkel ist, nach Auf- und Untergang der Sonne in Home Assistant."""
    a = (states.get("sun.sun") or {}).get("attributes") or {}
    try:
        up, down = (datetime.fromisoformat(str(a[k])).astimezone(tz) for k in ("next_rising", "next_setting"))
        lo, hi = up.hour + up.minute / 60, down.hour + down.minute / 60
    except (KeyError, ValueError):
        lo, hi = 7.0, 20.0

    def dark(t: int) -> bool:
        d = datetime.fromtimestamp(t, tz)
        return not lo <= d.hour + 0.5 < hi
    return dark


def days(mix: dict[int, dict], obs: dict[int, float], tz, now: float) -> list[dict]:
    """Tageswerte. Heute zählen die schon gemessenen Stunden mit, sonst fiele abends der Höchstwert weg."""
    start = datetime.fromtimestamp(now, tz).replace(hour=0, minute=0, second=0, microsecond=0)
    out = []
    for n in range(DAYS):
        a, b = int((start + timedelta(days=n)).timestamp()), int((start + timedelta(days=n + 1)).timestamp())
        rows = [(t, r) for t, r in sorted(mix.items()) if a <= t < b]
        if not rows or (n and len(rows) < 18):
            continue
        temps = [r["t"] for _, r in rows] + ([v for t, v in obs.items() if a <= t < rows[0][0]] if n == 0 else [])
        day = [r for t, r in rows if 7 <= datetime.fromtimestamp(t, tz).hour < 21] or [r for _, r in rows]
        mm = sum(r["mm"] for _, r in rows)
        wet = [r["c"] for r in day if r["c"] in WET]
        cond = _vote(wet, WET) if wet and (len(wet) >= 3 or mm >= 1) else _vote([r["c"] for r in day], DRY) or _vote(wet, WET)
        spread = sum(r["hi"] - r["lo"] for r in day) / len(day)
        doubt = spread + 0.4 * n         # weiter voraus ist jede Vorhersage unsicherer, auch wenn sich die Quellen einig sind
        gusts = [r["g"] for _, r in rows if r["g"] is not None]
        out.append({"d": a * 1000, "max": round(max(temps), 1), "min": round(min(temps), 1), "mm": round(mm, 1), "p": round(max(r["p"] for _, r in rows)),
                    "g": round(max(gusts)) if gusts else None, "c": cond, "spread": round(spread, 1),
                    # Wie einig sind sich die Quellen? Eine allein sagt darüber nichts.
                    "sure": None if max(r["n"] for r in day) < 2 else "sicher" if doubt < 1.6 else "mittel" if doubt < 3.4 else "unsicher"})
    return out


# --- Dienst -----------------------------------------------------------------------------------

class Weather:
    def __init__(self, ha: Any, settings: Any, config_dir: Any):
        self.ha = ha
        self._choice: tuple = (None, [])
        self.settings = settings
        self.path = Path(config_dir) / "wetter_vergleich.json"
        self.fc: dict[int, dict] = self._load()      # {Zielstunde: {Quelle: [Wert je Vorlauf]}}
        self.online: dict[str, tuple[float, dict]] = {}
        self.tried: dict[str, float] = {}
        self.result: dict | None = None
        self.at = 0.0
        self.error = ""
        self._poke = asyncio.Event()

    def _load(self) -> dict[int, dict]:
        out: dict[int, dict] = {}
        try:
            for t, by in json.loads(self.path.read_text())["fc"].items():
                out[int(t)] = {str(s): [_f(v) for v in vals] for s, vals in by.items() if isinstance(vals, list) and len(vals) == len(LEADS)}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass     # fehlt oder beschädigt: von vorn lernen
        return out

    def _save(self) -> None:
        tmp = self.path.with_suffix(".tmp")
        try:
            tmp.write_text(json.dumps({"v": 1, "fc": self.fc}))
            os.replace(tmp, self.path)
        except OSError as exc:
            log.warning("Wettervergleich nicht gespeichert: %s", exc)

    def sensor(self, cfg: dict) -> str:
        for key in ("weather_temp", "outdoor_temp"):
            eid = next((i for i in _ids(cfg["entities"].get(key)) if i.startswith("sensor.")), "")
            if eid:
                return eid
        return ""

    def sensors(self, cfg: dict) -> list[dict]:
        """Auswahl für den Außensensor: Temperaturen, die nach draußen klingen, und der eingestellte."""
        cur, out = self.sensor(cfg), []
        key = (cur, id(self.ha.states), len(self.ha.states), int(time.time() // 60))
        if key == self._choice[0]:   # die Auswahl ändert sich selten, einmal je Minute suchen genügt
            return self._choice[1]
        for eid in {cur, *ids_of(self.ha.states, "sensor")}:
            st = self.ha.states.get(eid)
            if st is None:
                continue
            a = st.get("attributes") or {}
            name = str(a.get("friendly_name") or eid)
            if eid == cur or (a.get("device_class") == "temperature" and a.get("state_class")
                              and any(w in f"{eid} {name}".lower() for w in SENSOR_WORDS)):
                out.append({"id": eid, "name": name})
        self._choice = (key, sorted(out, key=lambda x: x["name"].lower())[:40])
        return self._choice[1]

    def barometer(self, cfg: dict) -> str:
        """Sensor für den Verlauf des Luftdrucks: der eingestellte, sonst der erste mit Langzeitstatistik in hPa."""
        eid = next((i for i in _ids(cfg["entities"].get("weather_pressure")) if i.startswith("sensor.")), "")
        if eid:
            return eid
        for e in ids_of(self.ha.states, "sensor"):
            st = self.ha.states[e]
            a = st.get("attributes") or {}
            if a.get("device_class") in ("pressure", "atmospheric_pressure") and a.get("state_class") == "measurement" \
                    and a.get("unit_of_measurement") in ("hPa", "mbar") and 850 < (_f(st.get("state")) or 0) < 1100:
                return e
        return ""

    def apply(self, data: dict, cfg: dict) -> None:
        """Vorhersage in den Stand für die Oberfläche setzen."""
        if not self.result and not pick(self.ha.states) and not cfg["weather"]["online"]:
            data["weather"] = None          # gar kein Wetter eingerichtet: die Oberfläche blendet es aus
            return
        ok = self.result is not None and time.time() - self.at <= KEEP_S
        data["weather"] = {"ready": ok, "error": self.error, "online": cfg["weather"]["online"], "sensor": self.sensor(cfg), "sensors": self.sensors(cfg),
                           **(self.result if ok else {})}

    async def _fetch(self, model: str, lat: float, lon: float) -> dict[int, dict]:
        # Auf zwei Stellen gerundet (etwa 1 km): genauer rechnet kein Modell, und die Adresse geht niemanden etwas an
        q = {"latitude": f"{lat:.2f}", "longitude": f"{lon:.2f}", "models": model, "hourly": ONLINE_VARS, "forecast_days": str(DAYS + 1), "timeformat": "unixtime", "wind_speed_unit": "kmh"}
        async with aiohttp.ClientSession(headers={"User-Agent": USER_AGENT}, timeout=aiohttp.ClientTimeout(total=20)) as sess:
            async with sess.get(ONLINE_URL, params=q) as resp:
                if resp.status != 200:
                    raise RuntimeError(f"HTTP {resp.status}")
                return from_online(await resp.json())

    async def _sources(self, cfg: dict, now: float) -> tuple[dict, dict, list[str]]:
        names, src, bad = {}, {}, []
        for key, name, eid in pick(self.ha.states):
            names[key] = name
            try:
                res = await self.ha.call_service("weather", "get_forecasts", {"entity_id": eid, "type": "hourly"}, return_response=True)
                rows = (((res or {}).get("response") or {}).get(eid) or {}).get("forecast") or []
                src[key] = from_ha(rows, self.ha.states[eid].get("attributes") or {})
            except Exception as exc:  # noqa: BLE001 - eine Quelle weniger ist kein Grund, ganz auszufallen
                log.warning("Wetterquelle %s: %s", key, exc)
        if cfg["weather"]["online"]:
            home = (self.ha.states.get("zone.home") or {}).get("attributes") or {}
            lat, lon = _f(home.get("latitude")), _f(home.get("longitude"))
            for key, (name, model) in ONLINE.items():
                names[key] = name
                if lat is None or lon is None:
                    continue
                if now - self.tried.get(key, 0) > 0.9 * HOUR:
                    self.tried[key] = now
                    try:
                        self.online[key] = (now, await self._fetch(model, lat, lon))
                    except Exception as exc:  # noqa: BLE001
                        log.warning("Wettermodell %s: %s", key, exc)
                got = self.online.get(key)
                if got and now - got[0] < KEEP_S:
                    src[key] = got[1]
        cur = int(now // HOUR * HOUR)
        src = {k: v for k, v in src.items() if any(t >= cur for t in v)}
        bad = [n for k, n in names.items() if k not in src]
        return names, src, bad

    async def _measured(self, eid: str, now: float, days: float = LEARN_DAYS) -> dict[int, float]:
        if not eid:
            return {}
        raw = await self.ha.command({"type": "recorder/statistics_during_period", "start_time": datetime.fromtimestamp(now - days * 86400).astimezone().isoformat(),
                                     "end_time": datetime.fromtimestamp(now).astimezone().isoformat(), "statistic_ids": [eid], "period": "hour", "types": ["mean"]}, timeout=60) or {}
        out = {}
        for r in raw.get(eid) or []:
            if isinstance(r.get("mean"), (int, float)):
                s = r["start"]
                out[int(s / 1000) if isinstance(s, (int, float)) else int(datetime.fromisoformat(str(s)).timestamp())] = float(r["mean"])
        return out

    def note(self, src: dict, mix: dict, now: float) -> bool:
        """Einmal je Stunde festhalten, was die Quellen und die Mischung ansagen. Gemessen wird das Stundenmittel, deshalb auch hier."""
        cur = int(now // HOUR * HOUR)
        new = False
        for i, lead in enumerate(LEADS):
            t = cur + lead * HOUR
            by = self.fc.setdefault(t, {})
            for key, rows in {**src, MIX: mix}.items():
                vals = by.setdefault(key, [None] * len(LEADS))
                if vals[i] is None and t in rows and t + HOUR in rows:
                    vals[i] = round((rows[t]["t"] + rows[t + HOUR]["t"]) / 2, 2)
                    new = True
        for t in [t for t in self.fc if t < now - LEARN_DAYS * 86400]:
            del self.fc[t]
        return new

    async def refresh(self, cfg: dict) -> None:
        now = time.time()
        names, src, bad = await self._sources(cfg, now)
        if not src:
            self.error = "Keine Wetterquelle liefert gerade eine Vorhersage" if names else ""
            return
        tz = await _timezone(self.ha)
        eid = self.sensor(cfg)
        try:
            obs = await self._measured(eid, now)
        except Exception as exc:  # noqa: BLE001 - ohne Messwerte sind alle Quellen gleich gut
            log.warning("Außentemperatur nicht lesbar: %s", exc)
            obs = {}
        baro = self.barometer(cfg)
        try:
            hpa = await self._measured(baro, now, 1.5)
        except Exception as exc:  # noqa: BLE001 - dann eben ohne Verlauf
            log.warning("Luftdruck nicht lesbar: %s", exc)
            hpa = {}
        measured = _f((self.ha.states.get(eid) or {}).get("state"))
        learned = await asyncio.to_thread(learn, self.fc, obs, tz, now)
        mix = blend(src, learned, tz, now, measured)
        if self.note(src, mix, now):
            await asyncio.to_thread(self._save)
        dark, sc = night(self.ha.states, tz), score(self.fc, obs, now)
        part = datetime.fromtimestamp(now, tz).hour // 6
        inv = {k: 1 / _at(learned.get(k), LEADS[SHOWN], part)[1] for k in src}
        compared = sum(1 for t, by in self.fc.items() if t in obs and any(v[0] is not None for v in by.values()))

        def cond(t: int, c: str) -> str:
            return "clear-night" if c == "sunny" and dark(t) else c

        r1 = lambda v: None if v is None else round(v, 1)  # noqa: E731
        hours = [{"t": t * 1000, "temp": r1(r["t"]), "lo": r1(r["lo"]), "hi": r1(r["hi"]), "mm": round(r["mm"], 2), "p": round(r["p"]), "w": r1(r["w"]), "g": r1(r["g"]), "hp": r1(r["hp"]),
                  "c": cond(t, r["c"]), "dark": dark(t)} for t, r in sorted(mix.items())][:48]
        self.result = {
            "now": {"temp": r1(measured if measured is not None else hours[0]["temp"]), "measured": measured is not None, **{k: hours[0][k] for k in ("c", "p", "mm", "w", "g")}},
            "press": pressure(mix, hpa, now), "hours": hours, "days": days(mix, obs, tz, now),
            "sources": [{"name": n, "ok": k in src, "share": round(100 * inv[k] / sum(inv.values())) if k in src else None, "mae": (sc.get(k) or {}).get("mae")} for k, n in names.items()],
            "mix": (sc.get(MIX) or {}).get("mae"), "learn_h": compared, "check_h": (sc.get(MIX) or {}).get("n", 0)}
        self.at = now
        self.error = f"Gerade ohne {', '.join(bad)}" if bad else ""

    def poke(self) -> None:
        self._poke.set()

    async def run(self) -> None:
        while True:
            wait = 600
            try:
                if self.ha.connected:
                    await self.refresh(self.settings.get())
                    self.ha.changed.set()
                else:
                    wait = 10
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                self.error = str(exc)[:200] or type(exc).__name__
                log.warning("Wetter: %s", self.error)
            try:
                await asyncio.wait_for(self._poke.wait(), timeout=wait)
            except asyncio.TimeoutError:
                pass
            self._poke.clear()
