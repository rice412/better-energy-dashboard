"""Verbindung zu Home Assistant per WebSocket: hält alle Zustände aktuell."""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Any

import aiohttp

from .states import States

log = logging.getLogger("bed.ha")


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, timezone.utc).isoformat()


def _times(c: dict) -> dict[str, str]:
    """Zeitstempel der Kurzform: lc = letzte Änderung (gilt dann auch als letzte Aktualisierung), lu = nur aktualisiert."""
    out = {}
    if "lc" in c:
        out["last_changed"] = out["last_updated"] = _iso(c["lc"])
    if "lu" in c:
        out["last_updated"] = _iso(c["lu"])
    return out


def apply_compressed(states: dict, event: dict) -> None:
    """Ereignis von subscribe_entities einarbeiten: a = neu, c = geändert (nur die Unterschiede), r = entfernt.

    Jede Änderung legt neue dicts an, damit ein gerade gelesener Zustand sich nicht unter den Händen ändert."""
    for eid, c in (event.get("a") or {}).items():
        states[eid] = {"entity_id": eid, "state": c.get("s"), "attributes": c.get("a") or {}, **_times(c)}
    for eid, diff in (event.get("c") or {}).items():
        old = states.get(eid)
        if old is None:
            continue
        plus, minus = diff.get("+") or {}, diff.get("-") or {}
        new = {**old, **_times(plus)}
        if "s" in plus:
            new["state"] = plus["s"]
        if "a" in plus or "a" in minus:
            gone = set(minus.get("a") or ())
            new["attributes"] = {**{k: v for k, v in old["attributes"].items() if k not in gone}, **(plus.get("a") or {})}
        states[eid] = new
    for eid in event.get("r") or ():
        states.pop(eid, None)


class HAClient:
    def __init__(self, ws_url: str, rest_url: str, token: str):
        self.ws_url = ws_url
        self.rest_url = rest_url
        self.token = token
        self.states: dict[str, dict] = States()
        self.connected = False
        self.changed = asyncio.Event()
        self._id = 0
        self._pending: dict[int, asyncio.Future] = {}
        self._subs: dict[int, asyncio.Queue] = {}   # Abos mit eigener ID (z. B. WebRTC), Ereignisse landen in der Queue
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
                follow = None
                try:
                    follow = await self._load_states()
                    self.connected = True
                    log.info("Mit Home Assistant verbunden, %d Entities", len(self.states))
                    self.changed.set()
                    await reader
                finally:
                    reader.cancel()
                    if follow:
                        follow.cancel()
                    self._ws = None

    async def _load_states(self) -> asyncio.Task | None:
        """Alle Zustände laden und aktuell halten. Home Assistant schickt danach nur, was sich an einer Entität geändert hat,
        statt jedes Mal den alten und den neuen Zustand mit allen Attributen."""
        try:
            _, q = await self.subscribe({"type": "subscribe_entities"})
            first = await asyncio.wait_for(q.get(), 30)
            if not first or "a" not in first:
                raise RuntimeError("keine Zustände erhalten")
        except (RuntimeError, asyncio.TimeoutError) as exc:
            log.warning("Kurzform der Zustände nicht verfügbar (%s), nehme die ausführliche", exc)
            await self.command({"type": "subscribe_events", "event_type": "state_changed"})
            states = States()
            for s in await self.command({"type": "get_states"}):
                states[s["entity_id"]] = s
            self.states = states
            return None
        states = States()
        apply_compressed(states, first)
        self.states = states

        async def follow() -> None:
            while (event := await q.get()) is not None:
                apply_compressed(states, event)
                self.changed.set()
        return asyncio.create_task(follow())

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
            elif kind == "event" and data.get("id") in self._subs:
                self._subs[data["id"]].put_nowait(data.get("event") or {})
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
        for q in self._subs.values():
            q.put_nowait(None)   # None = Verbindung weg, Abo beendet
        self._subs.clear()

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

    async def subscribe(self, payload: dict[str, Any], timeout: float = 15, queue: asyncio.Queue | None = None) -> tuple[int, asyncio.Queue]:
        """Befehl, auf den Home Assistant mit mehreren Ereignissen antwortet. Liefert ID und Queue der Ereignisse (queue: gemeinsam für mehrere Abos)."""
        ws = self._ws
        if ws is None:
            raise RuntimeError("Nicht verbunden")
        self._id += 1
        mid = self._id
        q: asyncio.Queue = queue if queue is not None else asyncio.Queue()
        fut: asyncio.Future = asyncio.get_running_loop().create_future()
        # Queue vor dem Senden eintragen, damit kein frühes Ereignis verloren geht
        self._subs[mid] = q
        self._pending[mid] = fut
        try:
            await ws.send_json({"id": mid, **payload})
            await asyncio.wait_for(fut, timeout)
        except BaseException:
            self._subs.pop(mid, None)
            raise
        return mid, q

    async def unsubscribe(self, mid: int) -> None:
        if self._subs.pop(mid, None) is None:
            return
        try:
            await self.command({"type": "unsubscribe_events", "subscription": mid}, timeout=5)
        except Exception:  # noqa: BLE001 - Abo ist auf unserer Seite ohnehin beendet
            pass

    async def call_service(self, domain: str, service: str, data: dict | None = None, return_response: bool = False) -> Any:
        payload = {"type": "call_service", "domain": domain, "service": service, "service_data": data or {}}
        if return_response:
            payload["return_response"] = True   # z. B. weather.get_forecasts liefert die Vorhersage als Antwort
        return await self.command(payload)

    # --- REST (Verlauf) ---------------------------------------------------
    async def rest_get(self, path: str, params: dict | None = None) -> Any:
        headers = {"Authorization": f"Bearer {self.token}"}
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as sess:
            async with sess.get(f"{self.rest_url}{path}", headers=headers, params=params) as resp:
                resp.raise_for_status()
                return await resp.json()
