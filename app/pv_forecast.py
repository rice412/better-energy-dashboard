"""Solarprognose aus der Wettervorhersage: gelernter Ertrag je Einstrahlung und Schnee auf den Modulen.

Grundlage sind drei Wettersensoren, die ihre Vorhersage stündlich im Attribut ``data`` tragen (so macht es die Integration
des Deutschen Wetterdienstes) und deren Stundenmittel Home Assistant in der Langzeitstatistik behält: Einstrahlung,
Temperatur und Niederschlag. Aus den letzten Wochen lernt die App, wie viel Ertrag die Anlage zu jeder Tageszeit je
Einstrahlung bringt; damit stecken Ausrichtung und Verschattung im Ergebnis.

Schnee misst niemand. Er wird aus Niederschlag bei Frost geschätzt, bleibt liegen, bis es genug getaut hat, und wird am
Ertrag geprüft: Bringen die Module trotz "Schnee" Strom, sind sie frei. Bringen sie bei Frost trotz Licht nichts, sind sie bedeckt.

Fehlt etwas davon, gilt unverändert die bisherige Prognose (entities.pv_forecast_*).
"""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timedelta
from typing import Any

from . import energy_log
from .compute import _ids

log = logging.getLogger("bed.pv")

HOUR = 3600
LEARN_DAYS = 60
MIN_DAYS = 7            # so viele brauchbare Tage, bevor die App ihre eigene Prognose zeigt
HALF_LIFE = 10.0        # Tage, nach denen ein Tag nur noch halb zählt: der Sonnenstand ändert sich
PRIOR_WH = 60.0         # so viel Einstrahlung (Wh/m²) wiegt der Tagesschnitt gegen den Wert der einzelnen Stunde
SNOW_T = 0.7            # bis zu dieser Temperatur (°C) bleibt Niederschlag als Schnee liegen
SNOW_MM = 1.0           # ab so viel Schnee (mm Wasser) gelten die Module als bedeckt
THAW_CH = 6.0           # Gradstunden über null, nach denen der Schnee abgerutscht ist
FREE, COVERED = 0.4, 0.15     # Ertrag im Verhältnis zur Erwartung: darüber frei, darunter bedeckt
PROOF_KWH = 1.0         # so viel erwarteter Ertrag, bevor der Vergleich etwas aussagt
SNOW_YIELD = 0.05       # Rest, der durch den Schnee kommt
KEEP_S = 2 * HOUR       # so lange gilt ein Ergebnis, wenn das Nachrechnen scheitert
KEYS = {"irr": "pv_irradiance", "temp": "pv_temperature", "rain": "pv_precipitation"}


# --- Rechnen ----------------------------------------------------------------------------------

def learn(pv: dict[int, float], irr: dict[int, float], tz, now: float, skip: set | None = None) -> dict | None:
    """Ertrag in kWh je Wh/m²: {"k": gesamt, "h": je Stunde des Tages}. skip: Tage mit Schnee."""
    skip = skip or set()
    days: dict = {}
    for t, i in irr.items():
        if t in pv and i > 0 and t + HOUR <= now:
            d = datetime.fromtimestamp(t, tz)
            days.setdefault(d.date(), []).append((d.hour, i, pv[t]))
    today = datetime.fromtimestamp(now, tz).date()
    use = {d: rows for d, rows in days.items() if d not in skip and sum(r[1] for r in rows) >= 20}
    if len(use) < MIN_DAYS:
        return None
    top = bot = 0.0
    hrs: dict[int, list[float]] = {}
    for d, rows in use.items():
        w = 0.5 ** ((today - d).days / HALF_LIFE)
        for h, i, p in rows:
            top += w * p
            bot += w * i
            acc = hrs.setdefault(h, [0.0, 0.0])
            acc[0] += w * p
            acc[1] += w * i
    if top <= 0:
        return None
    k = top / bot
    return {"k": k, "h": {h: (a + k * PRIOR_WH) / (b + PRIOR_WH) for h, (a, b) in hrs.items()}, "days": len(use)}


def first_guess(pv: dict[int, float], irr: dict[int, float], tz, now: float) -> float | None:
    """Ertrag je Einstrahlung, bevor die Schneetage bekannt sind: oberes Drittel der Tage, das kein Schnee sein kann."""
    days: dict = {}
    for t, i in irr.items():
        if t in pv and t + HOUR <= now:
            acc = days.setdefault(datetime.fromtimestamp(t, tz).date(), [0.0, 0.0])
            acc[0] += pv[t]
            acc[1] += i
    q = sorted(p / i for p, i in days.values() if i >= 100)
    return q[int(len(q) * 0.65)] if len(q) >= MIN_DAYS else None


def expect(k: dict, t: int, irr: float, tz) -> float:
    return max(0.0, irr) * k["h"].get(datetime.fromtimestamp(t, tz).hour, k["k"])


def snow(hours: list[int], temp: dict, rain: dict, pv: dict, exp: dict, now: float) -> dict[int, bool]:
    """Je Stunde, ob Schnee auf den Modulen liegt. Vergangene Stunden werden am Ertrag geprüft."""
    out: dict[int, bool] = {}
    mm = thaw = want = got = 0.0
    cold = 0             # Stunden seit dem letzten Frost
    for t in hours:
        c, r = temp.get(t), rain.get(t) or 0.0
        if c is not None:
            cold = 0 if c <= 1.0 else cold + 1
            if r > 0 and c <= SNOW_T:
                mm = min(20.0, mm + r)
                thaw = 0.0
                if r >= 0.3:
                    want = got = 0.0        # frischer Schnee: der Vergleich beginnt neu
            elif c > 0 and mm:
                thaw += c
                if thaw >= THAW_CH:
                    mm = thaw = 0.0
        if t + HOUR <= now and t in pv and t in exp:
            want += exp[t]
            got += pv[t]
            if (want >= PROOF_KWH or got >= PROOF_KWH) and want > 0:
                if got >= FREE * want:
                    mm = thaw = 0.0
                elif got < COVERED * want and cold <= 24:
                    mm = max(mm, 2 * SNOW_MM)
                want = got = 0.0
        out[t] = mm >= SNOW_MM
    return out


def analyse(pv: dict[int, float], irr: dict[int, float], temp: dict[int, float], rain: dict[int, float], tz, now: float) -> dict | None:
    """Gelernte Werte und Schnee je Stunde. Alle Reihen: {Stundenbeginn: Wert}, Vergangenheit und Vorhersage zusammen."""
    k0 = first_guess(pv, irr, tz, now)
    if not k0:
        return None
    hours = sorted(set(irr) | set(temp))
    k = {"k": k0, "h": {}, "days": 0}
    lying: dict[int, bool] = {}
    for _ in range(2):          # erst grob, dann mit den Werten ohne Schneetage
        exp = {t: expect(k, t, i, tz) for t, i in irr.items()}
        lying = snow(hours, temp, rain, pv, exp, now)
        skip = {datetime.fromtimestamp(t, tz).date() for t, on in lying.items() if on and irr.get(t, 0) > 0 and t < now}
        k = learn(pv, irr, tz, now, skip) or k
    exp = {t: expect(k, t, i, tz) for t, i in irr.items()}
    return {"k": k, "snow": snow(hours, temp, rain, pv, exp, now), "exp": exp}


def build(pv: dict[int, float], a: dict, tz, now: float, kwp: float) -> dict:
    """Kurve und Tagessummen für heute und morgen: vergangene Stunden gemessen, kommende vorhergesagt."""
    start = datetime.fromtimestamp(now, tz).replace(hour=0, minute=0, second=0, microsecond=0)
    days = [start + timedelta(days=n) for n in range(3)]
    watts, sums, plain = [], [0.0, 0.0], [0.0, 0.0]
    cur = int(now // HOUR * HOUR)
    for n in range(2):
        t, end = int(days[n].timestamp()), int(days[n + 1].timestamp())
        while t < end:
            full = min(a["exp"].get(t, 0.0), max(kwp, 0.1))
            val = full * SNOW_YIELD if a["snow"].get(t) else full
            left = 1.0 if t > cur else 0.0 if t < cur else 1 - (now - cur) / HOUR
            done = pv.get(t, 0.0) if t <= cur else 0.0
            sums[n] += done + val * left
            plain[n] += done + full * left
            # Punkt in der Mitte der Stunde, dazwischen wird gerade verbunden
            watts.append([datetime.fromtimestamp(t + HOUR // 2, tz).isoformat(), round((done if t < cur else val) * 1000)])
            t += HOUR
    lying = bool(a["snow"].get(cur))
    until = next((t for t in sorted(a["snow"]) if t > cur and not a["snow"][t]), None) if lying else None
    comes = None if lying else next((t for t in sorted(a["snow"]) if cur < t < cur + 48 * HOUR and a["snow"][t]), None)
    return {"watts": watts, "today": round(sums[0], 1), "tomorrow": round(sums[1], 1),
            "plain_today": round(plain[0], 1), "plain_tomorrow": round(plain[1], 1),
            "snow": lying, "snow_until": until * 1000 if until else None, "snow_from": comes * 1000 if comes else None, "days": a["k"]["days"]}


def check(pv: dict[int, float], a: dict, tz, now: float, days: int = 60) -> list[dict]:
    """Rückblick je Tag: erwartet nach Einstrahlung, mit Schnee, tatsächlich."""
    out: dict = {}
    for t, e in a["exp"].items():
        if now - days * 86400 <= t and t + HOUR <= now and t in pv:
            r = out.setdefault(datetime.fromtimestamp(t, tz).strftime("%Y-%m-%d"), [0.0, 0.0, 0.0, 0])
            on = a["snow"].get(t)
            r[0] += e
            r[1] += e * SNOW_YIELD if on else e
            r[2] += pv[t]
            r[3] += bool(on)
    return [{"d": d, "plain": round(p, 2), "exp": round(e, 2), "real": round(r, 2), "snow_h": n} for d, (p, e, r, n) in sorted(out.items())]


# --- Daten holen ------------------------------------------------------------------------------

def series(st: dict | None) -> dict[int, float]:
    """Vorhersage aus dem Attribut data: [{datetime, value}]."""
    out = {}
    for row in ((st or {}).get("attributes") or {}).get("data") or []:
        try:
            out[int(datetime.fromisoformat(str(row["datetime"]).replace("Z", "+00:00")).timestamp() // HOUR * HOUR)] = float(row["value"])
        except (KeyError, TypeError, ValueError):
            continue
    return out


def pv_hours(slots: list[dict]) -> dict[int, float]:
    out: dict[int, float] = {}
    for s in slots:
        t = s["t"] // HOUR * HOUR
        out[t] = out.get(t, 0.0) + s["pv"] * s["h"]
    return out


class PvForecast:
    def __init__(self, ha: Any, settings: Any):
        self.ha = ha
        self.settings = settings
        self.result: dict | None = None
        self.at = 0.0
        self.error = ""
        self.review: list[dict] = []
        self._poke = asyncio.Event()

    def ids(self, cfg: dict) -> dict[str, str]:
        return {k: next((i for i in _ids(cfg["entities"].get(v)) if i.startswith("sensor.")), "") for k, v in KEYS.items()}

    def current(self, cfg: dict) -> dict | None:
        """Gültiges Ergebnis oder None, dann gilt die bisherige Prognose."""
        if not cfg["pv_forecast"]["adjust"] or not self.result or time.time() - self.at > KEEP_S:
            return None
        return self.result

    def status(self, cfg: dict) -> dict:
        r = self.current(cfg)
        return {"adjust": cfg["pv_forecast"]["adjust"], "ready": all(self.ids(cfg).values()), "active": r is not None, "error": self.error,
                **({k: r[k] for k in ("plain_today", "plain_tomorrow", "snow", "snow_until", "snow_from", "days")} if r else {})}

    def apply(self, data: dict, cfg: dict) -> None:
        """Eigene Prognose in den Stand für die Oberfläche setzen."""
        r = self.current(cfg)
        if r:
            data["forecast"]["watts"] = r["watts"]
            data["energy"]["pv_forecast_today"], data["energy"]["pv_forecast_tomorrow"] = r["today"], r["tomorrow"]
        data["pv_forecast"] = self.status(cfg)

    async def refresh(self, cfg: dict) -> None:
        ids = self.ids(cfg)
        if not all(ids.values()):
            self.result, self.error, self.review = None, "", []
            return
        now = time.time()
        slots, tz = await energy_log.load(self.ha, cfg)
        raw = await self.ha.command({"type": "recorder/statistics_during_period", "start_time": datetime.fromtimestamp(now - LEARN_DAYS * 86400).astimezone().isoformat(),
                                     "end_time": datetime.fromtimestamp(now).astimezone().isoformat(),
                                     "statistic_ids": sorted(set(ids.values())), "period": "hour", "types": ["mean"]}, timeout=60) or {}
        rows: dict[str, dict[int, float]] = {}
        for k, sid in ids.items():
            past = {energy_log._epoch(r["start"]): float(r["mean"]) for r in raw.get(sid) or [] if isinstance(r.get("mean"), (int, float))}
            ahead = {t: v for t, v in series(self.ha.states.get(sid)).items() if t not in past}
            rows[k] = {**past, **ahead}
            if not any(t > now for t in ahead):
                self.error = "Wettervorhersage gerade nicht verfügbar"
                return
        pv = pv_hours(slots)
        a = await asyncio.to_thread(analyse, pv, rows["irr"], rows["temp"], rows["rain"], tz, now)
        if a is None or a["k"]["days"] < MIN_DAYS:
            self.result, self.error = None, "Noch zu wenige Messwerte zum Lernen"
            return
        self.result, self.at, self.error = build(pv, a, tz, now, float(cfg["system"]["pv_kwp"])), now, ""
        self.review = check(pv, a, tz, now)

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
                log.warning("Solarprognose: %s", self.error)
            try:
                await asyncio.wait_for(self._poke.wait(), timeout=wait)
            except asyncio.TimeoutError:
                pass
            self._poke.clear()
