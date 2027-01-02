"""Fahrplan der Hausbatterie: Vorschau, wann sie lädt, hält und entlädt, und der gelernte Hausverbrauch für die Automation.

Geschaltet wird die Batterie weiterhin von der Automation "Preis-Arbitrage" in Home Assistant. ``decide`` bildet deren
Regeln nach; ändert sich die Automation, muss diese Funktion mitziehen. Die App schreibt höchstens den Helfer
"Hausverbrauch" (entities.ectl_verbrauch), und nur wenn "Verbrauch lernen" eingeschaltet ist.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import time
from datetime import datetime
from pathlib import Path
from typing import Any

from . import control, energy_log
from .compute import _float, _ids, day_start_ms, flag, number, price_series, pv_forecast_watts, text
from .ha import HAClient
from .settings import Settings

log = logging.getLogger("bed.batterie")

MAX_DIS_KW = 4.5       # was der Wechselrichter höchstens aus der Batterie liefert
KW_MIN, KW_MAX = 0.2, 5.0
AUTO_MODES = ("Self Use", "Back-up", "Force Charge")   # in anderen Betriebsarten greift die Automation nicht ein


# --- Regeln der Automation --------------------------------------------------------------------

def _end(hor: list[float], spread: float) -> int:
    """Erster Abschnitt, in dem sich Nachladen wieder lohnt: bis dahin muss der Vorrat reichen."""
    n = len(hor)
    tail = [0.0] * n
    top = -math.inf
    for i in range(n - 1, -1, -1):
        top = max(top, hor[i])
        tail[i] = top
    high = hor[0]
    for i in range(1, n):
        if high - hor[i] >= spread / 2 and tail[i] - hor[i] >= spread:
            return i
        high = max(high, hor[i])
    return n


def decide(hor: list[float], soc: float, p: dict, kw: float, h: float = 0.25) -> str:
    """'laden', 'halten' oder 'frei' für den ersten Abschnitt. hor: Preise in ct ab jetzt, höchstens 24 Stunden."""
    n = len(hor)
    if not n:
        return "frei"
    now, top = hor[0], max(hor)
    peak = hor.index(top)
    before = sorted(hor[:peak + 1])
    need = math.ceil(round(max(0.0, (p["target"] - soc) / 100 * p["cap"]) / (p["charge_kw"] * h), 6))
    if n >= 8 and peak > 0 and top - before[0] >= p["spread"] and soc < p["target"] and need > 0 and now <= before[min(need, len(before)) - 1]:
        return "laden"
    if not p["hold"]:
        return "frei"
    dear = sorted(hor[:_end(hor, p["spread"])], reverse=True)
    reserve = math.ceil(round(max(0.0, soc - p["min"]) / 100 * p["cap"] / (max(kw, KW_MIN) * h), 6))
    limit = -100.0 if reserve >= len(dear) else dear[max(reserve - 1, 0)] - 1.0
    return "halten" if now < limit else "frei"


def needed_kw(hor: list[float], net: list[float], soc: float, p: dict, h: float = 0.25) -> float:
    """Verbrauchswert, mit dem die Automation genau so viele teure Abschnitte reserviert, wie der Vorrat laut Profil reicht.

    net: erwarteter Bedarf aus der Batterie je Abschnitt in kW (Verbrauch minus Sonne).
    """
    if not hor:
        return 1.0
    end = _end(hor, p["spread"])
    order = sorted(range(end), key=lambda i: -hor[i])
    usable = max(0.0, soc - p["min"]) / 100 * p["cap"]
    if usable < 0.3:                      # fast leer: Durchschnitt der teuersten zwei Stunden
        usable = sum(net[i] for i in order[:round(2 / h)]) * h
    used = hours = 0.0
    for i in order:
        used += net[i] * h
        hours += h
        if used >= usable:
            break
    return max(KW_MIN, min(KW_MAX, used / hours)) if hours else 1.0


# --- Vorschau ---------------------------------------------------------------------------------

def pv_curve(watts: list[list], tz) -> list[tuple[float, float]]:
    out = []
    for ts, w in watts:
        try:
            d = datetime.fromisoformat(ts)
        except ValueError:
            continue
        out.append(((d if d.tzinfo else d.replace(tzinfo=tz)).timestamp(), w / 1000))
    return sorted(out)


def pv_at(curve: list[tuple[float, float]], t: float) -> float:
    for (a, x), (b, y) in zip(curve, curve[1:]):
        if a <= t < b:
            return x + (y - x) * (t - a) / (b - a)
    return 0.0


def simulate(prices: list[tuple[float, float, float]], soc: float, p: dict, load_of, pv_of, learn: bool, now: float) -> list[dict]:
    """Rechnet die Automation Abschnitt für Abschnitt voraus. prices: [(Beginn, Dauer h, ct)], beginnend mit dem laufenden."""
    out = []
    h = prices[0][1] if prices else 0.25
    per_day = round(24 / h)
    loads = [load_of(t + h * 1800) for t, _, _ in prices]
    pvs = [pv_of(t + h * 1800) for t, _, _ in prices]
    cts = [c for _, _, c in prices]
    inv = 1 - p["loss"] / 100
    nets = [max(0.0, a - b) / inv for a, b in zip(loads, pvs)]
    hand = p.get("hand", "")      # von Hand gewählt: "laden" gilt bis zum Ziel, "halten" bis auf Weiteres
    for i, (t, _, ct) in enumerate(prices):
        left = min(h, max(0.0, (t + h * 3600 - now) / 3600)) if i == 0 else h
        hor = cts[i:i + per_day]
        kw = needed_kw(hor, nets[i:i + per_day], soc, p, h) if learn else p["kw"]
        if hand == "laden" and soc >= p["target"] - 0.05:
            hand = ""
        mode = (hand or decide(hor, soc, p, kw, h)) if p["active"] else "frei"
        before, load, pv = soc, loads[i], pvs[i]
        room = max(0.0, (p["max"] - soc) / 100 * p["cap"])
        sun = max(0.0, pv - load)
        flow = 0.0         # kWh in die Batterie, negativ = heraus
        if mode == "laden":
            want = max(0.0, (p["target"] - soc) / 100 * p["cap"])
            flow = min(want, p["charge_kw"] * inv * left)
        elif sun > 0:
            flow = min(room, sun * inv * left)
        elif mode == "frei":
            have = max(0.0, (soc - p["min"]) / 100 * p["cap"])
            flow = -min(have, min(nets[i], MAX_DIS_KW) * left)
        soc = max(0.0, min(100.0, soc + flow / p["cap"] * 100))
        # Anzeige: "frei" heißt entladen, solange wirklich etwas herauskommt
        shown = mode if mode == "laden" else "sonne" if flow > 0.01 else "entladen" if flow < -0.01 else "leer" if soc <= p["min"] + 1 else "halten" if mode == "halten" else "bereit"
        out.append({"t": int(t * 1000), "ct": ct, "m": shown, "soc0": round(before, 1), "soc": round(soc, 1), "load": round(load, 2), "pv": round(pv, 2), "kwh": round(flow, 3)})
    return out


def params(states: dict, cfg: dict) -> dict:
    e = cfg["entities"]

    def num(key: str, default: float) -> float:
        v = number(states, _ids(e.get(key))[:1])
        return default if v is None else v

    mode = text(states, e.get("battery_mode"))
    on = flag(states, _ids(e.get("wallbox_ctl_aktiv"))[:1])
    auto = flag(states, _ids(e.get("ectl_arbitrage"))[:1])
    note = ""
    if auto is None:
        note = "Batterie-Automatik nicht gefunden: Vorschau ohne Laden aus dem Netz und Halten"
    elif auto is False:
        note = "Batterie-Automatik ist ausgeschaltet: Vorschau ohne Laden aus dem Netz und Halten"
    elif on is False:
        note = "Automatik für Batterie und Auto ist ausgeschaltet: Vorschau ohne Laden aus dem Netz und Halten"
    elif mode and mode not in AUTO_MODES:
        note = f"Batterie steht von Hand auf „{mode}“: Die Automation greift nicht ein, die Vorschau gilt erst wieder in „Eigenverbrauch“"
    active = auto is True and on is not False and (mode is None or mode in AUTO_MODES)
    hand = {"Jetzt laden": "laden", "Nicht entladen": "halten"}.get(text(states, _ids(e.get("ectl_modus"))[:1]) or "", "") if active else ""
    if hand:
        note = "Von Hand auf „Jetzt laden“ gestellt, danach geht es automatisch weiter" if hand == "laden" else "Von Hand auf „Nicht entladen“ gestellt, bis du wieder „Automatisch“ wählst"
    return {
        "active": active, "note": note, "hand": hand,
        "cap": max(0.5, num("ectl_akku_kwh", 8.25)), "charge_kw": max(0.1, num("ectl_ladeleistung", 4.0)), "target": num("ectl_ziel_soc", 80.0),
        "min": num("ectl_min_soc_normal", 15.0), "max": num("battery_max_soc", 100.0), "spread": num("ectl_min_spread", 15.0), "kw": max(KW_MIN, num("ectl_verbrauch", 1.0)),
        "hold": flag(states, _ids(e.get("ectl_halten"))[:1]) is True, "loss": cfg["battery_plan"]["inverter_loss"],
    }


def price_slots(states: dict, cfg: dict, now: float) -> list[tuple[float, float, float]]:
    """Preisabschnitte ab dem laufenden. Sind die Werte noch von gestern, gelten die für morgen gemeldeten als heute."""
    spec = cfg["entities"]["price_series"]
    ser = price_series(states, spec)
    t0 = day_start_ms(states, spec) / 1000
    out = []
    for i, key in enumerate(("today", "tomorrow")):
        arr = ser[key]
        if arr:
            h = 24 / len(arr)
            out += [(t0 + i * 86400 + n * h * 3600, h, ct) for n, ct in enumerate(arr)]
    return [s for s in out if s[0] + s[1] * 3600 > now]


def blocks(rows: list[dict], h: float) -> list[dict]:
    """Gleiche Abschnitte zu Zeilen für die Liste zusammenfassen."""
    out: list[dict] = []
    for r in rows:
        if out and out[-1]["m"] == r["m"]:
            b = out[-1]
            b["end"], b["soc1"] = r["t"] + int(h * 3600e3), r["soc"]
            b["kwh"] += r["kwh"]
            b["_ct"].append(r["ct"])
        else:
            out.append({"m": r["m"], "start": r["t"], "end": r["t"] + int(h * 3600e3), "soc0": r["soc0"], "soc1": r["soc"], "kwh": r["kwh"], "_ct": [r["ct"]]})
    return [{**{k: v for k, v in b.items() if k != "_ct"}, "kwh": round(b["kwh"], 2), "ct": round(sum(b["_ct"]) / len(b["_ct"]), 1)} for b in out]


# --- Lernen und Oberfläche --------------------------------------------------------------------

class BatteryPlan:
    def __init__(self, ha: HAClient, settings: Settings, state_dir: Path, pv: Any = None):
        self.ha = ha
        self.pv = pv          # Solarprognose mit Wetter und Schnee (app/pv_forecast.py)
        self.settings = settings
        self.file = Path(state_dir) / ".battery_plan.json"
        self.manual: float | None = self._read()     # Wert von Hand, bevor die App übernommen hat
        self.value: float | None = None
        self.error = ""
        self._quarter: int | None = None
        self._poke = asyncio.Event()

    def _read(self) -> float | None:
        try:
            v = json.loads(self.file.read_text()).get("manual")
            return float(v) if isinstance(v, (int, float)) else None
        except (OSError, ValueError, AttributeError):
            return None

    def _store(self, v: float | None) -> None:
        self.manual = v
        try:
            self.file.write_text(json.dumps({"manual": v}))
        except OSError as exc:
            log.warning("Zustand nicht speicherbar: %s", exc)

    def status(self) -> dict:
        on = bool(self.settings.view()["battery_plan"]["learn_load"])
        return {"learn": on, "value": self.value if on else None, "error": self.error if on else ""}

    async def forecast(self, cfg: dict, now: float | None = None) -> dict:
        now = now or time.time()
        slots, tz = await energy_log.load(self.ha, cfg)
        prof = energy_log.profile(slots, tz, now)
        p = params(self.ha.states, cfg)
        prices = price_slots(self.ha.states, cfg, now)
        soc = number(self.ha.states, cfg["entities"]["battery_soc"])
        own = self.pv.current(cfg) if self.pv else None
        curve = pv_curve(own["watts"] if own else pv_forecast_watts(self.ha.states, cfg["entities"]["pv_forecast_series"]), tz)
        learn = bool(cfg["battery_plan"]["learn_load"]) and prof is not None
        load_of = lambda t: energy_log.load_at(prof, t, tz, p["kw"])  # noqa: E731
        pv_of = lambda t: pv_at(curve, t)  # noqa: E731
        rows = simulate(prices, soc, p, load_of, pv_of, learn, now) if prices and soc is not None else []
        h = prices[0][1] if prices else 0.25
        want = None
        if rows and prof:
            per_day = round(24 / h)
            inv = 1 - p["loss"] / 100
            hor = prices[:per_day]
            net = [max(0.0, load_of(t + h * 1800) - pv_of(t + h * 1800)) / inv for t, _, _ in hor]
            want = round(needed_kw([c for _, _, c in hor], net, soc, p, h), 1)
        wd = datetime.fromtimestamp(now, tz)
        return {"slots": slots, "tz": tz, "params": p, "rows": rows, "h": h, "want": want, "prof": prof,
                "missing": "" if rows else ("Kein Ladestand der Batterie" if prices else "Keine Strompreise"),
                "today": prof["kw"][wd.weekday()] if prof else None, "tomorrow": prof["kw"][(wd.weekday() + 1) % 7] if prof else None}

    async def overview(self, cfg: dict) -> dict:
        f = await self.forecast(cfg)
        p, slots = f["params"], f["slots"]
        bp = cfg["battery_plan"]
        days = energy_log.savings(slots, f["tz"], bp["feed_in_ct"], bp["inverter_loss"], p["cap"])
        return {
            "plan": {"rows": f["rows"], "blocks": blocks(f["rows"], f["h"]), "h": f["h"], "note": p["note"], "missing": f["missing"], "min": p["min"], "target": p["target"], "active": p["active"]},
            "savings": {"days": days[-31:], "months": energy_log.by_month(days), "today": datetime.now(f["tz"]).strftime("%Y-%m-%d"), "priced": bool(days)},
            "load": {"today": f["today"], "tomorrow": f["tomorrow"], "days": f["prof"]["days"] if f["prof"] else 0, "want": f["want"], "kw": p["kw"],
                     "has_helper": bool(_ids(cfg["entities"].get("ectl_verbrauch")))},
        }

    # -- Helfer nachführen ----------------------------------------------------------------------
    async def _set(self, cfg: dict, value: float) -> bool:
        try:
            await control.apply(self.ha, cfg, _ids(cfg["entities"]["ectl_verbrauch"])[0], value)
        except control.ControlError as exc:
            self.error = exc.message
            log.warning("Hausverbrauch nicht gesetzt: %s", exc.message)
            return False
        self.error = ""
        return True

    async def tick(self) -> None:
        cfg = self.settings.get()
        ids = _ids(cfg["entities"].get("ectl_verbrauch"))[:1]
        if not self.ha.connected or not cfg["system"].get("control_enabled", True):
            return
        if not cfg["battery_plan"]["learn_load"]:
            self._quarter = None
            self.value = None
            if self.manual is not None and ids and await self._set(cfg, self.manual):
                log.info("Verbrauch lernen aus: Hausverbrauch zurück auf %s kW", self.manual)
                self._store(None)
            return
        if not ids:
            self.error = "Kein Helfer für den Hausverbrauch eingestellt"
            return
        # Einmal je Viertelstunde, in deren Mitte: zum Viertelstundenwechsel rechnet die Automation selbst
        now = time.time()
        quarter = int(now // 900)
        if self._quarter is not None and (quarter == self._quarter or now % 900 < 300):
            return
        f = await self.forecast(cfg)
        if f["want"] is None:
            self.error = "Noch zu wenige Messwerte" if not f["prof"] else f["missing"]
            return
        cur = _float(self.ha.states.get(ids[0]))
        if cur is None:
            self.error = "Helfer in Home Assistant gerade nicht verfügbar"
            return
        if self.manual is None:
            self._store(cur)
        if abs(cur - f["want"]) >= 0.05 and not await self._set(cfg, f["want"]):
            return
        self.error = ""
        self.value = f["want"]
        self._quarter = quarter

    def poke(self) -> None:
        self._poke.set()

    async def run(self) -> None:
        while True:
            try:
                await self.tick()
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                self.error = str(exc)[:200]
                log.warning("Batterie-Fahrplan: %s", exc)
            self.ha.changed.set()
            try:
                await asyncio.wait_for(self._poke.wait(), timeout=60)
            except asyncio.TimeoutError:
                pass
            self._poke.clear()
