"""Lernt, auf wie viel Ampere die Wallbox selbst begrenzt (z. B. durch das Limit in der KEBA-App).

Der Modbus-Wert "Maximalstrom" folgt dem Sollwert der Lastmanagement-Automation. Nur wenn die Automation
sicher den Höchststrom anfordert (Sofortladen oder Preis unter der Preisgrenze), zeigt ein niedrigerer Wert
eine Begrenzung der Wallbox. Der gelernte Wert bleibt gespeichert, bis er bei der nächsten solchen Ladung
neu gemessen wird. Ändert man das Limit in der KEBA-App, wird es so automatisch übernommen.
"""
from __future__ import annotations

import json
import logging
import time
from pathlib import Path

log = logging.getLogger("bed.wblimit")

SETTLE_S = 120   # so lange muss die Bedingung durchgehend gelten, damit Übergangswerte nicht zählen
TOLERANCE_A = 0.15


class WbLimit:
    def __init__(self, directory: Path) -> None:
        self.path = Path(directory) / "wallbox_limit.json"
        self.cap: float | None = None
        self.since: float | None = None
        try:
            self.cap = json.loads(self.path.read_text(encoding="utf-8")).get("cap_a")
        except (OSError, ValueError, AttributeError):
            pass

    def update(self, data: dict, now: float | None = None) -> float | None:
        now = time.time() if now is None else now
        w, ctl = data.get("wallbox") or {}, (data.get("wallbox") or {}).get("ctl") or {}
        try:
            cmd = float(ctl["max_strom"]["state"])
            seen = w.get("max_current")
            limit_ct = float(ctl["max_preis"]["state"])
        except (KeyError, TypeError, ValueError):
            self.since = None
            return self.cap
        price = (data.get("price") or {}).get("now")
        cheap = bool(w.get("plan_now")) if ctl.get("automatik", {}).get("state") == "on" else (price is not None and price <= limit_ct)
        full = ctl.get("sofort", {}).get("state") == "on" or cheap
        ok = bool(w.get("plugged")) and bool(w.get("enabled")) and full and isinstance(seen, (int, float)) and seen >= 6
        if not ok:
            self.since = None
            return self.cap
        if self.since is None:
            self.since = now
        if now - self.since < SETTLE_S:
            return self.cap
        new = round(float(seen), 1) if seen < cmd - TOLERANCE_A else None
        if new != self.cap:
            self.cap = new
            try:
                self.path.write_text(json.dumps({"cap_a": new}), encoding="utf-8")
            except OSError as exc:
                log.warning("Wallbox-Limit nicht gespeichert: %s", exc)
        return self.cap
