"""Better Energy Dashboard - Server: API, WebSocket und Oberfläche."""
from __future__ import annotations

import asyncio
import contextlib
import json
import os
import logging
import time
from pathlib import Path

import aiohttp
from fastapi import Body, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import agenda, compute, config, control, energy_log, energy_stats, entity, history, home, hp_history, sensor_history, tiles
from .alarm import LABEL, LABEL_OUT
from .alarm_pin import AlarmPin
from .battery_plan import BatteryPlan
from .guard import IngressOnly
from .ha import HAClient
from .pv_forecast import PvForecast
from .settings import Settings
from .sun_blinds import SunBlinds
from .wblimit import WbLimit
from .weather import Weather
from .webfiles import WebFiles
from .ww_auto import WwAuto

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
log = logging.getLogger("bed")

settings = Settings(config.CONFIG_DIR)
ha = HAClient(config.HA_WS_URL, config.HA_REST_URL, config.HA_TOKEN)
ww = WwAuto(ha, settings, config.CONFIG_DIR)
pv = PvForecast(ha, settings)
weather = Weather(ha, settings, config.CONFIG_DIR)
battery = BatteryPlan(ha, settings, config.CONFIG_DIR, pv)
month_cost = energy_stats.MonthCost(ha, settings)
wb_limit = WbLimit(config.CONFIG_DIR)
alarm_pin = AlarmPin(config.CONFIG_DIR)
registry = home.Registry()
web = WebFiles(config.WEB_DIR)
sunblinds = SunBlinds(ha, settings, registry, config.CONFIG_DIR)
plan = agenda.Agenda()
clients: set[WebSocket] = set()
# Zuletzt verschickter Stand, zerlegt in Teile (je Schlüssel, die Startseite je Unterschlüssel) als JSON-Text.
# Danach gehen nur geänderte Teile raus: bei rund 3 000 Entitäten ändert sich fast jede Sekunde etwas, meist aber wenig.
_last_parts: dict[str, str] = {}


def snapshot() -> dict:
    cfg = settings.view()
    data = compute.build(ha.states, cfg, ha.connected)
    pv.apply(data, cfg)
    weather.apply(data, cfg)
    data["energy"]["cost_month"] = month_cost.value()
    data["ww_auto"] = {**cfg["ww_auto"], **ww.status()}
    data["battery_plan"] = battery.status()
    data["wallbox"]["limit_a"] = wb_limit.update(data)
    data["home"] = home.build(ha.states, registry, cfg, plan.events)
    data["custom"] = entity.custom_states(ha.states, registry, cfg) if registry.ready else {}
    if data["home"] is not None:
        data["home"]["sun_blinds"] = {**cfg["sun_blinds"], **sunblinds.status()}
        if data["home"].get("alarm"):
            data["home"]["alarm"]["pin"] = alarm_pin.status()
    return data


def split_parts(data: dict) -> dict[str, str]:
    """Stand in Teile zerlegen: oberste Schlüssel, die Startseite (home) zusätzlich je Unterschlüssel."""
    out: dict[str, str] = {}
    for k, v in data.items():
        if k == "ts":
            continue
        if k == "home" and isinstance(v, dict):
            for hk, hv in v.items():
                out[f"home.{hk}"] = json.dumps(hv, ensure_ascii=False)
        else:
            out[k] = json.dumps(v, ensure_ascii=False)
    return out


def delta_message(old: dict[str, str], new: dict[str, str], ts: float) -> str | None:
    """Nachricht mit den geänderten und entfernten Teilen, None wenn sich nichts geändert hat."""
    changed = [k for k, v in new.items() if old.get(k) != v]
    removed = [k for k in old if k not in new]
    if not changed and not removed:
        return None
    body = ",".join(f"{json.dumps(k)}:{new[k]}" for k in changed)
    return f'{{"delta":{{{body}}},"removed":{json.dumps(removed)},"ts":{json.dumps(ts)}}}'


# Nach einer Bedienung soll die Rückmeldung schnell auf dem Bildschirm sein: dann wird kurz häufiger geschickt
_kick = asyncio.Event()
_fast_until = 0.0


def kick() -> None:
    global _fast_until
    _fast_until = time.monotonic() + 3
    _kick.set()
    ha.changed.set()


PAUSE_S = 1.0     # so oft geht der Stand höchstens raus; nach einer Bedienung sofort (kick)
IDLE_S = 10.0     # ohne offenes Dashboard reicht das für das gelernte Wallbox-Limit
_load = {"since": time.time(), "cpu": time.process_time(), "builds": 0, "build_ms": 0.0}   # für /api/health


async def _broadcast_loop() -> None:
    """Schickt bei Änderungen (höchstens ~1x pro Sekunde) die geänderten Teile an alle Clients."""
    while True:
        with contextlib.suppress(asyncio.TimeoutError):
            await asyncio.wait_for(ha.changed.wait(), timeout=15)
        ha.changed.clear()
        if time.monotonic() >= _fast_until:
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(_kick.wait(), timeout=PAUSE_S if clients else IDLE_S)
        _kick.clear()
        if time.monotonic() < _fast_until:
            await asyncio.sleep(0.15)
        ha.changed.clear()
        # Auch ohne Clients berechnen: das gelernte Wallbox-Limit (wb_limit) hängt am laufenden Stand
        began = time.perf_counter()
        data = snapshot()
        parts = split_parts(data)
        _load["builds"] += 1
        _load["build_ms"] += (time.perf_counter() - began) * 1000
        message = delta_message(_last_parts, parts, data.get("ts", 0))
        _last_parts.clear()
        _last_parts.update(parts)
        if message is None:
            continue
        for ws in list(clients):
            try:
                await ws.send_text(message)
            except Exception:  # noqa: BLE001
                clients.discard(ws)


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    tasks = [asyncio.create_task(ha.run()), asyncio.create_task(_broadcast_loop()), asyncio.create_task(ww.run()), asyncio.create_task(sunblinds.run()), asyncio.create_task(battery.run()), asyncio.create_task(pv.run()), asyncio.create_task(weather.run()), asyncio.create_task(month_cost.run()), asyncio.create_task(home.run(ha, registry)), asyncio.create_task(agenda.run(ha, plan, settings.get, home._today))]
    log.info("Einstellungen: %s", settings.path)
    try:
        yield
    finally:
        for t in tasks:
            t.cancel()


app = FastAPI(title="Better Energy Dashboard", lifespan=lifespan)


@app.middleware("http")
async def no_cache(request, call_next):
    """Startseite nie aus dem Zwischenspeicher zeigen, die Dateien mit Prüfsumme im Pfad dagegen dauerhaft (siehe webfiles.py)."""
    resp = await call_next(request)
    if request.method == "POST" and resp.status_code < 300:
        kick()
    if not request.url.path.startswith(("/api", "/ws")):
        # Fehler nie merken, sonst bliebe eine fehlende Datei ein Jahr lang „weg“
        resp.headers["Cache-Control"] = web.cache_control(request.url.path) if resp.status_code in (200, 304) else "no-cache"
    return resp


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "version": os.environ.get("BED_VERSION", "dev"), "ha_connected": ha.connected, "entities": len(ha.states),
            "load": {"cpu_pct": round(100 * (time.process_time() - _load["cpu"]) / max(1.0, time.time() - _load["since"]), 2), "minutes": round((time.time() - _load["since"]) / 60, 1),
                     "builds": _load["builds"], "build_ms": round(_load["build_ms"] / max(1, _load["builds"]), 1), "clients": len(clients)}}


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


@app.post("/api/control")
async def post_control(payload: dict = Body(...)) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        cfg, eid, value = settings.get(), str(payload.get("entity_id", "")), payload.get("value")
        alarm_pin.check_control(cfg, ha.states, eid, value, payload.get("pin"))
        result = await control.apply(ha, cfg, eid, value)
    except control.ControlError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.post("/api/alarm/pin")
async def post_alarm_pin(payload: dict = Body(...)) -> dict:
    """PIN der Alarmanlage festlegen, ein- und ausschalten oder prüfen."""
    try:
        result = alarm_pin.change(payload.get("op"), payload.get("pin"), payload.get("new"))
    except control.ControlError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.post("/api/home/action")
async def post_home_action(payload: dict = Body(...)) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        alarm_pin.guard(settings.get(), payload.get("ids"))
        result = await home.act(ha, registry, settings.get(), str(payload.get("do", "")), payload.get("ids"), payload.get("value"))
    except (home.HomeError, control.ControlError) as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.get("/api/energy/stats")
async def get_energy_stats() -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await energy_stats.stats(ha, settings.get())
    except energy_stats.StatsError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@app.get("/api/energy/battery")
async def get_energy_battery() -> dict:
    """Fahrplan, Ersparnis und gelernter Verbrauch der Hausbatterie."""
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await battery.overview(settings.get())
    except energy_log.LogError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@app.get("/api/energy/pv")
async def get_energy_pv() -> dict:
    """Solarprognose: Stand und Rückblick je Tag, zum Prüfen der Rechnung."""
    return {**pv.status(settings.get()), "days_back": pv.review}


@app.get("/api/energy/charges")
async def get_energy_charges() -> dict:
    """Ladeprotokoll des Autos."""
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await energy_log.charges(ha, settings.get())
    except energy_log.LogError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@app.get("/api/sensor/history")
async def get_sensor_history(ids: str = "", range: str = "24h") -> dict:  # noqa: A002
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        checked = sensor_history.check_ids(ha.states, registry.excluded, ids)
        return await sensor_history.history(ha, checked, range)
    except sensor_history.SensorError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        log.warning("Sensorverlauf nicht lesbar: %s", exc)
        raise HTTPException(502, "Verlauf nicht lesbar") from exc


_cam_streams = asyncio.Semaphore(8)   # so viele Livebilder gleichzeitig, damit Home Assistant nicht überlastet


@app.get("/api/camera")
async def get_camera(id: str = "") -> dict:  # noqa: A002
    try:
        return home.camera_info(ha.states, registry, settings.get(), id)
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc


@app.get("/api/camera/snapshot")
async def get_camera_snapshot(entity: str = "") -> Response:
    if not home.camera_entity_ok(ha.states, registry, settings.get(), entity):
        raise HTTPException(403, "Diese Kamera ist nicht freigegeben")
    headers = {"Authorization": f"Bearer {ha.token}"}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as sess:
        async with sess.get(f"{ha.rest_url}/camera_proxy/{entity}", headers=headers) as resp:
            if resp.status != 200:
                raise HTTPException(502, f"Kein Bild ({resp.status})")
            body = await resp.read()
            return Response(body, media_type=resp.headers.get("Content-Type", "image/jpeg"), headers={"Cache-Control": "no-store"})


STREAM_INTERVAL = 0.5  # Sekunden zwischen zwei Bildern des Livebilds


@app.get("/api/camera/stream")
async def get_camera_stream(request: Request, entity: str = "") -> StreamingResponse:
    """Livebild als MJPEG, von Home Assistant durchgereicht; endet, sobald der Browser das Bild nicht mehr zeigt."""
    if not home.camera_entity_ok(ha.states, registry, settings.get(), entity):
        raise HTTPException(403, "Diese Kamera ist nicht freigegeben")
    if _cam_streams.locked():
        raise HTTPException(429, "Zu viele Livebilder gleichzeitig")
    await _cam_streams.acquire()
    sess = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=None, sock_connect=8, sock_read=15))
    try:
        # Mit "interval" baut Home Assistant den Strom aus Einzelbildern der Kamera. Ohne öffnet es je nach
        # Integration erst den RTSP-Strom über ffmpeg; das dauert bei Reolink lange oder scheitert ganz.
        resp = await sess.get(
            f"{ha.rest_url}/camera_proxy_stream/{entity}",
            params={"interval": str(STREAM_INTERVAL)},
            headers={"Authorization": f"Bearer {ha.token}"},
        )
    except Exception as exc:  # noqa: BLE001
        await sess.close()
        _cam_streams.release()
        raise HTTPException(502, "Livebild nicht erreichbar") from exc
    if resp.status != 200:
        resp.release()
        await sess.close()
        _cam_streams.release()
        raise HTTPException(502, f"Livebild nicht erreichbar ({resp.status})")

    async def gen():
        try:
            async for chunk in resp.content.iter_chunked(65536):
                if await request.is_disconnected():
                    break
                yield chunk
        except Exception:  # noqa: BLE001
            pass
        finally:
            resp.release()
            await sess.close()
            _cam_streams.release()

    return StreamingResponse(gen(), media_type=resp.headers.get("Content-Type", "multipart/x-mixed-replace"),
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


@app.get("/api/entity/picture")
async def get_entity_picture(id: str = "") -> Response:  # noqa: A002
    try:
        data, ctype = await entity.picture(ha, registry, settings.get(), id)
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    return Response(content=data, media_type=ctype, headers={"Cache-Control": "max-age=60"})


@app.get("/api/weather")
async def get_weather(id: str = "", type: str = "daily") -> dict:  # noqa: A002
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await entity.forecast(ha, registry, settings.get(), id, type)
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(502, f"Vorhersage nicht lesbar: {exc}") from exc


@app.get("/api/entities")
async def get_all_entities() -> dict:
    """Auswahl für eigene Karten: alle Entitäten außer den ausgeschlossenen."""
    if not registry.ready:
        raise HTTPException(503, "Home Assistant ist noch nicht geladen")
    return {"entities": entity.all_entities(ha.states, registry)}


@app.get("/api/entity")
async def get_entity(id: str = "") -> dict:  # noqa: A002
    try:
        return entity.info(ha.states, registry, settings.get(), id)
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc


@app.get("/api/entity/logbook")
async def get_entity_logbook(id: str = "") -> dict:  # noqa: A002
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return {"entries": await entity.logbook(ha, registry, settings.get(), id)}
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        log.warning("Logbuch nicht lesbar: %s", exc)
        raise HTTPException(502, "Aktivität nicht lesbar") from exc


@app.post("/api/entity/action")
async def post_entity_action(payload: dict) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        alarm_pin.guard(settings.get(), [payload.get("id")])
        return await entity.action(ha, registry, settings.get(), payload.get("id"), payload.get("service"), payload.get("value"))
    except (home.HomeError, control.ControlError) as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        log.warning("Aktion nicht ausgeführt: %s", exc)
        raise HTTPException(502, f"Home Assistant hat abgelehnt: {exc}") from exc


@app.get("/api/labels")
async def get_labels(id: str = "") -> dict:  # noqa: A002
    try:
        return home.entity_labels(ha.states, registry, id)
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc


@app.put("/api/labels")
async def put_labels(payload: dict) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        now = home.entity_labels(ha.states, registry, payload.get("id"))["selected"]
        alarm_pin.guard_labels(now, payload.get("labels"), (LABEL, LABEL_OUT))
        return await home.set_entity_labels(ha, registry, payload.get("id"), payload.get("labels"))
    except (home.HomeError, control.ControlError) as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except Exception as exc:  # noqa: BLE001
        log.warning("Labels nicht gespeichert: %s", exc)
        raise HTTPException(502, f"Home Assistant hat abgelehnt: {exc}") from exc


@app.get("/api/home/light_effects")
async def get_light_effects(id: str = "") -> dict:
    try:
        return {"effects": home.light_effects(ha.states, registry, settings.get(), id)}
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc


@app.post("/api/home/fireplace")
async def post_home_fireplace(payload: dict = Body(...)) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        result = await home.fireplace_act(ha, settings.get(), str(payload.get("key", "")), payload.get("value"))
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.post("/api/home/device")
async def post_home_device(payload: dict = Body(...)) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        result = await home.device_act(ha, registry, settings.get(), payload.get("id"), payload.get("op"), payload.get("value"))
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.post("/api/home/gate")
async def post_home_gate(payload: dict = Body(...)) -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        result = await home.gate_act(ha, registry, settings.get(), payload.get("id"), payload.get("op"))
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.get("/api/tiles/{z}/{x}/{y}.png")
async def get_tile(z: int, x: int, y: int) -> Response:
    if not tiles.valid(z, x, y):
        raise HTTPException(404, "Keine Kachel")
    body = await tiles.get(z, x, y)
    if body is None:
        raise HTTPException(502, "Kachel nicht erreichbar")
    return Response(body, media_type="image/png", headers={"Cache-Control": "public, max-age=604800"})


@app.post("/api/home/school/ack")
async def post_school_ack() -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        result = await home.ack_school(ha, settings.get())
    except home.HomeError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    ha.changed.set()
    return result


@app.get("/api/hp/day")
async def hp_day() -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await hp_history.last_24h(ha, settings.get())
    except Exception as exc:  # noqa: BLE001
        log.warning("Wärmepumpen-Verlauf nicht lesbar: %s", exc)
        raise HTTPException(502, "Verlauf nicht lesbar") from exc


@app.get("/api/hp/days")
async def hp_days() -> dict:
    if not ha.connected:
        raise HTTPException(503, "Home Assistant nicht verbunden")
    try:
        return await hp_history.last_days(ha, settings.get())
    except Exception as exc:  # noqa: BLE001
        log.warning("Wärmepumpen-Tageswerte nicht lesbar: %s", exc)
        raise HTTPException(502, "Tageswerte nicht lesbar") from exc


def _hp_photo() -> Path | None:
    for name in ("waermepumpe.jpg", "waermepumpe.jpeg", "waermepumpe.png", "waermepumpe.webp"):
        path = Path(config.CONFIG_DIR) / name
        if path.is_file():
            return path
    return None


@app.get("/api/hp/has-image")
async def hp_has_image() -> dict:
    return {"photo": _hp_photo() is not None}


@app.get("/api/hp/image")
async def hp_image():
    """Eigenes Foto der Wärmepumpe: Datei wärmepumpe.jpg/.png/.webp im Konfigurationsordner."""
    path = _hp_photo()
    if path is None:
        raise HTTPException(404, "kein eigenes Foto hinterlegt")
    return FileResponse(path, headers={"Cache-Control": "no-cache"})


@app.get("/api/settings")
async def get_settings() -> dict:
    return settings.get()


@app.put("/api/settings")
async def put_settings(patch: dict = Body(...)) -> dict:
    try:
        alarm_pin.guard_settings(settings.get(), patch)
        new = settings.update(patch)
    except control.ControlError as exc:
        raise HTTPException(exc.status, exc.message) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    ww.poke()
    battery.poke()
    pv.poke()
    weather.poke()
    sunblinds.poke()
    ha.changed.set()
    return new


@app.websocket("/ws/webrtc")
async def ws_webrtc(ws: WebSocket, entity: str = "") -> None:
    """Vermittelt den WebRTC-Verbindungsaufbau zwischen Browser und Home Assistant (go2rtc).
    Das Video selbst läuft danach direkt von Home Assistant zum Browser, nicht durch die App."""
    await ws.accept()
    if not home.camera_entity_ok(ha.states, registry, settings.get(), entity):
        await ws.close(code=1008)
        return
    sub_id: int | None = None
    pump: asyncio.Task | None = None
    try:
        try:
            conf = await ha.command({"type": "camera/webrtc/get_client_config", "entity_id": entity}, timeout=10)
        except Exception as exc:  # noqa: BLE001 - Kamera kann kein WebRTC, Browser nimmt dann Einzelbilder
            await ws.send_json({"type": "error", "message": f"WebRTC nicht verfügbar: {exc}"})
            return
        await ws.send_json({"type": "config", "config": conf})
        first = await ws.receive_json()
        if not isinstance(first, dict) or first.get("type") != "offer" or not isinstance(first.get("sdp"), str):
            return
        session = asyncio.get_running_loop().create_future()
        try:
            sub_id, q = await ha.subscribe({"type": "camera/webrtc/offer", "entity_id": entity, "offer": first["sdp"]})
        except Exception as exc:  # noqa: BLE001
            await ws.send_json({"type": "error", "message": str(exc)})
            return

        async def forward() -> None:
            while (ev := await q.get()) is not None:
                if ev.get("type") == "session" and not session.done():
                    session.set_result(ev.get("session_id"))
                await ws.send_json(ev)
            await ws.close()

        pump = asyncio.create_task(forward())
        while True:
            msg = await ws.receive_json()
            if isinstance(msg, dict) and msg.get("type") == "candidate" and isinstance(msg.get("candidate"), dict):
                sid = await asyncio.wait_for(asyncio.shield(session), 15)
                await ha.command({"type": "camera/webrtc/candidate", "entity_id": entity, "session_id": sid, "candidate": msg["candidate"]}, timeout=10)
    except (WebSocketDisconnect, asyncio.TimeoutError, RuntimeError):
        pass
    finally:
        if pump:
            pump.cancel()
        if sub_id is not None:
            await ha.unsubscribe(sub_id)


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    clients.add(ws)
    try:
        await ws.send_text(json.dumps(snapshot(), ensure_ascii=False))
        kick()   # die Schleife wartet ohne Dashboard länger, jetzt soll es gleich weitergehen
        while True:
            await ws.receive_text()  # hält die Verbindung offen, Eingaben werden ignoriert
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(ws)


@app.get("/")
@app.get("/index.html")
async def index() -> Response:
    web.refresh()
    return Response(web.index, media_type="text/html")


# Oberfläche zuletzt einbinden, damit /api und /ws Vorrang haben.
app.mount("/v/{version}", StaticFiles(directory=config.WEB_DIR), name="web-versioned")
app.mount("/", StaticFiles(directory=config.WEB_DIR, html=True), name="web")

# Als HA-App nur Anfragen vom Ingress annehmen (außer allow_direct_access ist gesetzt).
# Als Namen "app" behalten wir die gesicherte Fassung, damit uvicorn immer durch die Sperre läuft.
app = IngressOnly(app, lambda: bool(config.SUPERVISOR_TOKEN) and not settings.get()["system"].get("allow_direct_access", False))
