"""Sonnenautomatik für Rollos: alle Rollos nach Sonnenhöhe öffnen und schließen.

Gelesen wird nur sun.sun (Höhe, Richtung, steigt/sinkt). Geschaltet werden ausschließlich die Rollos aus der Rollo-Liste
(home.build, ohne Gruppen und ohne die eingestellten Ausnahmen) über cover.open_cover / cover.close_cover.

Öffnen und Schließen lassen sich getrennt ein- und ausschalten.
Die Automatik schaltet genau dann, wenn eine Bedingung von „nein“ auf „ja“ wechselt (einmal je Übergang, auch nach einem
Neustart nur dann). Wer ein Rollo zwischendurch von Hand bedient, wird deshalb nicht überstimmt.
"""
from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from . import home as homemod
from .ha import HAClient
from .settings import Settings

log = logging.getLogger("bed.sun")

SUN = "sun.sun"
INTERVAL_S = 30


def _now() -> datetime:
    try:
        from zoneinfo import ZoneInfo
        return datetime.now(ZoneInfo("Europe/Berlin"))
    except Exception:  # noqa: BLE001  (keine Zeitzonendaten im Container)
        return datetime.now()


def _now_hm() -> str:
    return _now().strftime("%H:%M")


def _now_days() -> tuple[int, int]:
    """(Wochentag heute, Wochentag für das Schließen), Montag = 0. Nach Mitternacht zählt für das Schließen noch der Vorabend."""
    n = _now()
    return n.weekday(), (n - timedelta(hours=3)).weekday()


def sun_state(states: dict[str, dict]) -> dict | None:
    """Sonnenhöhe und -richtung aus sun.sun, None wenn nicht lesbar."""
    st = states.get(SUN)
    if not st or str(st.get("state")) == "unavailable":
        return None
    a = st.get("attributes") or {}
    elev, az = homemod._num(a.get("elevation")), homemod._num(a.get("azimuth"))
    if elev is None:
        return None
    return {"elevation": round(elev, 1), "azimuth": None if az is None else round(az), "rising": bool(a.get("rising")),
            "next_rising": a.get("next_rising"), "next_setting": a.get("next_setting")}


def not_before(cfg: dict, wd: int) -> str:
    """Früheste Öffnen-Uhrzeit für einen Wochentag (Montag = 0): eigene Zeit des Tages, sonst die allgemeine. Leer = keine Grenze."""
    s = cfg["sun_blinds"]
    t = (s.get("open_times") or {}).get(str(wd))
    return s["open_not_before"] if t is None else t


def conditions(cfg: dict, sun: dict, hm: str, days: tuple[int, int] | None = None) -> tuple[bool, bool]:
    """(Öffnen-Bedingung, Schließen-Bedingung). Öffnen nur morgens (Sonne steigt), Schließen nur abends (Sonne sinkt).
    days = (Wochentag heute, Wochentag fürs Schließen); None = jeder Tag."""
    s = cfg["sun_blinds"]
    day_o, day_c = days if days else (None, None)
    nb = s["open_not_before"] if day_o is None else not_before(cfg, day_o)
    opening = sun["rising"] and sun["elevation"] >= s["open_elevation"] and (not nb or hm >= nb) and (day_o is None or day_o in s["open_days"])
    closing = (not sun["rising"]) and sun["elevation"] <= s["close_elevation"] and (day_c is None or day_c in s["close_days"])
    return opening, closing


def active(cfg: dict, op: str) -> bool:
    """Ist Öffnen („open“) oder Schließen („close“) eingeschaltet? Ohne eigene Einstellung gilt der frühere gemeinsame Schalter."""
    s = cfg["sun_blinds"]
    own = s.get(f"{op}_enabled")
    return bool(s["enabled"] if own is None else own)


def skipped(cfg: dict, op: str) -> set[str]:
    """Ausnahmen für Öffnen („open“) oder Schließen („close“). Ohne eigene Liste gilt die frühere gemeinsame."""
    s = cfg["sun_blinds"]
    own = s.get(f"exclude_{op}")
    return set(s["exclude"] if own is None else own)


def targets(home: dict | None, cfg: dict, op: str = "open") -> list[str]:
    """Rollos, die die Automatik bedient: alle aus der Liste außer Gruppen und den Ausnahmen der Richtung."""
    skip = skipped(cfg, op)
    return [c["id"] for c in (home or {}).get("covers", []) if not c.get("group") and c["id"] not in skip]


class SunBlinds:
    def __init__(self, ha: HAClient, settings: Settings, reg: homemod.Registry, state_dir: Path):
        self.ha, self.settings, self.reg = ha, settings, reg
        self.file = Path(state_dir) / ".sun_blinds.json"
        self.mem: dict[str, Any] = self._load()
        self.error = ""
        self._poke = asyncio.Event()

    def _load(self) -> dict:
        try:
            data = json.loads(self.file.read_text())
            return data if isinstance(data, dict) else {}
        except (OSError, ValueError):
            return {}

    def _save(self) -> None:
        try:
            self.file.write_text(json.dumps(self.mem))
        except OSError as exc:
            log.warning("Zustand nicht speicherbar: %s", exc)

    def poke(self) -> None:
        self._poke.set()

    def status(self) -> dict:
        cfg = self.settings.view()
        sun = sun_state(self.ha.states)
        opening = closing = None
        if sun:
            opening, closing = conditions(cfg, sun, _now_hm(), _now_days())
        return {"exclude_open": sorted(skipped(cfg, "open")), "exclude_close": sorted(skipped(cfg, "close")), "open_on": active(cfg, "open"), "close_on": active(cfg, "close"), "sun": sun, "open_now": opening, "close_now": closing, "last": self.mem.get("last") or {}, "error": self.error}

    async def fire(self, op: str, ids: list[str]) -> None:
        if not ids:
            return
        service = "open_cover" if op == "open" else "close_cover"
        log.info("Sonnenautomatik: %s %d Rollos", op, len(ids))
        try:
            await self.ha.call_service("cover", service, {"entity_id": ids})
            self.error = ""
        except Exception as exc:  # noqa: BLE001
            self.error = "Home Assistant hat den Befehl nicht angenommen"
            log.warning("Sonnenautomatik: %s", exc)
            return
        self.mem.setdefault("last", {})[op] = {"at": int(time.time()), "count": len(ids)}

    async def tick(self) -> None:
        if not self.ha.connected:
            return
        cfg = self.settings.get()
        sun = sun_state(self.ha.states)
        if sun is None:
            return
        opening, closing = conditions(cfg, sun, _now_hm(), _now_days())
        prev = self.mem.get("cond")
        self.mem["cond"] = {"open": opening, "close": closing}
        go_open = opening and not (prev or {}).get("open") and active(cfg, "open")
        go_close = closing and not (prev or {}).get("close") and active(cfg, "close")
        if prev is not None and (go_open or go_close) and cfg["system"].get("control_enabled", True):
            home = homemod.build(self.ha.states, self.reg, cfg)
            if go_open:
                await self.fire("open", targets(home, cfg, "open"))
            if go_close:
                await self.fire("close", targets(home, cfg, "close"))
        self._save()

    async def run(self) -> None:
        while True:
            try:
                await self.tick()
            except Exception:  # noqa: BLE001
                log.exception("Sonnenautomatik: Fehler im Ablauf")
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(self._poke.wait(), timeout=INTERVAL_S)
            self._poke.clear()
