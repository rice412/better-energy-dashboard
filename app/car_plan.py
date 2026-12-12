"""Ladewerte für morgen: Um Mitternacht werden die eigenen Werte für den neuen Tag übernommen.

Die Preisgrenze, der Maximalstrom und das Sofortladen sind echte Helfer in Home Assistant und werden dort gesetzt
(nur über die Freigabeliste und mit den Grenzen aus control.py). Ladeziel und Fertig-bis gehören der App.
Schlägt etwas fehl, wird es beim nächsten Durchlauf erneut versucht. Danach ist der Eintrag gelöscht.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime

from . import control
from .compute import _ids
from .ha import HAClient
from .settings import Settings

log = logging.getLogger("bed.carplan")

HELPERS = {"max_preis": "wallbox_ctl_max_preis", "max_strom": "wallbox_ctl_max_strom", "sofort": "wallbox_ctl_sofort"}


async def apply_due(ha: HAClient, settings: Settings, today: str | None = None) -> str:
    """Wendet die Werte für morgen an, sobald ihr Datum erreicht ist. Gibt zurück, was passiert ist."""
    today = today or datetime.now().date().isoformat()
    cfg = settings.get()
    tom = cfg["car"].get("tomorrow")
    if not tom:
        return "none"
    date = tom.get("date", "")
    if date > today:
        return "wait"
    if date < today:
        settings.update({"car": {"tomorrow": None}})
        return "stale"
    if not ha.connected:
        return "offline"
    for key, ent_key in HELPERS.items():
        if key not in tom:
            continue
        ids = _ids(cfg["entities"].get(ent_key))
        if not ids:
            continue
        try:
            await control.apply(ha, cfg, ids[0], tom[key])
        except control.ControlError as exc:
            log.warning("Werte für morgen: %s nicht gesetzt (%s)", key, exc.message)
            if exc.status == 403:  # Steuerung aus oder nicht freigegeben: nicht endlos wiederholen
                continue
            return "retry"
    own = {k: tom[k] for k in ("target_soc", "ready_by") if k in tom}
    settings.update({"car": {**own, "tomorrow": None}})
    log.info("Werte für morgen übernommen: %s", {k: v for k, v in tom.items() if k != "date"})
    return "applied"


async def run(ha: HAClient, settings: Settings) -> None:
    while True:
        try:
            await apply_due(ha, settings)
        except Exception:  # noqa: BLE001
            log.exception("Werte für morgen: Fehler")
        await asyncio.sleep(30)
