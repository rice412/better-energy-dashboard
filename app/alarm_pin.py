"""PIN für die Alarmanlage: schützt in dieser App das Unscharfschalten, das Quittieren und alle Alarm-Einstellungen.

Geprüft wird hier im Backend, die Oberfläche fragt nur ab. Gespeichert ist die PIN gehasht in einer eigenen Datei und
nicht in settings.yaml, denn die liest die Oberfläche mit und sie wird exportiert. Vergessen? Die Datei alarm_pin.json
im Konfigurationsordner löschen, dann ist der Schutz aus. In Home Assistant selbst gilt die PIN nicht.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import time
from pathlib import Path
from typing import Any, Callable, Iterable

from .compute import _ids, alarm_control_ids
from .control import ControlError

log = logging.getLogger("bed.alarm_pin")

FREE_TRIES = 5      # danach Pause nach jedem Fehlversuch
PAUSES = (60, 120, 300)     # Sekunden; begrenzt, damit niemand den Besitzer dauerhaft aussperrt
ROUNDS = 100_000
LOCKED = 423


def _valid(pin: Any) -> bool:
    return isinstance(pin, str) and re.fullmatch(r"[0-9]{4}", pin) is not None


class AlarmPin:
    def __init__(self, directory: Path, clock: Callable[[], float] = time.monotonic) -> None:
        self.path = Path(directory) / "alarm_pin.json"
        self.clock = clock
        self.fails = 0
        self.until = 0.0
        self.data: dict = {}
        try:
            d = json.loads(self.path.read_text(encoding="utf-8"))
            bytes.fromhex(d["salt"]), bytes.fromhex(d["hash"])
            self.data = {"on": bool(d.get("on")), "salt": d["salt"], "hash": d["hash"]}
        except FileNotFoundError:
            pass
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
            log.warning("PIN-Datei nicht lesbar, Schutz ist aus: %s", type(exc).__name__)

    def status(self) -> dict:
        if self.data and not self.path.exists():    # gelöscht = PIN vergessen
            self.data, self.fails, self.until = {}, 0, 0.0
        return {"on": bool(self.data.get("on")), "set": bool(self.data)}

    def _hash(self, pin: str, salt: str) -> str:
        return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), ROUNDS).hex()

    def _save(self, data: dict) -> None:
        tmp = self.path.with_suffix(".tmp")
        try:
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh)
            os.replace(tmp, self.path)
        except OSError as exc:
            log.warning("PIN nicht gespeichert: %s", exc)
            raise ControlError(500, "Die PIN konnte nicht gespeichert werden") from exc
        self.data = data

    def verify(self, pin: Any) -> None:
        """Richtige PIN oder ControlError. Falsche Eingaben zählen, fehlende nicht."""
        wait = self.until - self.clock()
        if wait > 0:
            raise ControlError(LOCKED, f"Zu viele Versuche. Bitte {int(wait) + 1} Sekunden warten")
        if pin is None:
            raise ControlError(LOCKED, "PIN erforderlich")
        if _valid(pin) and hmac.compare_digest(self._hash(pin, self.data["salt"]), self.data["hash"]):
            self.fails = 0
            return
        self.fails += 1
        if self.fails >= FREE_TRIES:
            pause = PAUSES[min(self.fails - FREE_TRIES, len(PAUSES) - 1)]
            self.until = self.clock() + pause
            log.warning("Alarm-PIN: %d Fehlversuche, Pause %d s", self.fails, pause)
            raise ControlError(LOCKED, f"Falsche PIN. Bitte {pause} Sekunden warten")
        raise ControlError(LOCKED, "Falsche PIN")

    def change(self, op: Any, pin: Any = None, new: Any = None) -> dict:
        """enable/disable mit der PIN, set für eine neue PIN. Solange der Schutz an ist, braucht set auch die alte."""
        st = self.status()
        if op == "set":
            if not _valid(new):
                raise ControlError(422, "Die PIN muss aus 4 Ziffern bestehen")
            if st["on"]:
                self.verify(pin)
            salt = secrets.token_hex(16)
            self._save({"on": True, "salt": salt, "hash": self._hash(new, salt)})
            self.fails, self.until = 0, 0.0
        elif op in ("enable", "disable"):
            if not st["set"]:
                raise ControlError(409, "Es ist noch keine PIN festgelegt")
            # Auch beim Einschalten: sonst sperrt man sich mit einer vergessenen PIN selbst aus
            self.verify(pin)
            self._save({**self.data, "on": op == "enable"})
        elif op == "check":
            if st["on"]:
                self.verify(pin)
        else:
            raise ControlError(422, "Unbekannte Aktion")
        return {"ok": True, **self.status()}

    def check_control(self, cfg: dict, states: dict, eid: str, value: Any, pin: Any) -> None:
        """Vor /api/control. Frei bleiben nur das Scharfschalten aus "Anwesend" und die Testnachricht."""
        e = cfg["entities"]
        if not self.status()["on"] or eid not in alarm_control_ids(e) or eid in _ids(e.get("alarm_test")):
            return
        if eid in _ids(e.get("alarm_zustand")) and str((states.get(eid) or {}).get("state")) in ("Anwesend", str(value)):
            return
        self.verify(pin)

    def guard(self, cfg: dict, ids: Any) -> None:
        """Andere Wege zum Schalten (eigene Karten, Automationsliste) dürfen den Schutz nicht umgehen."""
        if not self.status()["on"] or not isinstance(ids, (list, tuple)):
            return
        e = cfg["entities"]
        blocked = {*alarm_control_ids(e), *_ids(e.get("alarm_automationen"))} - set(_ids(e.get("alarm_test")))
        if any(isinstance(i, str) and i in blocked for i in ids):
            raise ControlError(LOCKED, "Durch die Alarm-PIN geschützt, bitte in der Ansicht Alarm schalten")

    def guard_labels(self, before: Iterable[str], after: Any, labels: Iterable[str]) -> None:
        if self.status()["on"] and isinstance(after, list) and any((x in before) != (x in after) for x in labels):
            raise ControlError(LOCKED, "Das Label Alarmanlage ist durch die Alarm-PIN geschützt")

    def guard_settings(self, cfg: dict, patch: Any) -> None:
        ent = patch.get("entities") if isinstance(patch, dict) else None
        if self.status()["on"] and isinstance(ent, dict) and any(str(k).startswith("alarm_") and v != cfg["entities"].get(k) for k, v in ent.items()):
            raise ControlError(LOCKED, "Die Alarm-Entitäten sind durch die Alarm-PIN geschützt")
