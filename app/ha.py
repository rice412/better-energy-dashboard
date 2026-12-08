"""Verbindung zu Home Assistant per WebSocket: hält alle Zustände aktuell."""
from __future__ import annotations

import asyncio
import logging
from typing import Any

import aiohttp

log = logging.getLogger("bed.ha")


class HAClient:
    def __init__(self, ws_url: str, rest_url: str, token: str):
        self.ws_url = ws_url
        self.rest_url = rest_url
        self.token = token
        self.states: dict[str, dict] = {}
        self.connected = False
        self.changed = asyncio.Event()
        self._id = 0
        self._pending: dict[int, asyncio.Future] = {}
        self._ws: aiohttp.ClientWebSocketResponse | None = None

    # --- Verbindung -------------------------------------------------------
    async def run(self) -> None:
        backoff = 1
        while True:
            try:
                await self._session()
                backoff = 1
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001 - jede Störung führt zum Neuaufbau
                log.warning("Verbindung zu Home Assistant verloren: %s", exc)
            self.connected = False
            self._fail_pending()
            self.changed.set()
            await asyncio.sleep(backoff)
            backoff = min(30, backoff * 2)

    async def _session(self) -> None:
        if not self.token:
            raise RuntimeError("Kein Token gesetzt (HA_TOKEN bzw. SUPERVISOR_TOKEN)")
        timeout = aiohttp.ClientTimeout(total=None, connect=15)
        async with aiohttp.ClientSession(timeout=timeout) as sess:
            async with sess.ws_connect(self.ws_url, heartbeat=30, max_msg_size=0) as ws:
                self._ws = ws
                first = await ws.receive_json()
                if first.get("type") != "auth_required":
                    raise RuntimeError(f"Unerwartete Antwort: {first}")
                await ws.send_json({"type": "auth", "access_token": self.token})
                reply = await ws.receive_json()
                if reply.get("type") != "auth_ok":
                    raise RuntimeError("Anmeldung bei Home Assistant abgelehnt")
                reader = asyncio.create_task(self._reader(ws))
                try:
                    await self.command({"type": "subscribe_events", "event_type": "state_changed"})
                    states = await self.command({"type": "get_states"})
                    self.states = {s["entity_id"]: s for s in states}
                    self.connected = True
                    log.info("Mit Home Assistant verbunden, %d Entities", len(self.states))
                    self.changed.set()
                    await reader
                finally:
                    reader.cancel()
                    self._ws = None

    async def _reader(self, ws: aiohttp.ClientWebSocketResponse) -> None:
        async for msg in ws:
            if msg.type != aiohttp.WSMsgType.TEXT:
                continue
            data = msg.json()
            kind = data.get("type")
            if kind == "result":
                fut = self._pending.pop(data.get("id"), None)
                if fut and not fut.done():
                    if data.get("success"):
                        fut.set_result(data.get("result"))
                    else:
                        fut.set_exception(RuntimeError(str(data.get("error"))))
            elif kind == "event":
                ev = data.get("event", {}).get("data", {})
                eid = ev.get("entity_id")
                if not eid:
                    continue
                new = ev.get("new_state")
                if new is None:
                    self.states.pop(eid, None)
                else:
                    self.states[eid] = new
                self.changed.set()
        raise RuntimeError("WebSocket geschlossen")

    def _fail_pending(self) -> None:
        for fut in self._pending.values():
            if not fut.done():
                fut.set_exception(RuntimeError("Verbindung getrennt"))
        self._pending.clear()

    # --- Befehle ----------------------------------------------------------
    async def command(self, payload: dict[str, Any], timeout: float = 30) -> Any:
        ws = self._ws
        if ws is None:
            raise RuntimeError("Nicht verbunden")
        self._id += 1
        mid = self._id
        fut: asyncio.Future = asyncio.get_running_loop().create_future()
        self._pending[mid] = fut
        await ws.send_json({"id": mid, **payload})
        return await asyncio.wait_for(fut, timeout)

    async def call_service(self, domain: str, service: str, data: dict | None = None) -> Any:
        return await self.command(
            {"type": "call_service", "domain": domain, "service": service, "service_data": data or {}}
        )

    # --- REST (Verlauf) ---------------------------------------------------
    async def rest_get(self, path: str, params: dict | None = None) -> Any:
        headers = {"Authorization": f"Bearer {self.token}"}
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as sess:
            async with sess.get(f"{self.rest_url}{path}", headers=headers, params=params) as resp:
                resp.raise_for_status()
                return await resp.json()
