"""Better Energy Dashboard - Server: API, WebSocket und Oberfläche."""
from __future__ import annotations

import asyncio
import contextlib
import json
import os
import logging

from fastapi import Body, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from . import compute, config, history
from .ha import HAClient
from .settings import Settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("bed")

settings = Settings(config.CONFIG_DIR)
ha = HAClient(config.HA_WS_URL, config.HA_REST_URL, config.HA_TOKEN)
clients: set[WebSocket] = set()
_last: dict = {"json": ""}


def snapshot() -> dict:
    return compute.build(ha.states, settings.get(), ha.connected)


async def _broadcast_loop() -> None:
    """Schickt bei Änderungen (höchstens ~1x pro Sekunde) den neuen Stand an alle Clients."""
    while True:
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(ha.changed.wait(), timeout=15)
        ha.changed.clear()
        await asyncio.sleep(0.7)
        ha.changed.clear()
        data = snapshot()
        data.pop("ts")
        payload = json.dumps(data, ensure_ascii=False)
        if payload == _last["json"] or not clients:
            _last["json"] = payload
            continue
        _last["json"] = payload
        message = json.dumps(snapshot(), ensure_ascii=False)
        for ws in list(clients):
            try:
                await ws.send_text(message)
            except Exception:  # noqa: BLE001
                clients.discard(ws)


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    tasks = [asyncio.create_task(ha.run()), asyncio.create_task(_broadcast_loop())]
    log.info("Einstellungen: %s", settings.path)
    try:
        yield
    finally:
        for t in tasks:
            t.cancel()


app = FastAPI(title="Better Energy Dashboard", lifespan=lifespan)


@app.middleware("http")
async def no_cache(request, call_next):
    """Oberfläche nie aus dem Zwischenspeicher zeigen: Browser fragen bei jedem Laden nach (ETag spart die Übertragung)."""
    resp = await call_next(request)
    if not request.url.path.startswith(("/api", "/ws")):
        resp.headers["Cache-Control"] = "no-cache"
    return resp


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "version": os.environ.get("BED_VERSION", "dev"), "ha_connected": ha.connected, "entities": len(ha.states)}


@app.get("/api/state")
async def state() -> dict:
    return snapshot()


@app.get("/api/history")
async def day_history() -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await history.day_series(ha, settings.get())
    except Exception as exc:  # noqa: BLE001
        log.warning("Verlauf nicht lesbar: %s", exc)
        raise HTTPException(502, "Verlauf nicht lesbar") from exc


@app.get("/api/settings")
async def get_settings() -> dict:
    return settings.get()


@app.put("/api/settings")
async def put_settings(patch: dict = Body(...)) -> dict:
    try:
        new = settings.update(patch)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    ha.changed.set()
    return new


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    clients.add(ws)
    try:
        await ws.send_text(json.dumps(snapshot(), ensure_ascii=False))
        while True:
            await ws.receive_text()  # hält die Verbindung offen, Eingaben werden ignoriert
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(ws)


# Oberfläche zuletzt einbinden, damit /api und /ws Vorrang haben.
app.mount("/", StaticFiles(directory=config.WEB_DIR, html=True), name="web")
