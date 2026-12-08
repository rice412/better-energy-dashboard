"""Zugriffssperre: als HA-App nur Anfragen vom Ingress (Supervisor) oder von localhost annehmen."""
from __future__ import annotations

import json
import logging
from typing import Callable, Iterable

log = logging.getLogger("bed.guard")

# Der Ingress-Proxy des Supervisors hat im internen Docker-Netz diese feste Adresse.
INGRESS_IP = "172.30.32.2"
LOCAL = ("127.0.0.1", "::1")


class IngressOnly:
    """ASGI-Schicht: weist HTTP- und WebSocket-Anfragen von anderen Adressen mit 403 ab.

    enabled()      -> ob die Sperre gerade gilt (z. B. nur als HA-App und nicht mit allow_direct_access)
    allowed        -> erlaubte Absenderadressen
    """

    def __init__(self, app, enabled: Callable[[], bool], allowed: Iterable[str] = (INGRESS_IP, *LOCAL)):
        self.app = app
        self.enabled = enabled
        self.allowed = frozenset(allowed)
        self._warned: set[str] = set()

    async def __call__(self, scope, receive, send):
        if scope["type"] in ("http", "websocket") and self.enabled():
            host = (scope.get("client") or ("", 0))[0]
            if host not in self.allowed:
                if host not in self._warned and len(self._warned) < 20:
                    self._warned.add(host)
                    log.warning("Direkter Zugriff von %s abgewiesen (nur HA-Oberfläche erlaubt)", host or "unbekannt")
                if scope["type"] == "websocket":
                    await send({"type": "websocket.close", "code": 1008})
                    return
                body = json.dumps({"detail": "Nur über die Home-Assistant-Oberfläche erreichbar"}).encode()
                await send({"type": "http.response.start", "status": 403, "headers": [
                    (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
                await send({"type": "http.response.body", "body": body})
                return
        await self.app(scope, receive, send)
