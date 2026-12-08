"""Umgebung: Verbindung zu Home Assistant und Pfade.

Als Home-Assistant-App (Supervisor) kommt das Token automatisch aus SUPERVISOR_TOKEN.
Als eigener Container (z. B. Unraid) werden HA_URL und HA_TOKEN gesetzt.
"""
from __future__ import annotations

import os
from pathlib import Path

SUPERVISOR_TOKEN = os.environ.get("SUPERVISOR_TOKEN", "").strip()

if SUPERVISOR_TOKEN:
    HA_TOKEN = SUPERVISOR_TOKEN
    HA_WS_URL = "ws://supervisor/core/websocket"
    HA_REST_URL = "http://supervisor/core/api"
else:
    _url = os.environ.get("HA_URL", "http://homeassistant.local:8123").rstrip("/")
    HA_TOKEN = os.environ.get("HA_TOKEN", "").strip()
    HA_WS_URL = _url.replace("http", "ws", 1) + "/api/websocket"
    HA_REST_URL = _url + "/api"

# Hier liegt settings.yaml. In der HA-App ist das der "addon_config"-Ordner,
# im Container ein gemountetes Volume.
CONFIG_DIR = Path(os.environ.get("BED_CONFIG_DIR", "/config"))
WEB_DIR = Path(os.environ.get("BED_WEB_DIR", Path(__file__).resolve().parent.parent / "web"))
PORT = int(os.environ.get("PORT", "8099"))
