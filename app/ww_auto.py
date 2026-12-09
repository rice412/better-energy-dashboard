"""Warmwasser nach Strompreis: bei günstigem Strom die Solltemperatur anheben, sonst auf Normal zurück.

Geschaltet wird ausschließlich number.boiler_wwseltemp, und zwar über control.apply
(Freigabeliste, Grenzen und Protokoll gelten wie bei der Handsteuerung).
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime
from pathlib import Path

from . import control
from .compute import _float, _ids, power_w, price_now_ct, price_series
from .ha import HAClient
from .settings import Settings

log = logging.getLogger("bed.ww")

SETPOINT = "number.boiler_wwseltemp"
PRICE_HYST_CT = 0.5     # Preis darf so viel über die Grenze steigen, bevor wieder abgeschaltet wird
SURPLUS_KEEP = 0.6      # Überschuss darf bis auf diesen Anteil der Schwelle fallen
INTERVAL_S = 30
RETRY_S = 300           # nach einem Fehler so lange warten


def plan_codes(series: dict, w: dict) -> str:
    """Boost-Plan für heute und morgen, ein Zeichen je Preisfeld (heute zuerst, dann morgen).

    "2" = gehört zu den günstigsten ``plan_hours`` Stunden des Tages, "1" = nur Preis höchstens Grenze, "0" = kein Boost.
    Fehlt der Preis für heute, gibt es keinen Plan (die Zuordnung zur Uhrzeit wäre sonst falsch).
    """
    hours = float(w.get("plan_hours") or 0)
    limit = float(w["limit_ct"])
    if len(series.get("today") or []) < 24:
        return ""
    out = []
    for key in ("today", "tomorrow"):
        arr = series.get(key) or []
        if len(arr) < 24:
            break
        k = round(hours * len(arr) / 24)
        top = set(sorted(range(len(arr)), key=lambda i: (arr[i], i))[:k]) if k > 0 else set()
        out.append("".join("2" if i in top else "1" if p <= limit else "0" for i, p in enumerate(arr)))
    return "".join(out)


def day_start_ms(states: dict, spec) -> int:
    """Beginn des ersten Preisfelds von heute (ms). Aus dem Zeitstempel des Preises, sonst lokale Mitternacht."""
    for eid in _ids(spec):
        raw = ((states.get(eid) or {}).get("attributes") or {}).get("today") or []
        if raw and isinstance(raw[0], dict):
            for key in ("startsAt", "start_time", "start", "from"):
                val = raw[0].get(key)
                if isinstance(val, str):
                    try:
                        return int(datetime.fromisoformat(val).timestamp() * 1000)
                    except ValueError:
                        pass
        break
    now = datetime.now().astimezone()
    return int(now.replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)


def decide(w: dict, price: float | None, export_w: float | None, boost_now: bool, planned: bool = False) -> tuple[bool, str]:
    """Soll geboostet werden? Gibt (ja/nein, Begründung) zurück. Mit Hysterese gegen Flattern."""
    limit = float(w["limit_ct"])
    keep = limit + (PRICE_HYST_CT if boost_now else 0.0)
    if price is not None and price <= keep:
        return True, f"Preis {price:.1f} ct liegt bei höchstens {limit:g} ct"
    if planned:
        return True, f"Günstigste {fmt_h(w.get('plan_hours'))} des Tages" + (f" (Preis {price:.1f} ct)" if price is not None else "")
    surplus = int(w.get("pv_surplus_w") or 0)
    if surplus > 0 and export_w is not None:
        need = surplus * (SURPLUS_KEEP if boost_now else 1.0)
        if export_w >= need:
            return True, f"PV-Überschuss {export_w / 1000:.1f} kW"
    if price is None:
        return False, "Kein Strompreis verfügbar"
    return False, f"Preis {price:.1f} ct liegt über {limit:g} ct"


def fmt_h(h) -> str:
    h = float(h or 0)
    return f"{h:g} Stunde" if h == 1 else f"{h:g} Stunden".replace(".", ",")


class WwAuto:
    def __init__(self, ha: HAClient, settings: Settings, state_dir: Path):
        self.ha = ha
        self.settings = settings
        self.file = Path(state_dir) / ".ww_auto.json"
        self.boost: bool | None = None
        self.changed_at = 0.0
        self.reason = ""
        self.error = ""
        self.target: float | None = None
        self._retry_at = 0.0
        self._poke = asyncio.Event()
        self.active = self._load_active()

    # -- Zustand über Neustarts: nur "habe ich die Solltemperatur übernommen?" ------------
    def _load_active(self) -> bool:
        try:
            return bool(json.loads(self.file.read_text()).get("active"))
        except (OSError, ValueError):
            return False

    def _save_active(self, value: bool) -> None:
        self.active = value
        try:
            self.file.write_text(json.dumps({"active": value}))
        except OSError as exc:
            log.warning("Zustand nicht speicherbar: %s", exc)

    # -- Anzeige ----------------------------------------------------------------------------
    def plan(self, cfg: dict) -> dict:
        """Geplante Boost-Felder für die Anzeige (wird nur aus Preisen und Einstellungen berechnet)."""
        spec = cfg["entities"]["price_series"]
        codes = plan_codes(price_series(self.ha.states, spec), cfg["ww_auto"])
        return {"t0": day_start_ms(self.ha.states, spec) if codes else None, "codes": codes}

    def status(self) -> dict:
        cfg = self.settings.get()
        w = cfg["ww_auto"]
        plan = self.plan(cfg)
        on = bool(w["enabled"]) and self.boost is not None
        if w["enabled"] and self.boost is None:
            return {"mode": "wait", "reason": "", "target": None, "hold_left": 0, "error": self.error, "plan": plan}
        hold = max(0, int((self.changed_at + w["hold_min"] * 60 - time.time()) / 60) + 1) if on and self.changed_at else 0
        return {
            "plan": plan,
            "mode": ("boost" if self.boost else "normal") if on else "off",
            "reason": self.reason if on else "",
            "target": self.target if on else None,
            "hold_left": hold,
            "error": self.error,
        }

    # -- Ablauf -----------------------------------------------------------------------------
    async def _set(self, cfg: dict, value: float) -> bool:
        try:
            await control.apply(self.ha, cfg, SETPOINT, value)
        except control.ControlError as exc:
            self.error = exc.message
            self._retry_at = time.time() + RETRY_S
            log.warning("Warmwasser-Automatik: Solltemperatur nicht gesetzt: %s", exc.message)
            return False
        self.error = ""
        return True

    async def tick(self) -> None:
        cfg = self.settings.get()
        w, e = cfg["ww_auto"], cfg["entities"]
        if not self.ha.connected:
            return
        now = time.time()
        if not (w["enabled"] and cfg["system"].get("control_enabled", True)):
            if self.active:  # Automatik wurde ausgeschaltet: wieder auf die normale Temperatur
                if now < self._retry_at:
                    return
                if cfg["system"].get("control_enabled", True):
                    if not await self._set(cfg, w["base_temp"]):
                        return
                    log.info("Warmwasser-Automatik aus: Solltemperatur zurück auf %s °C", w["base_temp"])
                self._save_active(False)
            self.boost = None
            self.error = ""
            return
        if now < self._retry_at:
            return
        states = self.ha.states
        price = price_now_ct(states, e["price_now"])
        export = power_w(states, e["grid_export_power"])
        planned = False
        plan = self.plan(cfg)
        if plan["codes"] and float(w.get("plan_hours") or 0) > 0:
            dur_ms = 86400000 / (len(price_series(states, e["price_series"])["today"]) or 96)
            idx = int((now * 1000 - plan["t0"]) // dur_ms)
            planned = 0 <= idx < len(plan["codes"]) and plan["codes"][idx] == "2"
        want, reason = decide(w, price, export, bool(self.boost), planned)
        if self.boost is not None and want != self.boost and now - self.changed_at < w["hold_min"] * 60:
            want, reason = self.boost, reason + " (Umschalten wartet)"
        base = float(w["base_temp"])
        target = max(base, float(w["boost_temp"])) if want else base
        if want != self.boost:
            log.info("Warmwasser-Automatik: %s -> %.0f °C (%s)", "Boost" if want else "Normal", target, reason)
            self.changed_at = now
            self.ha.changed.set()
        self.boost, self.reason, self.target = want, reason, target
        current = _float(states.get(SETPOINT))
        if current is None:
            return
        if abs(current - target) >= 0.5 or not self.active:
            if abs(current - target) >= 0.5 and not await self._set(cfg, target):
                return
            self._save_active(True)
            self.ha.changed.set()

    def poke(self) -> None:
        """Einstellungen wurden geändert: nicht auf den nächsten Takt warten."""
        self._poke.set()

    async def run(self) -> None:
        while True:
            try:
                await self.tick()
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001
                log.exception("Warmwasser-Automatik: Fehler")
            self.ha.changed.set()
            try:
                await asyncio.wait_for(self._poke.wait(), timeout=INTERVAL_S)
            except asyncio.TimeoutError:
                pass
            self._poke.clear()
