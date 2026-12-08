"""Kleiner Ersatz für Home Assistant zum lokalen Entwickeln und Testen.

Start:  python tools/fake_ha.py      (hört auf 127.0.0.1:8123)
Dann:   HA_URL=http://127.0.0.1:8123 HA_TOKEN=test BED_CONFIG_DIR=/tmp/bedcfg \
        python -m uvicorn app.main:app --port 8099
"""
from __future__ import annotations

import math
import sys
from datetime import datetime, timedelta, timezone

from aiohttp import WSMsgType, web


def _st(eid, state, unit=None, **attrs):
    a = dict(attrs)
    if unit:
        a["unit_of_measurement"] = unit
    return {"entity_id": eid, "state": str(state), "attributes": a}


def _prices():
    # 96 Viertelstunden in EUR/kWh: nachts günstig, Spitze am Nachmittag
    return [{"total": round(0.34 + 0.12 * (1 + math.sin((i / 96 * 2 * math.pi) - 2.0)) / 2 + (0.06 if 68 <= i <= 80 else 0), 4)} for i in range(96)]


STATES = {s["entity_id"]: s for s in [
    _st("sensor.pv_power_foxess_modbus_adapter", 2.763, "kW"),
    _st("sensor.power_kirchstrasse_35", 350, "W"),
    _st("sensor.power_production_kirchstrasse_35", 0, "W"),
    _st("sensor.foxess_modbus_adapter_battery_charge", 0.9, "kW"),
    _st("sensor.foxess_modbus_adapter_battery_discharge", 0, "kW"),
    _st("sensor.boiler_hpcurrpower", 1247, "W"),
    _st("sensor.keba_p30_charging_power", "unknown", "kW"),
    _st("sensor.foxess_modbus_adapter_battery_soc", 46, "%"),
    _st("sensor.foxess_modbus_adapter_battery_soh", 94, "%"),
    _st("sensor.foxess_modbus_adapter_bms_kwh_remaining", 8.19, "kWh"),
    _st("number.foxess_modbus_adapter_min_soc", 15),
    _st("number.foxess_modbus_adapter_max_soc", 95),
    _st("select.foxess_modbus_adapter_work_mode", "Self Use"),
    _st("sensor.accumulated_consumption_kirchstrasse_35", 16.2, "kWh"),
    _st("sensor.accumulated_production_kirchstrasse_35", 0.05, "kWh"),
    _st("sensor.foxess_modbus_adapter_load_energy_today", 8.0, "kWh"),
    _st("sensor.foxess_modbus_adapter_solar_energy_today", 1.0, "kWh"),
    _st("sensor.accumulated_cost_kirchstrasse_35", 6.13, "EUR"),
    _st("sensor.energy_production_today", 2.304, "kWh"),
    _st("sensor.energy_production_today_2", 2.012, "kWh"),
    _st("sensor.energy_production_tomorrow", 1.564, "kWh"),
    _st("sensor.energy_production_tomorrow_2", 1.58, "kWh"),
    _st("sensor.tibber_price_aktueller_strompreis", 52.71, "ct/kWh"),
    _st("sensor.tibber_prices", 0.5271, "EUR/kWh", today=_prices(), tomorrow=[]),
    _st("binary_sensor.26952922_stecker", "off"),
    _st("binary_sensor.26952922_ladestatus", "off"),
    _st("sensor.keba_p30_session_energy", "unknown", "kWh"),
    _st("sensor.keba_p30_total_energy", "unknown", "kWh"),
    _st("sensor.keba_p30_max_current", "unknown", "A"),
    _st("automation.lastmanagement_wallbox_dynamischer_ladestrom", "off"),
    _st("input_number.tavascan_akkustand", 0.0),
    _st("input_number.tavascan_reichweite", 0.0),
    _st("input_boolean.tavascan_ladt", "off"),
    _st("sensor.boiler_hpactivity", "Warmwasser"),
    _st("sensor.boiler_curflowtemp", 28.0, "°C"),
    _st("sensor.boiler_hpcompspd", 43, "%"),
    _st("sensor.boiler_outdoortemp", 6.7, "°C"),
]}


async def websocket(request: web.Request) -> web.WebSocketResponse:
    ws = web.WebSocketResponse()
    await ws.prepare(request)
    await ws.send_json({"type": "auth_required", "ha_version": "fake"})
    await ws.receive_json()
    await ws.send_json({"type": "auth_ok", "ha_version": "fake"})
    async for msg in ws:
        if msg.type != WSMsgType.TEXT:
            continue
        data = msg.json()
        mid, kind = data["id"], data["type"]
        if kind == "get_states":
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": list(STATES.values())})
        else:
            await ws.send_json({"id": mid, "type": "result", "success": True, "result": None})
    return ws


async def config(_: web.Request) -> web.Response:
    return web.json_response({"time_zone": "Europe/Berlin"})


async def history(request: web.Request) -> web.Response:
    now = datetime.now(timezone.utc)
    start = now.astimezone().replace(hour=0, minute=0, second=0, microsecond=0)
    out = []
    for eid in request.query.get("filter_entity_id", "").split(","):
        rows = []
        t = start
        while t <= now.astimezone():
            h = t.hour + t.minute / 60
            sun = max(0.0, math.sin((h - 7.5) / 9 * math.pi)) if 7.5 <= h <= 16.5 else 0.0
            if eid == "sensor.pv_power_foxess_modbus_adapter":
                val = round(3.2 * sun, 3)
            elif eid == "sensor.power_kirchstrasse_35":
                val = round(300 + 900 * (1 - sun) + 250 * (h > 6), 0)
            elif eid == "sensor.foxess_modbus_adapter_battery_charge":
                val = round(0.9 * sun, 3)
            else:
                val = 0
            rows.append({"entity_id": eid, "state": str(val), "last_changed": t.isoformat()})
            t += timedelta(minutes=30)
        out.append(rows)
    return web.json_response(out)


def main() -> None:
    app = web.Application()
    app.router.add_get("/api/websocket", websocket)
    app.router.add_get("/api/config", config)
    app.router.add_get("/api/history/period/{ts}", history)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    web.run_app(app, host="127.0.0.1", port=port, print=lambda *_: None)


if __name__ == "__main__":
    main()
