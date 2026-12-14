"""Kartenkacheln von OpenStreetMap über den Server holen.

OpenStreetMap sperrt Browser-Anfragen ohne passende Referer-Angabe ("Access blocked"), was hinter dem HA-Ingress
passiert. Die Nutzungsregeln verlangen einen erkennbaren User-Agent und Zwischenspeicherung. Beides erledigt der
Server hier: er holt jede Kachel höchstens einmal und merkt sie sich.
"""
from __future__ import annotations

import logging
import os
import tempfile
from pathlib import Path

import aiohttp

log = logging.getLogger("bed.tiles")

UPSTREAM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
USER_AGENT = f"BetterEnergyDashboard/{os.environ.get('BED_VERSION', 'dev')} (+https://github.com/rice412/better-energy-dashboard)"
CACHE_DIR = Path(tempfile.gettempdir()) / "bed-tiles"
MAX_FILES = 3000  # reicht für viele Kartenausschnitte, ein paar Dutzend MB

_session: aiohttp.ClientSession | None = None


def valid(z: int, x: int, y: int) -> bool:
    return 0 <= z <= 19 and 0 <= x < 2 ** z and 0 <= y < 2 ** z


async def get(z: int, x: int, y: int) -> bytes | None:
    """PNG der Kachel oder None, wenn sie nicht erreichbar ist."""
    if not valid(z, x, y):
        return None
    path = CACHE_DIR / f"{z}-{x}-{y}.png"
    try:
        return path.read_bytes()
    except OSError:
        pass
    global _session  # noqa: PLW0603
    if _session is None or _session.closed:
        _session = aiohttp.ClientSession(headers={"User-Agent": USER_AGENT}, timeout=aiohttp.ClientTimeout(total=15))
    try:
        async with _session.get(UPSTREAM.format(z=z, x=x, y=y)) as resp:
            if resp.status != 200 or "image" not in resp.headers.get("content-type", ""):
                log.warning("Kachel %s/%s/%s: HTTP %s", z, x, y, resp.status)
                return None
            body = await resp.read()
    except Exception as exc:  # noqa: BLE001
        log.warning("Kachel %s/%s/%s nicht ladbar: %s", z, x, y, exc)
        return None
    try:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        files = sorted(CACHE_DIR.iterdir(), key=lambda f: f.stat().st_mtime)
        for old in files[: max(0, len(files) - MAX_FILES + 1)]:
            old.unlink(missing_ok=True)
        path.write_bytes(body)
    except OSError:
        pass
    return body
