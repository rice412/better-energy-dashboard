"""Zieht den geschätzten Akkustand ab, wenn das Auto unterwegs war.

Der Regler auf der Seite Auto setzt den Akkustand (car.soc_manual), die Wallbox rechnet beim Laden Energie
dazu. Ohne Fahrzeug-Integration weiß die App aber nicht, wie viel beim Fahren verbraucht wurde. Darum wird
beim erneuten Anstecken nach einer Fahrt der eingestellte Verbrauch je Fahrt (car.trip_kwh) abgezogen,
sonst bliebe die Schätzung nach der ersten Ladung auf dem Ladeziel stehen und die nächste Ladung würde
nie starten. Wurde der Regler erst nach dem Abziehen des Steckers gesetzt, steckt die Fahrt schon im Wert.
"""
from __future__ import annotations

import time

MIN_AWAY_S = 900  # kürzer abgesteckt zählt nicht als Fahrt (Wackler, kurzes Umstecken)


class CarTrip:
    def __init__(self) -> None:
        self.plugged: bool | None = None
        self.away_since: float | None = None

    def update(self, data: dict, cfg_car: dict, now: float | None = None) -> dict | None:
        """Gibt bei Rückkehr nach einer Fahrt die neuen Werte für car (Einstellungen) zurück, sonst None."""
        now = time.time() if now is None else now
        w = data.get("wallbox") or {}
        plugged = bool(w.get("plugged"))
        was, self.plugged = self.plugged, plugged
        if was is None:
            self.away_since = None if plugged else now
            return None
        if was and not plugged:
            self.away_since = now
            return None
        if plugged and not was:
            since, self.away_since = self.away_since, None
            manual = cfg_car.get("soc_manual")
            trip, cap = float(cfg_car.get("trip_kwh") or 0), float(cfg_car.get("battery_kwh") or 0)
            set_at = cfg_car.get("soc_set_at")
            if since is None or now - since < MIN_AWAY_S or manual is None or trip <= 0 or cap <= 0:
                return None
            if set_at is not None and set_at >= since:
                return None
            soc = (data.get("car") or {}).get("soc")
            if soc is None:
                return None
            return {
                "soc_manual": max(0, round(soc - trip / cap * 100)),
                "soc_ref_kwh": w.get("total_kwh"),
                "soc_set_at": now,
            }
        return None
