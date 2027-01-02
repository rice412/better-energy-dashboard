import asyncio
import copy
import re

import pytest

from app import compute
from app.settings import DEFAULTS, Settings, validate


def _st(state, unit=None, **attrs):
    a = dict(attrs)
    if unit:
        a["unit_of_measurement"] = unit
    return {"state": str(state), "attributes": a}


def test_power_units_are_normalised_to_watt():
    states = {"sensor.a": _st(2.5, "kW"), "sensor.b": _st(500, "W")}
    assert compute.power_w(states, "sensor.a") == 2500
    assert compute.power_w(states, ["sensor.a", "sensor.b"]) == 3000


def test_unavailable_values_are_none():
    states = {"sensor.a": _st("unavailable", "kW"), "sensor.b": _st("unknown")}
    assert compute.power_w(states, "sensor.a") is None
    assert compute.power_w(states, "sensor.b") is None
    assert compute.power_w(states, "sensor.fehlt") is None


def test_price_series_converts_euro_to_cent():
    states = {"sensor.p": _st(0.5, "EUR/kWh", today=[{"total": 0.4}, {"total": 0.5}], tomorrow=[])}
    out = compute.price_series(states, "sensor.p")
    assert out["today"] == [40.0, 50.0]
    assert out["tomorrow"] == []


def test_house_power_is_computed_from_balance():
    cfg = copy.deepcopy(DEFAULTS)
    e = cfg["entities"]
    states = {
        e["pv_power"]: _st(2, "kW"),
        e["grid_import_power"]: _st(300, "W"),
        e["grid_export_power"]: _st(0, "W"),
        e["battery_charge_power"]: _st(0.5, "kW"),
        e["battery_discharge_power"]: _st(0, "kW"),
    }
    snap = compute.build(states, cfg, True)
    assert snap["power"]["house"] == 1800
    assert snap["power"]["grid"] == 300
    assert snap["power"]["battery"] == 500


def test_build_survives_empty_states():
    snap = compute.build({}, copy.deepcopy(DEFAULTS), False)
    assert snap["power"]["house"] is None
    assert snap["price"]["today"] == []
    assert snap["conns"][0] == {"n": "Home Assistant", "s": "bad"}


def test_validate_rejects_bad_input():
    with pytest.raises(ValueError):
        validate({"entities": {"pv_power": "kein entity"}})
    with pytest.raises(ValueError):
        validate({"display": {"theme": "pink"}})
    with pytest.raises(ValueError):
        validate({"unbekannt": {}})
    assert validate({"display": {"theme": "hell", "dpr": 1.5}}) == {"display": {"theme": "hell", "dpr": 1.5}}


def test_settings_roundtrip_and_hot_reload(tmp_path):
    s = Settings(tmp_path)
    assert (tmp_path / "settings.yaml").exists()
    assert s.get()["display"]["theme"] == "nachtblau"
    s.update({"display": {"theme": "wald"}})
    assert Settings(tmp_path).get()["display"]["theme"] == "wald"
    # Datei von Hand ändern -> wird ohne Neustart übernommen
    text = (tmp_path / "settings.yaml").read_text(encoding="utf-8").replace("theme: wald", "theme: glut")
    (tmp_path / "settings.yaml").write_text(text, encoding="utf-8")
    import os, time
    os.utime(tmp_path / "settings.yaml", (time.time() + 5, time.time() + 5))
    assert s.get()["display"]["theme"] == "glut"


def test_broken_settings_file_keeps_last_good(tmp_path):
    s = Settings(tmp_path)
    (tmp_path / "settings.yaml").write_text("display: [kaputt", encoding="utf-8")
    import os, time
    os.utime(tmp_path / "settings.yaml", (time.time() + 5, time.time() + 5))
    assert s.get()["display"]["theme"] == "nachtblau"


def test_heatpump_block_computes_cop_and_control_limits():
    cfg = copy.deepcopy(DEFAULTS)
    states = {
        "sensor.boiler_hpcurrpower": _st("1250", "W"),
        "sensor.boiler_nrgconscomptotal": _st("1000", "kWh"),
        "sensor.boiler_auxelecheatnrgconstotal": _st("100", "kWh"),
        "sensor.boiler_nrgsupptotal": _st("3300", "kWh"),
        "sensor.boiler_curflowtemp": _st("30", "°C"),
        "sensor.boiler_rettemp": _st("25", "°C"),
        "number.boiler_wwseltemp": _st("51", "°C", min=0, max=254, step=1, friendly_name="ems-esp Boiler WWK Gewählte Temperatur"),
    }
    hp = compute.build(states, cfg, True)["hp"]
    assert hp["power"] == 1250
    assert hp["cop"] == 3.0  # 3300 / (1000 + 100)
    assert hp["delta_t"] == 5.0
    ctl = {c["id"]: c for c in hp["controls"]}
    # Sicherheitsgrenze (35 bis 65 °C) schlägt den weiten Bereich von Home Assistant (0 bis 254)
    assert (ctl["number.boiler_wwseltemp"]["min"], ctl["number.boiler_wwseltemp"]["max"]) == (35, 65)


def test_old_settings_file_gets_new_entity_defaults(tmp_path):
    (tmp_path / "settings.yaml").write_text("display:\n  theme: oled\nentities:\n  pv_power: sensor.x\n", encoding="utf-8")
    cfg = Settings(tmp_path).get()
    assert cfg["display"]["theme"] == "oled"
    assert cfg["entities"]["pv_power"] == "sensor.x"
    assert cfg["entities"]["heatpump_return_temp"] == "sensor.boiler_rettemp"


class _FakeHA:
    def __init__(self, states):
        self.states, self.calls = states, []

    async def call_service(self, domain, service, data=None):
        self.calls.append((domain, service, data))


def _ctl_states():
    return {
        "number.boiler_wwseltemp": _st("51", "°C", min=0, max=254, step=1),
        "switch.boiler_wwactivated": _st("on"),
        "select.boiler_silentmode": _st("auto", options=["aus", "auto", "an"]),
        "number.boiler_unfreigegeben": _st("1", min=0, max=10, step=1),
    }


def test_control_accepts_valid_values():
    import asyncio
    from app import control

    ha = _FakeHA(_ctl_states())
    cfg = copy.deepcopy(DEFAULTS)
    cfg["system"]["control_enabled"] = True
    asyncio.run(control.apply(ha, cfg, "number.boiler_wwseltemp", 55))
    asyncio.run(control.apply(ha, cfg, "switch.boiler_wwactivated", False))
    asyncio.run(control.apply(ha, cfg, "select.boiler_silentmode", "an"))
    assert ha.calls == [
        ("number", "set_value", {"entity_id": "number.boiler_wwseltemp", "value": 55}),
        ("switch", "turn_off", {"entity_id": "switch.boiler_wwactivated"}),
        ("select", "select_option", {"entity_id": "select.boiler_silentmode", "option": "an"}),
    ]


@pytest.mark.parametrize("entity,value,status", [
    ("number.boiler_wwseltemp", 90, 422),          # über der Sicherheitsgrenze
    ("number.boiler_wwseltemp", 5, 422),           # darunter
    ("number.boiler_wwseltemp", True, 422),        # kein Wahrheitswert als Zahl
    ("switch.boiler_wwactivated", "on", 422),      # Schalter braucht true/false
    ("select.boiler_silentmode", "laut", 422),     # nicht in der Auswahl
    ("number.boiler_unfreigegeben", 5, 403),       # nicht in der Freigabeliste
])
def test_control_rejects_bad_requests(entity, value, status):
    import asyncio
    from app import control

    ha = _FakeHA(_ctl_states())
    cfg = copy.deepcopy(DEFAULTS)
    cfg["system"]["control_enabled"] = True
    with pytest.raises(control.ControlError) as err:
        asyncio.run(control.apply(ha, cfg, entity, value))
    assert err.value.status == status
    assert ha.calls == []


def test_defaults_are_safe():
    assert DEFAULTS["system"]["control_enabled"] is True
    assert DEFAULTS["system"]["allow_direct_access"] is False
    assert DEFAULTS["ww_auto"]["enabled"] is False  # die Automatik wird erst per Schalter aktiviert


def test_control_can_be_switched_off():
    import asyncio
    from app import control

    cfg = copy.deepcopy(DEFAULTS)
    cfg["system"]["control_enabled"] = False
    with pytest.raises(control.ControlError) as err:
        asyncio.run(control.apply(_FakeHA(_ctl_states()), cfg, "number.boiler_wwseltemp", 52))
    assert err.value.status == 403


def test_obsolete_setting_is_ignored(tmp_path):
    (tmp_path / "settings.yaml").write_text("entities:\n  heatpump_circuit: [sensor.a]\n  pv_power: sensor.x\n", encoding="utf-8")
    assert Settings(tmp_path).get()["entities"]["pv_power"] == "sensor.x"


# --- Warmwasser-Automatik ---------------------------------------------------------------

def _ww(**over):
    w = dict(DEFAULTS["ww_auto"], enabled=True, limit_ct=25.0, base_temp=48, boost_temp=55, hold_min=20)
    w.update(over)
    return w


def test_decide_price_with_hysteresis():
    from app.ww_auto import decide
    assert decide(_ww(), 20.0, 0, False)[0] is True
    assert decide(_ww(), 25.3, 0, False)[0] is False          # knapp drüber: nicht starten
    assert decide(_ww(), 25.3, 0, True)[0] is True            # läuft schon: bis 0,5 ct Spielraum
    assert decide(_ww(), 26.0, 0, True)[0] is False
    assert decide(_ww(), None, None, True)[0] is False        # ohne Preis: Normalbetrieb


def test_decide_pv_surplus():
    from app.ww_auto import decide
    w = _ww(pv_surplus_w=2000)
    assert decide(w, 40.0, 2500, False)[0] is True
    assert decide(w, 40.0, 1500, False)[0] is False
    assert decide(w, 40.0, 1300, True)[0] is True              # 60 % der Schwelle genügen zum Halten
    assert decide(_ww(pv_surplus_w=0), 40.0, 9000, False)[0] is False


def _engine(tmp_path, states, **over):
    from app.ww_auto import WwAuto

    class HA(_FakeHA):
        connected = True

        def __init__(self, st):
            super().__init__(st)
            import asyncio
            self.changed = asyncio.Event()

    st = Settings(tmp_path)
    st.update({"ww_auto": {k: v for k, v in _ww(**over).items()}})
    ha = HA(states)
    return WwAuto(ha, st, tmp_path), ha


def _ww_states(price, setpoint=48, export=0):
    return {
        "number.boiler_wwseltemp": _st(setpoint, "°C", min=0, max=254, step=1),
        "sensor.tibber_price_aktueller_strompreis": _st(price, "ct/kWh"),
        "sensor.power_production_zuhause": _st(export, "W"),
    }


def test_ww_auto_boosts_and_returns(tmp_path):
    import asyncio
    eng, ha = _engine(tmp_path, _ww_states(18.0))
    asyncio.run(eng.tick())
    assert ha.calls == [("number", "set_value", {"entity_id": "number.boiler_wwseltemp", "value": 55})]
    assert eng.status()["mode"] == "boost"
    # Preis steigt, aber die Mindestdauer ist noch nicht um: nichts passiert
    ha.states.update(_ww_states(40.0, setpoint=55))
    ha.calls.clear()
    asyncio.run(eng.tick())
    assert ha.calls == [] and eng.status()["mode"] == "boost"
    # nach Ablauf der Haltezeit zurück auf Normal
    eng.changed_at -= 21 * 60
    asyncio.run(eng.tick())
    assert ha.calls == [("number", "set_value", {"entity_id": "number.boiler_wwseltemp", "value": 48})]
    assert eng.status()["mode"] == "normal"


def test_ww_auto_restores_base_when_switched_off(tmp_path):
    import asyncio
    eng, ha = _engine(tmp_path, _ww_states(18.0))
    asyncio.run(eng.tick())
    ha.states.update(_ww_states(18.0, setpoint=55))
    ha.calls.clear()
    eng.settings.update({"ww_auto": {"enabled": False}})
    asyncio.run(eng.tick())
    assert ha.calls == [("number", "set_value", {"entity_id": "number.boiler_wwseltemp", "value": 48})]
    assert eng.status()["mode"] == "off"
    ha.calls.clear()
    asyncio.run(eng.tick())
    assert ha.calls == []                                       # danach lässt sie die Finger davon


def test_ww_auto_does_nothing_when_disabled_or_control_off(tmp_path):
    import asyncio
    eng, ha = _engine(tmp_path, _ww_states(5.0), enabled=False)
    asyncio.run(eng.tick())
    assert ha.calls == []
    eng.settings.update({"ww_auto": {"enabled": True}, "system": {"control_enabled": False}})
    asyncio.run(eng.tick())
    assert ha.calls == []


def test_ww_auto_settings_validation():
    with pytest.raises(ValueError):
        validate({"ww_auto": {"base_temp": 80}})
    with pytest.raises(ValueError):
        validate({"ww_auto": {"enabled": "ja"}})
    with pytest.raises(ValueError):
        validate({"ww_auto": {"unbekannt": 1}})


def test_ww_auto_boost_not_below_base(tmp_path):
    st = Settings(tmp_path)
    with pytest.raises(ValueError):
        st.update({"ww_auto": {"base_temp": 55, "boost_temp": 50}})


# --- Zugriffssperre -----------------------------------------------------------------------

def _call_guard(client, enabled=True, kind="http"):
    import asyncio
    from app.guard import IngressOnly

    seen = []

    async def inner(scope, receive, send):
        seen.append("durchgelassen")

    sent = []

    async def send(msg):
        sent.append(msg)

    scope = {"type": kind, "client": (client, 5555)}
    asyncio.run(IngressOnly(inner, lambda: enabled)(scope, None, send))
    return seen, sent


def test_guard_blocks_lan_clients_and_allows_ingress():
    seen, sent = _call_guard("192.168.1.50")
    assert seen == [] and sent[0]["status"] == 403
    seen, sent = _call_guard("172.30.33.4")                     # anderes Add-on im HA-Netz
    assert seen == [] and sent[0]["status"] == 403
    assert _call_guard("172.30.32.2")[0] == ["durchgelassen"]    # Ingress-Proxy des Supervisors
    assert _call_guard("127.0.0.1")[0] == ["durchgelassen"]
    assert _call_guard("192.168.1.50", enabled=False)[0] == ["durchgelassen"]


def test_guard_closes_websockets_from_outside():
    seen, sent = _call_guard("192.168.1.50", kind="websocket")
    assert seen == [] and sent == [{"type": "websocket.close", "code": 1008}]
    assert _call_guard("172.30.32.2", kind="lifespan")[0] == ["durchgelassen"]


def test_new_ww_limits_and_stale_stamp():
    spec = compute.control_spec("number.boiler_wwdisinfectiontemp", {
        "state": "65", "last_updated": "2026-12-08T13:39:32.293142+00:00",
        "attributes": {"min": 0, "max": 254, "step": 1, "unit_of_measurement": "°C"}})
    assert (spec["min"], spec["max"]) == (60, 70)           # nie unter 60 °C (Desinfektion)
    assert spec["upd"] == 1796737172


def test_settings_update_keeps_new_defaults_alive(tmp_path):
    # Datei aus einer älteren Version: enthält die Freigabeliste nicht
    (tmp_path / "settings.yaml").write_text("display:\n  theme: oled\n", encoding="utf-8")
    st = Settings(tmp_path)
    st.update({"ww_auto": {"limit_ct": 22}})
    text = (tmp_path / "settings.yaml").read_text(encoding="utf-8")
    assert "heatpump_controls" not in text                    # Standardwerte werden nicht eingefroren
    assert "limit_ct: 22" in text and "theme: oled" in text
    assert "number.boiler_wwecooff" in Settings(tmp_path).get()["entities"]["heatpump_controls"]


def test_wallbox_controls_work_with_limits_and_whitelist():
    import asyncio
    from app import control
    states = {
        "input_number.lastmanagement_wallbox_max_strom": _st(10, "A", min=1, max=32, step=1),
        "input_number.lastmanagement_wallbox_max_ladepreis": _st(35, "ct", min=0, max=100, step=0.5),
        "input_boolean.lastmanagement_wallbox_sofortladen": _st("off"),
        "input_boolean.lastmanagement_wallbox_freigabe": _st("off"),
    }
    ha = _FakeHA(states)
    cfg = copy.deepcopy(DEFAULTS)
    asyncio.run(control.apply(ha, cfg, "input_number.lastmanagement_wallbox_max_strom", 14))
    asyncio.run(control.apply(ha, cfg, "input_boolean.lastmanagement_wallbox_sofortladen", True))
    assert ha.calls == [
        ("input_number", "set_value", {"entity_id": "input_number.lastmanagement_wallbox_max_strom", "value": 14}),
        ("input_boolean", "turn_on", {"entity_id": "input_boolean.lastmanagement_wallbox_sofortladen"}),
    ]
    with pytest.raises(control.ControlError) as e:  # mehr als 16 A (11 kW) geht nie
        asyncio.run(control.apply(ha, cfg, "input_number.lastmanagement_wallbox_max_strom", 20))
    assert e.value.status == 422
    with pytest.raises(control.ControlError) as e:  # die Freigabe setzt nur die Automation
        asyncio.run(control.apply(ha, cfg, "input_boolean.lastmanagement_wallbox_freigabe", True))
    assert e.value.status == 403


def test_energie_steuerung_werte_und_schalten():
    import asyncio
    from app import control
    states = {
        "automation.lastmanagement_batterie_preis_arbitrage": _st("on"),
        "number.foxess_modbus_adapter_force_charge_power": _st(4, "kW", min=0, max=12, step=0.001),
        "number.foxess_modbus_adapter_min_soc_on_grid": _st(16, "%", min=10, max=100, step=1),
        "input_text.lastmanagement_status": _st("Halten bis 16:30"),
    }
    cfg = copy.deepcopy(DEFAULTS)
    block = compute.build(states, cfg, True)["energy_ctl"]
    assert block["force_charge"]["step"] == 0.5                    # statt 0,001 kW
    assert block["status"] == {"id": "input_text.lastmanagement_status", "readonly": True, "state": "Halten bis 16:30", "unit": ""}
    ha = _FakeHA(states)
    asyncio.run(control.apply(ha, cfg, "automation.lastmanagement_batterie_preis_arbitrage", False))
    assert ha.calls == [("automation", "turn_off", {"entity_id": "automation.lastmanagement_batterie_preis_arbitrage"})]
    with pytest.raises(control.ControlError) as e:  # reine Anzeigewerte sind nicht schaltbar
        asyncio.run(control.apply(ha, cfg, "input_text.lastmanagement_status", "x"))
    assert e.value.status == 403


def test_car_settings_validation():
    assert validate({"car": {"target_soc": 90, "ready_by": "07:30", "battery_kwh": 77, "name": "Tavascan"}})["car"]["ready_by"] == "07:30"
    for bad in ({"target_soc": 10}, {"ready_by": "25:00"}, {"ready_by": "8:00"}, {"battery_kwh": 0}, {"name": ""}, {"nope": 1}):
        with pytest.raises(ValueError):
            validate({"car": bad})


def test_old_wallbox_defaults_in_file_are_replaced(tmp_path):
    # Eine ältere Installation hat die damaligen Standardwerte in die Datei geschrieben.
    (tmp_path / "settings.yaml").write_text(
        "entities:\n  wallbox_power: sensor.keba_p30_charging_power\n  wallbox_plugged: binary_sensor.26952922_stecker\n"
        "  wallbox_max_current: sensor.mein_eigener\n", encoding="utf-8")
    e = Settings(tmp_path).get()["entities"]
    assert e["wallbox_power"] == "sensor.keba_modbus_ladeleistung"
    assert e["wallbox_plugged"] == "binary_sensor.keba_modbus_stecker"
    assert e["wallbox_max_current"] == "sensor.mein_eigener"   # eigene Werte bleiben


def test_back_url_validation():
    assert validate({"system": {"back_url": "/dashboard-strategy"}})["system"]["back_url"] == "/dashboard-strategy"
    assert validate({"system": {"back_url": ""}})["system"]["back_url"] == ""
    for bad in ("https://example.org", "//example.org", "dashboard", 5):
        with pytest.raises(ValueError):
            validate({"system": {"back_url": bad}})


def test_plan_codes_cheapest_hours():
    from app.ww_auto import plan_codes
    day = [30.0] * 96
    for i in range(8, 16):            # 2 Stunden mit 10 ct
        day[i] = 10.0
    for i in range(40, 44):           # 1 Stunde mit 24 ct, unter der Preisgrenze, aber nicht unter den günstigsten 2 h
        day[i] = 24.0
    codes = plan_codes({"today": day, "tomorrow": []}, _ww(plan_hours=2, limit_ct=25.0))
    assert len(codes) == 96
    assert codes[8:16] == "2" * 8 and codes[40:44] == "1111" and codes.count("2") == 8
    assert plan_codes({"today": day, "tomorrow": day}, _ww(plan_hours=0.5))[96:].count("2") == 2
    assert plan_codes({"today": [], "tomorrow": day}, _ww(plan_hours=2)) == ""   # ohne heutige Preise kein Plan


def test_decide_planned_slot():
    from app.ww_auto import decide
    on, why = decide(_ww(plan_hours=3), 40.0, 0, False, True)
    assert on is True and "3 Stunden" in why
    assert decide(_ww(plan_hours=3), 40.0, 0, False, False)[0] is False


def test_plan_hours_validation():
    assert validate({"ww_auto": {"plan_hours": 2.6}})["ww_auto"]["plan_hours"] == 2.5
    with pytest.raises(ValueError):
        validate({"ww_auto": {"plan_hours": 13}})


def test_pv_forecast_watts_sums_east_west():
    from app.compute import pv_forecast_watts
    st = {
        "sensor.o": {"attributes": {"watts": {"2026-12-11 10:00:00": 1000, "2026-12-11 11:00:00": 1500}}},
        "sensor.w": {"attributes": {"watts": {"2026-12-11 11:00:00": 500, "2026-12-11 12:00:00": 250}}},
        "sensor.x": {"attributes": {}},
    }
    assert pv_forecast_watts(st, ["sensor.o", "sensor.w", "sensor.x", "sensor.fehlt"]) == [
        ["2026-12-11 10:00:00", 1000], ["2026-12-11 11:00:00", 2000], ["2026-12-11 12:00:00", 250]]


def test_theme_glas_jarvis_erlaubt():
    for t in ("glas", "jarvis"):
        assert validate({"display": {"theme": t}}) == {"display": {"theme": t}}


def test_wblimit_lernt_nach_wartezeit(tmp_path):
    from app.wblimit import WbLimit, SETTLE_S
    wl = WbLimit(tmp_path)

    def snap(seen, price=20.0, sofort="off"):
        return {"wallbox": {"plugged": True, "enabled": True, "max_current": seen,
                            "ctl": {"max_strom": {"state": "16"}, "max_preis": {"state": "35"}, "sofort": {"state": sofort}}},
                "price": {"now": price}}

    assert wl.update(snap(10.7), now=0) is None                    # noch in der Wartezeit
    assert wl.update(snap(10.7), now=SETTLE_S + 1) == 10.7         # gelernt
    assert wl.update(snap(6.0, price=40.0), now=500) == 10.7       # Preis zu hoch: Sollwert niedrig, nichts lernen
    assert WbLimit(tmp_path).cap == 10.7                           # bleibt gespeichert
    wl.update(snap(16.0), now=1000)
    assert wl.update(snap(16.0), now=1000 + SETTLE_S + 1) is None  # Limit wurde angehoben


def test_layout_validierung():
    ok = {"display": {"layout": {"tablet": {"auto": [
        {"id": "fahrzeug", "x": 1, "y": 1, "w": 24, "h": 16}, {"id": "laden", "x": 25, "y": 1, "w": 24, "h": 16}]}}}}
    assert validate(ok) == ok
    assert validate({"display": {"layout": {"phone": {"auto": []}}}})["display"]["layout"]["phone"]["auto"] == []

    def bad(cards, profile="tablet", page="auto"):
        with pytest.raises(ValueError):
            validate({"display": {"layout": {profile: {page: cards}}}})
    c = lambda i, x, y, w, h: {"id": i, "x": x, "y": y, "w": w, "h": h}  # noqa: E731
    bad([c("fahrzeug", 1, 1, 24, 16), c("laden", 20, 1, 16, 16)])       # überlappt
    bad([c("fahrzeug", 40, 1, 16, 4)])                                  # zu breit (48 feine Spalten)
    bad([c("fahrzeug", 1, 30, 4, 4)])                                   # zu tief (32 feine Zeilen)
    bad([c("fahrzeug", 1, 1, 4, 4), c("fahrzeug", 5, 1, 4, 4)])         # doppelt
    bad([c("gibtsnicht", 1, 1, 2, 2)])
    bad([c("fahrzeug", 1, 1, 2.5, 2)])
    bad([c("fahrzeug", 1, 1, 17, 2)], profile="phone")                  # Handy hat 16 feine Spalten
    # feines Raster erlaubt Schritte unterhalb der früheren Zelle
    assert validate({"display": {"layout": {"tablet": {"auto": [c("fahrzeug", 3, 2, 7, 5)]}}}})["display"]["layout"]["tablet"]["auto"][0]["x"] == 3
    bad([], page="unbekannt-x")
    bad([c("fahrzeug", 1, 1, 2, 2)], profile="desktop")

def test_flow_validierung():
    c = lambda i, x, y, w, h: {"id": i, "x": x, "y": y, "w": w, "h": h}  # noqa: E731
    ok = [c("haus", 4, 4, 4, 4), c("pv", 1, 1, 3, 3)]
    assert validate({"display": {"flow": ok}}) == {"display": {"flow": ok}}
    assert validate({"display": {"flow": []}}) == {"display": {"flow": []}}
    for bad in ([c("pv", 1, 1, 3, 3)],                                   # Haus fehlt
                [c("haus", 1, 1, 4, 4), c("pv", 4, 4, 3, 3)],             # überlappt
                [c("haus", 46, 1, 4, 4)],                                 # zu breit
                [c("haus", 1, 1, 4, 49)],                                 # zu hoch
                [c("haus", 1, 1, 4, 4), c("haus", 5, 1, 4, 4)],           # doppelt
                [c("haus", 1, 1, 4, 4), c("kuehlschrank", 5, 1, 2, 2)],
                [c("haus", 1, 1, 1.5, 2)], "pv"):
        with pytest.raises(ValueError):
            validate({"display": {"flow": bad}})


def test_flow_side_validation():
    from app.settings import _flow
    base = [{"id": "haus", "x": 1, "y": 1, "w": 4, "h": 4}, {"id": "pv", "x": 6, "y": 1, "w": 3, "h": 3, "side": "b"}]
    out = _flow(base)
    assert out[1]["side"] == "b" and "side" not in out[0]
    import pytest
    bad = [dict(base[0]), dict(base[1], side="x")]
    with pytest.raises(ValueError):
        _flow(bad)


def test_flow_via_validation():
    import pytest
    from app.settings import _flow
    h = {"id": "haus", "x": 1, "y": 1, "w": 4, "h": 4}
    out = _flow([h, {"id": "pv", "x": 6, "y": 1, "w": 3, "h": 3, "via": [[5.2, 10], [12, 10.5]]}])
    assert out[1]["via"] == [[5, 10], [12, 10.5]]
    for bad in ([[1]], [[1, 50]], [["a", 1]], [[0, 0]] * 9, "x"):
        with pytest.raises(ValueError):
            _flow([h, {"id": "pv", "x": 6, "y": 1, "w": 3, "h": 3, "via": bad}])
    assert validate({"display": {"flow_grid": 24}}) == {"display": {"flow_grid": 24}}
    with pytest.raises(ValueError):
        validate({"display": {"flow_grid": 7}})


def test_inner_validation():
    import pytest
    from app.settings import _inner
    ok = {"auto.laden": [{"id": "kopf", "x": 1, "y": 1, "w": 24, "h": 3}, {"id": "t0", "x": 1, "y": 4, "w": 6, "h": 6}], "auto.fahrzeug": []}
    assert _inner(ok)["auto.laden"][1]["id"] == "t0"
    bad = [
        {"x.y": []},
        {"auto.laden": [{"id": "zzz", "x": 1, "y": 1, "w": 2, "h": 2}]},
        {"auto.laden": [{"id": "kopf", "x": 1, "y": 1, "w": 49, "h": 2}]},
        {"auto.laden": [{"id": "kopf", "x": 1, "y": 1, "w": 4, "h": 4}, {"id": "t0", "x": 3, "y": 3, "w": 4, "h": 4}]},
        {"auto.laden": [{"id": "kopf", "x": 1.5, "y": 1, "w": 4, "h": 4}]},
        {"auto.laden": [{"id": "kopf", "x": 1, "y": 1, "w": 4, "h": 4}, {"id": "kopf", "x": 9, "y": 1, "w": 4, "h": 4}]},
    ]
    for b in bad:
        with pytest.raises(ValueError):
            _inner(b)
    assert validate({"display": {"inner": ok}})["display"]["inner"]["auto.fahrzeug"] == []
    assert "einst-themes" in __import__("app.settings", fromlist=["LAYOUT_PAGES"]).LAYOUT_PAGES


def test_inner_parts_match_frontend():
    """Die Elemente je Karte in web/inner.js und app/settings.py müssen übereinstimmen."""
    import json, shutil, subprocess
    from pathlib import Path
    from app.settings import INNER_PARTS
    node = shutil.which("node")
    if not node:
        import pytest
        pytest.skip("node fehlt")
    root = Path(__file__).resolve().parent.parent
    out = subprocess.run([node, "-e", "import('./web/inner.js').then(m=>{const o={};for(const [k,v] of Object.entries(m.INNER))o[k]=Object.keys(v.parts);console.log(JSON.stringify(o))})"], cwd=root, capture_output=True, text=True, check=True).stdout
    js = json.loads(out)
    assert js.pop("start.raeume") == []  # Badges kommen je nach Räumen zur Laufzeit
    assert {k: tuple(v) for k, v in js.items()} == INNER_PARTS


# --- Einstellungen überstehen Updates ---------------------------------------------------------------------------
def test_settings_veralteter_teil_verwirft_nicht_alles(tmp_path):
    import yaml
    from app.settings import Settings
    (tmp_path / "settings.yaml").write_text(yaml.safe_dump({
        "display": {
            "theme": "jarvis",
            "layout": {"tablet": {
                "start": [{"id": "gibts-nicht-mehr", "x": 1, "y": 1, "w": 2, "h": 1}],
                "uebersicht": [{"id": "fluss", "x": 1, "y": 1, "w": 6, "h": 4}],
            }},
            "altes_feld": 1,
        },
        "system": {"pv_kwp": 9.5},
        "alter_bereich": {"x": 1},
    }), encoding="utf-8")
    cfg = Settings(tmp_path).get()
    assert cfg["display"]["theme"] == "jarvis"
    assert cfg["system"]["pv_kwp"] == 9.5
    assert cfg["display"]["layout"]["tablet"]["uebersicht"][0]["w"] == 24  # altes grobes Raster, auf 4 x fein umgerechnet
    assert "start" not in cfg["display"]["layout"].get("tablet", {})


def test_settings_sicherung_bei_neuer_version(tmp_path, monkeypatch):
    from app.settings import Settings
    monkeypatch.setenv("BED_VERSION", "0.15.3")
    Settings(tmp_path).update({"display": {"theme": "hell"}})
    monkeypatch.setenv("BED_VERSION", "0.16.0")
    Settings(tmp_path)
    assert (tmp_path / "settings.backup-0.15.3.yaml").exists()
    assert Settings(tmp_path).get()["display"]["theme"] == "hell"


# --- Haus-Daten (Räume, Listen, Schalten) ------------------------------------------------------------------------
def _home_fixture():
    from app.home import Registry
    reg = Registry()
    reg.load(
        [{"area_id": "wohnzimmer", "name": "Wohnzimmer"}, {"area_id": "gaste_bad", "name": "Gäste Bad"}],
        [{"id": "dev1", "area_id": "wohnzimmer", "labels": []}, {"id": "dev2", "area_id": "wohnzimmer", "labels": ["no_dboard"]}],
        [
            {"entity_id": "light.decke", "device_id": "dev1", "labels": []},
            {"entity_id": "light.versteckt", "device_id": "dev1", "labels": ["no_dboard"]},
            {"entity_id": "light.geraet_versteckt", "device_id": "dev2", "labels": []},
            {"entity_id": "light.ohne_raum", "labels": []},
            {"entity_id": "cover.fenster", "area_id": "gaste_bad", "labels": []},
            {"entity_id": "binary_sensor.fenster_kontakt", "area_id": "wohnzimmer", "labels": []},
            {"entity_id": "sensor.bat", "area_id": "wohnzimmer", "labels": []},
            {"entity_id": "sensor.temp", "area_id": "wohnzimmer", "labels": []},
            {"entity_id": "switch.steckdose", "area_id": "wohnzimmer", "labels": []},
        ],
    )
    st = lambda e, s, **a: {"entity_id": e, "state": s, "attributes": a}  # noqa: E731
    states = {s["entity_id"]: s for s in [
        st("light.decke", "on", friendly_name="Wohnzimmer Decke"), st("light.versteckt", "on"), st("light.geraet_versteckt", "on"),
        st("light.ohne_raum", "on"), st("cover.fenster", "open", current_position=60, friendly_name="Fenster"),
        st("cover.zz_alle", "open", friendly_name="Alle Rollläden", entity_id=["cover.fenster"]),
        st("binary_sensor.fenster_kontakt", "on", device_class="window"), st("sensor.bat", "12", device_class="battery"),
        st("sensor.temp", "21.5", device_class="temperature", unit_of_measurement="°C"), st("switch.steckdose", "on"),
        st("person.anna", "home", friendly_name="Anna", latitude=53.1, longitude=11.2),
    ]}
    return reg, states


def test_home_raeume_und_ausschluss():
    from app.home import build
    reg, states = _home_fixture()
    cfg = {"home": {"persons": {"person.anna": {"initials": "AB", "color": "#3DD68C"}}, "battery_low": 20}}
    h = build(states, reg, cfg)
    assert [x["id"] for x in h["lights"]] == ["light.decke"]          # no-dboard (Entität und Gerät) und ohne Raum fehlen
    assert h["lights"][0]["name"] == "Decke"                           # Raumname vorne abgeschnitten
    assert h["covers"][0]["pos"] == 60 and h["covers"][0]["room"] == "gaeste-bad"
    assert h["counts"] == {"lights": 1, "covers": 1, "unsafe": 1, "batteries": 1}  # die Gruppe zählt nicht mit
    grp = next(x for x in h["covers"] if x["id"] == "cover.zz_alle")       # Gruppe ohne Raum wird trotzdem geliefert
    assert grp["group"] is True and grp["name"] == "Alle Rollläden" and grp["members"] == 1 and grp["room"] == ""
    assert next(r for r in h["rooms"] if r["slug"] == "wohnzimmer")["temp"] == 21.5
    assert h["persons"][0]["initials"] == "AB" and h["persons"][0]["home"] is True


def test_home_schalten_nur_freigegeben():
    import asyncio
    from app import home

    class FakeHA:
        def __init__(self, states):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    reg, states = _home_fixture()
    ha = FakeHA(states)
    cfg = {"system": {"control_enabled": True}, "home": {}}
    asyncio.run(home.act(ha, reg, cfg, "toggle", ["light.decke"]))
    assert ha.calls == [("light", "turn_off", {"entity_id": ["light.decke"]})]
    for bad in (["light.versteckt"], ["switch.steckdose"], ["light.decke", "light.ohne_raum"]):
        try:
            asyncio.run(home.act(ha, reg, cfg, "off", bad))
        except home.HomeError as exc:
            assert exc.status == 403
        else:
            raise AssertionError(bad)
    assert len(ha.calls) == 1                                          # nichts davon wurde ausgeführt
    cfg["system"]["control_enabled"] = False
    try:
        asyncio.run(home.act(ha, reg, cfg, "off", ["light.decke"]))
    except home.HomeError as exc:
        assert exc.status == 403


def test_home_vertretungsplan():
    import asyncio
    from datetime import timedelta
    from app import home
    from app.home import _today, build

    reg, states = _home_fixture()
    d = _today() + timedelta(days=1)
    months = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"]
    states["sensor.plan"] = {"entity_id": "sensor.plan", "state": "0", "attributes": {
        "plan_date": f"Dienstag · {d.day}. {months[d.month - 1]} {d.year}", "last_update": "x",
        "vertretungen": [{"stunde": "3-4", "fach": "Ge", "raum": "R 234", "info": "für Ge, Vertretung"}, {"stunde": "7-8", "fach": "---", "raum": "", "info": "Sp fällt aus"}]}}
    states["binary_sensor.neu"] = {"entity_id": "binary_sensor.neu", "state": "on", "attributes": {}}
    cfg = {"home": {"school": {"entity": "sensor.plan", "who": "Kind", "changed": "binary_sensor.neu", "ack_script": "script.quittieren"}}}
    sc = build(states, reg, cfg)["school"]
    assert sc["days"][0]["label"] == "Morgen" and len(sc["days"][0]["list"]) == 2
    assert sc["days"][0]["list"][0] == {"lesson": "3-4", "subject": "Ge", "text": "für Ge, Vertretung · Raum R 234"}
    assert sc["days"][0]["list"][1]["text"] == "Sp fällt aus"          # ohne Raum kein "Raum"
    assert sc["changed"] is True and sc["can_ack"] is True
    assert build(states, reg, {"home": {}})["school"] is None          # nicht eingestellt

    class FakeHA:
        calls: list = []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    ha = FakeHA()
    asyncio.run(home.ack_school(ha, {"system": {"control_enabled": True}, **cfg}))
    assert ha.calls == [("script", "turn_on", {"entity_id": "script.quittieren"})]
    try:
        asyncio.run(home.ack_school(ha, {"system": {"control_enabled": True}, "home": {}}))
    except home.HomeError as exc:
        assert exc.status == 403
    else:
        raise AssertionError


def test_settings_school_pruefung():
    from app.settings import validate
    ok = validate({"home": {"school": {"entity": "sensor.x", "ack_script": "script.y", "who": "A"}}})
    assert ok["home"]["school"]["ack_script"] == "script.y"
    for bad in ({"ack_script": "switch.y"}, {"entity": "kein id"}, {"foo": "sensor.x"}):
        try:
            validate({"home": {"school": bad}})
        except ValueError:
            continue
        raise AssertionError(bad)


def test_settings_map_tiles():
    from app.settings import validate
    assert validate({"home": {"map_tiles": "https://t.example.com/{z}/{x}/{y}.png"}})["home"]["map_tiles"].startswith("https://")
    assert validate({"home": {"map_tiles": ""}})["home"]["map_tiles"] == ""
    for bad in ("http://t.example.com/{z}/{x}/{y}.png", "https://t.example.com/tiles.png", 5):
        try:
            validate({"home": {"map_tiles": bad}})
        except ValueError:
            continue
        raise AssertionError(bad)


def test_tiles_gueltige_adressen():
    from app import tiles
    assert tiles.valid(0, 0, 0) and tiles.valid(15, 17000, 10500)
    for bad in ((20, 0, 0), (3, 8, 0), (3, 0, 8), (-1, 0, 0), (3, -1, 0)):
        assert not tiles.valid(*bad)


def test_home_spritpreise_und_einstellung():
    from app.home import build
    from app.settings import validate
    reg, states = _home_fixture()
    states["sensor.d"] = {"entity_id": "sensor.d", "state": "1.979", "attributes": {}}
    states["sensor.s"] = {"entity_id": "sensor.s", "state": "unavailable", "attributes": {}}
    info = build(states, reg, {"home": {"fuel": {"diesel": "sensor.d", "super": "sensor.s", "place": "HEM"}}})["info"]
    assert info == {"diesel": 1.979, "super": None, "fuel_place": "HEM", "fuel_ids": {"diesel": "sensor.d", "super": "sensor.s"}}
    assert build(states, reg, {"home": {}})["info"]["diesel"] is None
    assert validate({"home": {"fuel": {"diesel": "sensor.d"}}})["home"]["fuel"] == {"diesel": "sensor.d"}
    try:
        validate({"home": {"fuel": {"diesel": "kein id"}}})
    except ValueError:
        pass
    else:
        raise AssertionError


def test_agenda_normalisieren_und_doppelte():
    from app.agenda import merge, normalize
    muell = normalize([{"summary": "Restabfalltonne", "start": "2026-12-14", "end": "2026-12-15"}], 0)       # REST-Format
    fam = normalize([
        {"summary": "Restabfalltonne", "start": {"dateTime": "2026-12-14T05:00:00+01:00"}, "end": {"dateTime": "2026-12-14T20:00:00+01:00"}, "location": "Proseken"},
        {"summary": "Zahnarzt", "start": {"dateTime": "2026-12-14T10:00:00+01:00"}, "end": {"dateTime": "2026-12-14T11:00:00+01:00"}},
        {"summary": "", "start": "2026-12-14"}, "kaputt"], 1)
    assert muell[0]["all_day"] is True and fam[0]["all_day"] is False and len(fam) == 2
    out = merge([muell, fam])
    assert [e["title"] for e in out] == ["Restabfalltonne", "Zahnarzt"]            # gleicher Titel am gleichen Tag nur einmal
    assert out[0]["cal"] == 0                                                      # der erste Kalender gewinnt


def test_settings_calendars():
    from app.settings import validate
    assert validate({"home": {"calendars": ["calendar.a", "calendar.a", "calendar.b"]}})["home"]["calendars"] == ["calendar.a", "calendar.b"]
    for bad in (["sensor.x"], "calendar.a", ["calendar.a"] * 3 + ["calendar.x%d" % i for i in range(7)]):
        try:
            validate({"home": {"calendars": bad}})
        except ValueError:
            continue
        raise AssertionError(bad)


def test_flow_start_eigene_anordnung_getrennt():
    from app.settings import validate
    node = lambda i, x, y, w, h: {"id": i, "x": x, "y": y, "w": w, "h": h}  # noqa: E731
    ok = validate({"display": {"flow_start": [node("haus", 9, 8, 6, 6), node("pv", 1, 1, 6, 4)]}})
    assert [n["id"] for n in ok["display"]["flow_start"]] == ["haus", "pv"]
    assert "flow" not in ok["display"]                                  # Energie-Seite bleibt unberührt
    assert validate({"display": {"flow_start": []}})["display"]["flow_start"] == []
    try:
        validate({"display": {"flow_start": [node("pv", 1, 1, 6, 4)]}})  # ohne Haus
    except ValueError:
        pass
    else:
        raise AssertionError


def test_raster_umrechnung_alt_nach_fein(tmp_path):
    """Gespeicherte Layouts aus dem groben Raster werden beim Laden ins feine umgerechnet, einmalig und ohne Verlust."""
    import yaml
    from app.settings import Settings, upgrade_grid
    raw = {"display": {
        "layout": {"tablet": {"auto": [{"id": "fahrzeug", "x": 2, "y": 1, "w": 5, "h": 4}]}},
        "flow": [{"id": "haus", "x": 3, "y": 2, "w": 4, "h": 4, "via": [[2.5, 3]]}], "flow_grid": 12,
        "flow_start": [{"id": "haus", "x": 1, "y": 1, "w": 8, "h": 8}],
        "inner": {"auto.laden": [{"id": "kopf", "x": 1, "y": 1, "w": 24, "h": 3}]},
    }}
    (tmp_path / "settings.yaml").write_text(yaml.safe_dump(raw), encoding="utf-8")
    d = Settings(tmp_path).get()["display"]
    assert d["layout"]["tablet"]["auto"][0] == {"id": "fahrzeug", "x": 5, "y": 1, "w": 20, "h": 16}
    assert d["flow"][0] == {"id": "haus", "x": 9, "y": 5, "w": 16, "h": 16, "via": [[10.0, 12]]}
    assert d["flow_start"][0]["w"] == 16 and d["inner"]["auto.laden"][0]["w"] == 48
    assert d["grid_v"] == 2 and d["flow_grid"] == 48
    once = upgrade_grid(raw)
    assert upgrade_grid(once) == once  # zweimal ändert nichts
    # Speichern einer anderen Seite schreibt die umgerechneten Werte samt Kennzeichen
    Settings(tmp_path).update({"display": {"theme": "hell"}})
    saved = yaml.safe_load((tmp_path / "settings.yaml").read_text(encoding="utf-8"))["display"]
    assert saved["grid_v"] == 2 and saved["layout"]["tablet"]["auto"][0]["w"] == 20
    assert Settings(tmp_path).get()["display"]["layout"]["tablet"]["auto"][0]["w"] == 20


def test_layout_seiten_listen_und_kalender():
    """Listen- und Kalenderseiten sind im Layout-Editor änderbar und stimmen mit dem Frontend überein."""
    import re
    from pathlib import Path
    from app.settings import LAYOUT_PAGES, validate
    js = (Path(__file__).resolve().parent.parent / "web" / "layout.js").read_text()
    for page in ("liste-lichter", "liste-rollos", "liste-sicherheit", "liste-batterien", "kalender"):
        assert page in LAYOUT_PAGES
        for cid in LAYOUT_PAGES[page][1]:
            assert re.search(rf"\b{cid}:", js), (page, cid)
    ok = {"tablet": {"liste-rollos": [{"id": "gruppen", "x": 1, "y": 1, "w": 48, "h": 4}, {"id": "offen", "x": 1, "y": 5, "w": 24, "h": 27}]}}
    assert validate({"display": {"layout": ok}})["display"]["layout"]["tablet"]["liste-rollos"][1]["id"] == "offen"


def _kamin_states():
    def st(eid, state, **a):
        return {"entity_id": eid, "state": state, "attributes": a}
    return {s["entity_id"]: s for s in [
        st("switch.aduro_h3_power", "off"), st("sensor.aduro_h3_state", "Aus"),
        st("number.aduro_h3_heat_level", "2", min=1, max=3, step=1), st("number.aduro_h3_target_temperature", "22.0", min=5, max=35, step=1),
        st("sensor.aduro_h3_pellet_percentage", "64.0"), st("sensor.aduro_h3_boiler_temp", "20.4"),
        st("automation.wohnzimmer_kaminsteuerung", "on"),
        st("input_datetime.kamin_start", "05:00:00"), st("input_datetime.kamin_ende", "21:30:00"),
        st("input_number.kamin_temp_ein", "22.0", min=10, max=30, step=0.5), st("input_number.kamin_temp_aus", "23.5", min=10, max=30, step=0.5),
        st("light.fremd", "off"),
    ]}


def test_kamin_daten_und_schalten():
    import asyncio
    import pytest
    from app import home

    class FakeHA:
        def __init__(self, states):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    states = _kamin_states()
    f = home._fireplace(states, {"home": {}})
    assert f["on"] is False and f["state"] == "Aus" and f["temp"] == 20.4 and f["start"] == "05:00" and f["end"] == "21:30"
    assert f["level"] == {"v": 2.0, "min": 1.0, "max": 3.0, "step": 1.0} and f["temp_on"]["step"] == 0.5
    assert home._fireplace({}, {"home": {}}) is None                    # ohne Ofen keine Karte
    ha, cfg = FakeHA(states), {"system": {"control_enabled": True}, "home": {}}
    run = lambda k, v: asyncio.run(home.fireplace_act(ha, cfg, k, v))  # noqa: E731
    run("power", True)
    run("level", 3)
    run("target", 23)
    run("temp_on", 23.0)
    run("start", "06:30")
    assert ha.calls == [
        ("switch", "turn_on", {"entity_id": "switch.aduro_h3_power"}),
        ("number", "set_value", {"entity_id": "number.aduro_h3_heat_level", "value": 3}),
        ("number", "set_value", {"entity_id": "number.aduro_h3_target_temperature", "value": 23}),
        ("input_number", "set_value", {"entity_id": "input_number.kamin_temp_ein", "value": 23.0}),
        ("input_datetime", "set_datetime", {"entity_id": "input_datetime.kamin_start", "time": "06:30:00"}),
    ]
    n = len(ha.calls)
    bad = [("level", 4), ("level", True), ("target", 99), ("temp_on", 24.0), ("temp_off", 21.0), ("start", "25:00"), ("start", "6:30"),
           ("power", "on"), ("light", True), ("sensor", 1), ("state", True), ("../x", 1)]
    for k, v in bad:
        with pytest.raises(home.HomeError):
            run(k, v)
    assert len(ha.calls) == n                                           # nichts davon wurde ausgeführt
    cfg["system"]["control_enabled"] = False
    with pytest.raises(home.HomeError):
        run("power", False)


def test_kamin_einstellungen_pruefen():
    from app.settings import validate
    assert validate({"home": {"fireplace": {"power": "switch.ofen", "auto": ""}}})["home"]["fireplace"]["power"] == "switch.ofen"
    for bad in ({"power": "kein-entity"}, {"unbekannt": "switch.x"}, {"name": "x" * 50}):
        try:
            validate({"home": {"fireplace": bad}})
        except ValueError:
            continue
        raise AssertionError(bad)


def test_layout_raumseiten_je_raum():
    """Jeder Raum bekommt eine eigene Layout-Seite raum-<slug>, auch für künftige Räume."""
    import pytest
    from app.settings import validate
    cards = [{"id": "klima", "x": 1, "y": 1, "w": 48, "h": 8}, {"id": "lichter", "x": 1, "y": 9, "w": 24, "h": 20}]
    out = validate({"display": {"layout": {"tablet": {"raum-wohnzimmer": cards, "raum-gaeste-bad": cards}}}})["display"]["layout"]["tablet"]
    assert set(out) == {"raum-wohnzimmer", "raum-gaeste-bad"}
    for bad in ("raum-", "raum-Wohn", "raum-x y", "raum-" + "a" * 50, "raum_x"):
        with pytest.raises(ValueError):
            validate({"display": {"layout": {"tablet": {bad: cards}}}})
    with pytest.raises(ValueError):                                     # nur die Karten der Raumseite
        validate({"display": {"layout": {"tablet": {"raum-kueche": [{"id": "fluss", "x": 1, "y": 1, "w": 4, "h": 4}]}}}})


def test_sonnenautomatik_bedingungen_und_einstellungen(monkeypatch):
    import asyncio
    import tempfile
    from pathlib import Path
    import pytest
    from app import sun_blinds as sb
    from app.settings import DEFAULTS, validate
    cfg = {"sun_blinds": {**DEFAULTS["sun_blinds"], "open_elevation": 3.0, "open_not_before": "06:30", "close_elevation": -3.0}, "system": {"control_enabled": True}}
    sun = lambda e, rising: {"elevation": e, "rising": rising}  # noqa: E731
    assert sb.conditions(cfg, sun(5, True), "07:00") == (True, False)
    assert sb.conditions(cfg, sun(5, True), "06:00") == (False, False)          # nicht vor der Uhrzeit
    assert sb.conditions(cfg, sun(1, True), "07:00") == (False, False)          # Sonne noch zu tief
    assert sb.conditions(cfg, sun(5, False), "17:00") == (False, False)         # abends: erst unter der Grenze
    assert sb.conditions(cfg, sun(-4, False), "17:00") == (False, True)
    assert sb.conditions(cfg, sun(-4, True), "05:00") == (False, False)         # morgens dunkel: nicht schließen
    home = {"covers": [{"id": "cover.a", "pos": 0}, {"id": "cover.b", "pos": 0}, {"id": "cover.alle", "pos": 0, "group": True}]}
    cfg["sun_blinds"]["exclude"] = ["cover.b"]
    assert sb.targets(home, cfg) == ["cover.a"]                                  # keine Gruppen, keine Ausnahmen
    cfg["sun_blinds"].update(exclude_open=["cover.a"], exclude_close=[])         # Ausnahmen getrennt je Richtung
    assert sb.targets(home, cfg, "open") == ["cover.b"] and sb.targets(home, cfg, "close") == ["cover.a", "cover.b"]
    cfg["sun_blinds"].update(exclude_open=None, exclude_close=None)               # ohne eigene Liste gilt die gemeinsame
    assert sb.targets(home, cfg, "open") == sb.targets(home, cfg, "close") == ["cover.a"]

    states = {"sun.sun": {"state": "above_horizon", "attributes": {"elevation": 5.04, "azimuth": 101.2, "rising": True}}}
    assert sb.sun_state(states) == {"elevation": 5.0, "azimuth": 101, "rising": True, "next_rising": None, "next_setting": None}
    assert sb.sun_state({}) is None

    class FakeHA:
        connected = True
        def __init__(self):
            self.states, self.calls = states, []
        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    class FakeSettings:
        def get(self):
            return cfg
    ha = FakeHA()
    d = tempfile.mkdtemp()
    b = sb.SunBlinds(ha, FakeSettings(), None, Path(d))
    monkeypatch.setattr(sb.homemod, "build", lambda *a, **k: home)
    cfg["sun_blinds"]["enabled"] = True
    states["sun.sun"]["attributes"].update(elevation=1.0)
    asyncio.run(b.tick())                                                        # erster Lauf merkt sich nur den Stand
    assert ha.calls == []
    states["sun.sun"]["attributes"].update(elevation=4.0)
    monkeypatch.setattr(sb, "_now_hm", lambda: "07:00")
    asyncio.run(b.tick())
    assert ha.calls == [("cover", "open_cover", {"entity_id": ["cover.a"]})]
    asyncio.run(b.tick())                                                        # gleiche Lage: nicht noch einmal
    assert len(ha.calls) == 1
    b2 = sb.SunBlinds(ha, FakeSettings(), None, Path(d))                        # Neustart: ebenfalls nicht noch einmal
    asyncio.run(b2.tick())
    assert len(ha.calls) == 1
    states["sun.sun"]["attributes"].update(elevation=-4.0, rising=False)
    asyncio.run(b2.tick())
    assert ha.calls[-1] == ("cover", "close_cover", {"entity_id": ["cover.a"]})

    # Öffnen und Schließen getrennt: nur Schließen eingeschaltet
    cfg["sun_blinds"].update(open_enabled=False, close_enabled=True)
    assert (sb.active(cfg, "open"), sb.active(cfg, "close")) == (False, True)
    n = len(ha.calls)
    states["sun.sun"]["attributes"].update(elevation=4.0, rising=True)
    asyncio.run(b2.tick())                                                       # Öffnen ist aus: keine Aktion
    assert len(ha.calls) == n
    states["sun.sun"]["attributes"].update(elevation=-4.0, rising=False)
    asyncio.run(b2.tick())
    assert ha.calls[-1][1] == "close_cover" and len(ha.calls) == n + 1
    cfg["sun_blinds"].update(open_enabled=None, close_enabled=None, enabled=False)  # ohne eigene Schalter gilt der alte gemeinsame
    assert (sb.active(cfg, "open"), sb.active(cfg, "close")) == (False, False)

    assert validate({"sun_blinds": {"enabled": True, "open_enabled": False, "open_elevation": 3.2, "open_not_before": "", "exclude": ["cover.b", "cover.a", "cover.b"]}})["sun_blinds"] == {
        "enabled": True, "open_enabled": False, "open_elevation": 3.0, "open_not_before": "", "exclude": ["cover.a", "cover.b"]}
    assert validate({"sun_blinds": {"exclude_open": ["cover.b", "cover.a"], "exclude_close": None}})["sun_blinds"] == {"exclude_open": ["cover.a", "cover.b"], "exclude_close": None}
    for bad in ({"exclude_close": ["light.x"]}, {"exclude_open": "cover.a"}, {"close_enabled": "ja"}, {"open_elevation": 99}, {"enabled": "ja"}, {"open_not_before": "7:00"}, {"exclude": ["light.x"]}, {"exclude": "cover.a"}, {"unbekannt": 1}):
        with pytest.raises(ValueError):
            validate({"sun_blinds": bad})


def test_raum_geraete_liste_und_steuerung():
    """Geräte im Raum (Fernseher, Schalter …): nur sichtbare, passende Aktionen, sonst nichts."""
    import asyncio
    from app import home
    from app.home import Registry
    reg = Registry()
    reg.load(
        [{"area_id": "wohnzimmer", "name": "Wohnzimmer"}],
        [{"id": "ofen", "area_id": "wohnzimmer", "labels": []}],
        [{"entity_id": e, "area_id": "wohnzimmer", "labels": []} for e in (
            "media_player.tv", "switch.ambilight", "select.stimmung", "number.hell", "scene.film", "script.aus", "switch.nicht_da", "light.l")]
        + [{"entity_id": "switch.neustart", "area_id": "wohnzimmer", "labels": [], "entity_category": "config"},
           {"entity_id": "switch.aduro_h3_power", "device_id": "ofen", "labels": []}, {"entity_id": "switch.ofen_extra", "device_id": "ofen", "labels": []},
           {"entity_id": "switch.versteckt", "area_id": "wohnzimmer", "labels": ["no_dboard"]}],
    )
    st = lambda e, s, **a: {"entity_id": e, "state": s, "attributes": a}  # noqa: E731
    states = {s["entity_id"]: s for s in [
        st("media_player.tv", "on", device_class="tv", friendly_name="Wohnzimmer Fernseher", source="HDMI 1", source_list=["HDMI 1", "HDMI 2"], volume_level=0.3, supported_features=155581),
        st("switch.ambilight", "off"), st("switch.neustart", "off"), st("switch.aduro_h3_power", "off"), st("switch.ofen_extra", "off"), st("switch.versteckt", "on"),
        st("switch.nicht_da", "unavailable"), st("select.stimmung", "Hell", options=["Hell", "Film"]), st("number.hell", "50", min=0, max=100, step=10),
        st("scene.film", "unknown"), st("script.aus", "off"), st("light.l", "on"),
    ]}

    class FakeHA:
        def __init__(self):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    cfg = {"system": {"control_enabled": True}, "home": {}}
    h = home.build(states, reg, cfg)
    ids = {d["id"] for d in h["devices"]}
    assert ids == {"media_player.tv", "switch.ambilight", "select.stimmung", "number.hell", "scene.film", "script.aus"}   # Konfiguration, Kamin, versteckt, nicht erreichbar fehlen
    tv = next(d for d in h["devices"] if d["id"] == "media_player.tv")
    assert tv["tv"] and tv["on"] and tv["sources"] == ["HDMI 1", "HDMI 2"] and tv["can"]["step"] and tv["can"]["power"]
    ha = FakeHA()
    run = lambda i, o, v=None: asyncio.run(home.device_act(ha, reg, cfg, i, o, v))  # noqa: E731
    run("media_player.tv", "power", False)
    run("media_player.tv", "vol_step", 1)
    run("media_player.tv", "source", "HDMI 2")
    run("switch.ambilight", "power", True)
    run("select.stimmung", "option", "Film")
    run("number.hell", "value", 63)
    run("scene.film", "run")
    assert ha.calls == [
        ("media_player", "turn_off", {"entity_id": "media_player.tv"}),
        ("media_player", "volume_up", {"entity_id": "media_player.tv"}),
        ("media_player", "select_source", {"entity_id": "media_player.tv", "source": "HDMI 2"}),
        ("switch", "turn_on", {"entity_id": "switch.ambilight"}),
        ("select", "select_option", {"entity_id": "select.stimmung", "option": "Film"}),
        ("number", "set_value", {"entity_id": "number.hell", "value": 60}),
        ("scene", "turn_on", {"entity_id": "scene.film"}),
    ]
    n = len(ha.calls)
    bad = [("switch.neustart", "power", True), ("switch.aduro_h3_power", "power", True), ("light.l", "power", False), ("switch.nicht_da", "power", True),
           ("media_player.tv", "source", "HDMI 9"), ("media_player.tv", "vol_step", 5), ("media_player.tv", "mute", "ja"), ("select.stimmung", "option", "Nacht"),
           ("number.hell", "value", 500), ("number.hell", "value", True), ("switch.ambilight", "value", 1), ("scene.film", "power", True),
           (["switch.ambilight"], "power", True), ("switch.ambilight", 1, True)]
    for i, o, v in bad:
        with pytest.raises(home.HomeError):
            run(i, o, v)
    assert len(ha.calls) == n
    cfg["system"]["control_enabled"] = False
    with pytest.raises(home.HomeError):
        run("switch.ambilight", "power", False)


def test_raumtemperatur_fester_sensor():
    """Im Wohnzimmer zählt nur der eingestellte Sensor, andere Räume mitteln weiter, leerer Eintrag schaltet ab."""
    from app.home import build
    from app.settings import validate
    reg, states = _home_fixture()
    states["sensor.wohnzimmer_blu_ht_temperature"] = {"entity_id": "sensor.wohnzimmer_blu_ht_temperature", "state": "22.8", "attributes": {}}
    wz = lambda cfg: next(r for r in build(states, reg, cfg)["rooms"] if r["slug"] == "wohnzimmer")["temp"]  # noqa: E731
    assert wz({"home": {}}) == 22.8                                              # Voreinstellung: Blu HT
    assert wz({"home": {"room_temp": {"wohnzimmer": ""}}}) == 21.5               # abgeschaltet: Durchschnitt wie vorher
    states["sensor.wohnzimmer_blu_ht_temperature"]["state"] = "unavailable"
    assert wz({"home": {}}) == 21.5                                              # Sensor ohne Wert: Rückfall auf Durchschnitt
    assert validate({"home": {"room_temp": {"kueche": "sensor.kueche_temp"}}})["home"]["room_temp"] == {"kueche": "sensor.kueche_temp"}
    for bad in ({"Küche": "sensor.x"}, {"kueche": "light.x"}, {"kueche": 5}, []):
        with pytest.raises(ValueError):
            validate({"home": {"room_temp": bad}})


def test_raumsensoren_ohne_technik_und_fernseher_ohne_duplikate():
    """CPU-/Server-Temperaturen zählen nicht zur Raumtemperatur; Fernseher erscheinen je Raum nur einmal."""
    from app import home
    from app.home import Registry
    reg = Registry()
    ents = ["sensor.bu_wand_temp", "sensor.bu_jarvis_cpu_temperature", "sensor.bu_diag_temp", "sensor.bu_wand_hum", "media_player.kz_tv", "media_player.kz_tv_cast",
            "media_player.kz_echo", "media_player.kz_mirror"]
    reg.load([{"area_id": "kinderzimmer", "name": "Kinderzimmer"}, {"area_id": "buero", "name": "Büro"}], [],
             [{"entity_id": e, "area_id": "buero" if e.startswith("sensor") else "kinderzimmer", "labels": [], **({"entity_category": "diagnostic"} if e == "sensor.bu_diag_temp" else {})} for e in ents])
    st = lambda e, s, **a: {"entity_id": e, "state": s, "attributes": a}  # noqa: E731
    states = {s["entity_id"]: s for s in [
        st("sensor.bu_wand_temp", "20.4", device_class="temperature", friendly_name="Büro Wand Temperatur"),
        st("sensor.bu_jarvis_cpu_temperature", "34", device_class="temperature", friendly_name="Büro Jarvis CPU temperature"),
        st("sensor.bu_diag_temp", "40", device_class="temperature", friendly_name="Büro Diagnose"),
        st("sensor.bu_wand_hum", "68", device_class="humidity"),
        st("media_player.kz_tv", "off", device_class="tv", friendly_name="Kinderzimmer TV"),
        st("media_player.kz_tv_cast", "idle", friendly_name="Kinderzimmer TV"),
        st("media_player.kz_echo", "idle", device_class="speaker", friendly_name="Kinderzimmer Echo"),
        st("media_player.kz_mirror", "idle", mass_player_type="player", friendly_name="Kinderzimmer Fernseher"),
    ]}
    h = home.build(states, reg, {"home": {}})
    bu = next(r for r in h["rooms"] if r["slug"] == "buero")
    assert bu["temp"] == 20.4 and bu["hum"] == 68
    assert sorted(d["id"] for d in h["devices"]) == ["media_player.kz_echo", "media_player.kz_tv"]


def test_raum_elemente_anordnen():
    """Jede Raumseite kann die Elemente ihrer Karten anordnen; Elemente in web/inner.js und app/settings.py stimmen überein."""
    import json, shutil, subprocess
    from pathlib import Path
    import pytest
    from app.settings import ROOM_INNER_PARTS, _inner, validate
    node = shutil.which("node")
    if node:
        root = Path(__file__).resolve().parent.parent
        out = subprocess.run([node, "-e", "import('./web/inner.js').then(m=>{const o={};for(const [k,v] of Object.entries(m.ROOM_INNER))o[k]=Object.keys(v.parts);console.log(JSON.stringify(o))})"],
                             cwd=root, capture_output=True, text=True, check=True).stdout
        assert {k: tuple(v) for k, v in json.loads(out).items()} == ROOM_INNER_PARTS
    ok = {"raum-kinderzimmer.lichter": [{"id": "liste", "x": 1, "y": 1, "w": 48, "h": 40}, {"id": "kopf", "x": 1, "y": 41, "w": 48, "h": 8}]}
    assert _inner(ok)["raum-kinderzimmer.lichter"][0]["id"] == "liste"
    assert validate({"display": {"inner": ok}})["display"]["inner"]["raum-kinderzimmer.lichter"][1]["id"] == "kopf"
    for bad in ({"raum-kueche.gibtsnicht": []}, {"raum-.lichter": []}, {"raum-Küche.lichter": []}, {"raum-kueche.lichter": [{"id": "temp", "x": 1, "y": 1, "w": 4, "h": 4}]},
                {"raum-kueche.lichter": [{"id": "kopf", "x": 1, "y": 1, "w": 10, "h": 10}, {"id": "liste", "x": 5, "y": 5, "w": 10, "h": 10}]}):
        with pytest.raises(ValueError):
            _inner(bad)


def test_start_raumbadges_anordnen():
    """Die Badges der Raumleiste lassen sich auf der Startseite anordnen (Elemente nach Raum-Name, nicht fest)."""
    import pytest
    from app.settings import _inner, validate
    ok = {"start.raeume": [{"id": "r-wohnzimmer", "x": 1, "y": 1, "w": 12, "h": 6}, {"id": "e-energie", "x": 13, "y": 1, "w": 12, "h": 6}]}
    assert _inner(ok)["start.raeume"][1]["id"] == "e-energie"
    assert validate({"display": {"inner": ok}})["display"]["inner"]["start.raeume"][0]["id"] == "r-wohnzimmer"
    for bad in ({"start.raeume": [{"id": "wohnzimmer", "x": 1, "y": 1, "w": 4, "h": 4}]},
                {"start.raeume": [{"id": "e-sonstiges", "x": 1, "y": 1, "w": 4, "h": 4}]},
                {"start.raeume": [{"id": "r-A b", "x": 1, "y": 1, "w": 4, "h": 4}]},
                {"start.raeume": [{"id": "r-a", "x": 1, "y": 1, "w": 10, "h": 10}, {"id": "r-b", "x": 5, "y": 5, "w": 10, "h": 10}]}):
        with pytest.raises(ValueError):
            _inner(bad)


def test_raeume_umbenennen_und_ausblenden():
    """Standardnamen (Wohnen, Kind, ...), ausgeblendeter Raum „unklar“, Überschreiben über home.rooms."""
    import pytest
    from app.home import build
    from app.settings import validate
    reg, states = _home_fixture()
    reg.areas["a_unklar"] = {"name": "unklar"}
    reg.areas["a_wz2"] = {"name": "Schlafzimmer"}
    rooms = lambda cfg: {r["slug"]: r["name"] for r in build(states, reg, cfg)["rooms"]}  # noqa: E731
    r = rooms({"home": {}})
    assert "unklar" not in r and r["wohnzimmer"] == "Wohnen" and r["schlafzimmer"] == "Schlafen"
    r = rooms({"home": {"rooms": {"wohnzimmer": {"name": "Stube"}, "unklar": {"hidden": False}}}})
    assert r["wohnzimmer"] == "Stube" and r["unklar"] == "unklar"
    assert validate({"home": {"rooms": {"kueche": {"name": "Kochen", "hidden": False}}}})["home"]["rooms"]["kueche"]["name"] == "Kochen"
    for bad in ({"Küche": {"name": "x"}}, {"kueche": {"name": 5}}, {"kueche": {"hidden": "ja"}}, {"kueche": {"farbe": "rot"}}, []):
        with pytest.raises(ValueError):
            validate({"home": {"rooms": bad}})


def test_garagentor_karte_und_steuerung():
    """Tore (device_class garage/gate) bekommen eine eigene Karte; bedient werden nur dieses Tor und seine Tasten."""
    import asyncio
    import pytest
    from app.home import HomeError, build, gate_act
    reg, states = _home_fixture()
    reg.areas["garage"] = {"area_id": "garage", "name": "Garage"}
    reg.devices["dg"] = {"id": "dg", "area_id": "garage", "labels": []}
    for e in ("cover.tor", "button.tor_vent", "button.tor_half", "button.tor_impulse"):
        reg.entities[e] = {"entity_id": e, "device_id": "dg", "labels": []}
    st = lambda e, s, **a: {"entity_id": e, "state": s, "attributes": a}  # noqa: E731
    states.update({x["entity_id"]: x for x in [st("cover.tor", "closed", device_class="garage", current_position=0, friendly_name="Tor", supported_features=15),
                                                st("button.tor_vent", "unknown"), st("button.tor_half", "unknown"), st("button.tor_impulse", "unknown")]})
    cfg = {"home": {}, "system": {"control_enabled": True}}
    g = build(states, reg, cfg)["gates"]
    assert len(g) == 1 and g[0]["room"] == "garage" and g[0]["state"] == "closed" and g[0]["can"]["stop"] is True
    assert [x["op"] for x in g[0]["extras"]] == ["half", "vent"]                 # Impuls-Taste wird nicht angeboten

    class FakeHA:
        def __init__(self):
            self.states, self.calls = states, []
        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data["entity_id"]))
    ha = FakeHA()
    run = lambda op, eid="cover.tor": asyncio.run(gate_act(ha, reg, cfg, eid, op))  # noqa: E731
    run("open"); run("close"); run("stop"); run("vent")
    assert ha.calls == [("cover", "open_cover", "cover.tor"), ("cover", "close_cover", "cover.tor"), ("cover", "stop_cover", "cover.tor"), ("button", "press", "button.tor_vent")]
    for eid, op in (("cover.fenster", "open"), ("cover.tor", "impulse"), ("cover.tor", "toggle"), ("cover.tor", "set_position"), (5, "open")):
        with pytest.raises((HomeError, TypeError)):
            run(op, eid)
    assert len(ha.calls) == 4
    cfg["system"]["control_enabled"] = False
    with pytest.raises(HomeError):
        run("open")


def test_sonnenautomatik_wochentage_und_zeiten():
    """Öffnen und Schließen nur an gewählten Wochentagen, eigene früheste Uhrzeit je Tag (Montag = 0)."""
    import pytest
    from app import sun_blinds as sb
    from app.settings import DEFAULTS, validate
    cfg = {"sun_blinds": {**DEFAULTS["sun_blinds"], "open_elevation": 3.0, "open_not_before": "06:30", "close_elevation": -3.0}}
    s = cfg["sun_blinds"]
    up, down = {"elevation": 5, "rising": True}, {"elevation": -4, "rising": False}
    assert sb.conditions(cfg, up, "07:00", (2, 2)) == (True, False)              # alle Tage Standard
    s.update(open_days=[0, 1, 2, 3, 4], close_days=[4, 5, 6], open_times={"5": "09:00", "6": ""})
    assert sb.conditions(cfg, up, "07:00", (5, 5))[0] is False                    # Samstag kein Öffnen
    assert sb.conditions(cfg, up, "07:00", (0, 0))[0] is True
    s["open_days"] = [0, 5, 6]
    assert sb.conditions(cfg, up, "08:00", (5, 5))[0] is False                    # Samstag erst ab 09:00
    assert sb.conditions(cfg, up, "09:00", (5, 5))[0] is True
    assert sb.conditions(cfg, up, "05:00", (6, 6))[0] is True                     # Sonntag ohne Grenze
    assert sb.conditions(cfg, up, "06:00", (0, 0))[0] is False                    # Montag: allgemeine Zeit 06:30
    assert sb.conditions(cfg, down, "20:00", (1, 1))[1] is False                  # Dienstag kein Schließen
    assert sb.conditions(cfg, down, "20:00", (4, 4))[1] is True
    assert sb.conditions(cfg, down, "01:00", (5, 4))[1] is True                   # nach Mitternacht gilt der Vorabend
    assert sb.not_before(cfg, 5) == "09:00" and sb.not_before(cfg, 6) == "" and sb.not_before(cfg, 1) == "06:30"
    assert validate({"sun_blinds": {"open_days": [3, 1, 1], "open_times": {"1": "07:15", "6": ""}}})["sun_blinds"] == {"open_days": [1, 3], "open_times": {"1": "07:15", "6": ""}}
    for bad in ({"open_days": [7]}, {"close_days": [True]}, {"open_days": "Mo"}, {"open_times": {"7": "06:00"}}, {"open_times": {"1": "6:00"}}, {"open_times": []}):
        with pytest.raises(ValueError):
            validate({"sun_blinds": bad})


def test_rollo_popup_position_und_stopp():
    import asyncio
    from app import home

    reg = home.Registry()
    reg.areas = {"wz": {"area_id": "wz", "name": "Wohnzimmer"}}
    reg.entities = {"cover.a": {"area_id": "wz"}, "cover.b": {"area_id": "wz"}}
    reg.ready = True
    states = {
        "cover.a": {"entity_id": "cover.a", "state": "open", "attributes": {"current_position": 40, "supported_features": 15}},
        "cover.b": {"entity_id": "cover.b", "state": "closed", "attributes": {"supported_features": 3}},
    }

    class HA:
        def __init__(self):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    ha, cfg = HA(), {"system": {}, "home": {}}
    asyncio.run(home.act(ha, reg, cfg, "position", ["cover.a"], 25))
    asyncio.run(home.act(ha, reg, cfg, "stop", ["cover.a"]))
    assert ha.calls == [("cover", "set_cover_position", {"entity_id": ["cover.a"], "position": 25}), ("cover", "stop_cover", {"entity_id": ["cover.a"]})]
    for op, ids, value in (("position", ["cover.a"], 101), ("position", ["cover.a"], None), ("position", ["cover.b"], 50), ("stop", ["cover.b"], None)):
        try:
            asyncio.run(home.act(ha, reg, cfg, op, ids, value))
        except home.HomeError as exc:
            assert exc.status in (403, 422)
        else:
            raise AssertionError((op, ids, value))
    assert len(ha.calls) == 2


def test_licht_popup_helligkeit_farbe_effekt():
    import asyncio
    from app import home

    reg = home.Registry()
    reg.areas = {"wz": {"area_id": "wz", "name": "Wohnzimmer"}}
    reg.entities = {e: {"area_id": "wz"} for e in ("light.dimmer", "light.streifen", "light.schalter", "light.weiss")}
    reg.ready = True
    states = {
        "light.dimmer": {"entity_id": "light.dimmer", "state": "on", "attributes": {"supported_color_modes": ["brightness"], "brightness": 128}},
        "light.streifen": {"entity_id": "light.streifen", "state": "off", "attributes": {"supported_color_modes": ["rgb"], "effect_list": ["Solid", "Rainbow"]}},
        "light.schalter": {"entity_id": "light.schalter", "state": "on", "attributes": {"supported_color_modes": ["onoff"]}},
        "light.weiss": {"entity_id": "light.weiss", "state": "on", "attributes": {"supported_color_modes": ["color_temp"], "color_temp_kelvin": 3000,
                                                                                   "min_color_temp_kelvin": 2200, "max_color_temp_kelvin": 6500, "brightness": 255}},
    }

    class HA:
        def __init__(self):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    ha, cfg = HA(), {"system": {}, "home": {}}
    lights = {x["id"]: x for x in home.build(states, reg, cfg)["lights"]}
    assert lights["light.dimmer"]["bri"] == 50 and lights["light.dimmer"]["can"] == {"bri": True, "color": False, "ct": False, "fx": False}
    assert lights["light.streifen"]["can"]["color"] and lights["light.streifen"]["can"]["fx"] and lights["light.streifen"]["bri"] is None
    assert lights["light.weiss"]["ct"] == {"v": 3000, "min": 2200, "max": 6500}
    assert not any(lights["light.schalter"]["can"].values())
    assert "effect_list" not in str(lights)   # die lange Liste kommt erst beim Öffnen
    assert home.light_effects(states, reg, cfg, "light.streifen") == ["Solid", "Rainbow"]

    asyncio.run(home.act(ha, reg, cfg, "brightness", ["light.dimmer"], 30))
    asyncio.run(home.act(ha, reg, cfg, "color", ["light.streifen"], [200, 80]))
    asyncio.run(home.act(ha, reg, cfg, "effect", ["light.streifen"], "Rainbow"))
    asyncio.run(home.act(ha, reg, cfg, "color_temp", ["light.weiss"], 4000))
    assert ha.calls == [
        ("light", "turn_on", {"entity_id": ["light.dimmer"], "brightness_pct": 30}),
        ("light", "turn_on", {"entity_id": ["light.streifen"], "hs_color": [200.0, 80.0]}),
        ("light", "turn_on", {"entity_id": ["light.streifen"], "effect": "Rainbow"}),
        ("light", "turn_on", {"entity_id": ["light.weiss"], "color_temp_kelvin": 4000}),
    ]
    bad = [("brightness", ["light.schalter"], 50), ("brightness", ["light.dimmer"], 0), ("color", ["light.dimmer"], [10, 10]),
           ("color", ["light.streifen"], [400, 10]), ("effect", ["light.streifen"], "Gibt es nicht"), ("color_temp", ["light.weiss"], 9000),
           ("brightness", ["cover.irgendwas"], 50)]
    for op, ids, value in bad:
        try:
            asyncio.run(home.act(ha, reg, cfg, op, ids, value))
        except home.HomeError as exc:
            assert exc.status in (403, 422)
        else:
            raise AssertionError((op, ids, value))
    assert len(ha.calls) == 4


def test_sensor_statistik_auswahl_und_arten():
    import asyncio
    from app import sensor_history as sh

    states = {
        "sensor.temp": {"state": "21.5", "attributes": {"unit_of_measurement": "°C", "state_class": "measurement", "friendly_name": "Temperatur"}},
        "sensor.zaehler": {"state": "1234.5", "attributes": {"unit_of_measurement": "kWh", "state_class": "total_increasing"}},
        "sensor.roh": {"state": "7", "attributes": {"unit_of_measurement": "ct"}},
        "binary_sensor.fenster": {"state": "off", "attributes": {"device_class": "window"}},
        "sensor.versteckt": {"state": "1", "attributes": {}},
        "light.lampe": {"state": "on", "attributes": {}},
    }
    excluded = lambda e: e == "sensor.versteckt"  # noqa: E731
    assert sh.check_ids(states, excluded, "sensor.temp,binary_sensor.fenster,sensor.temp") == ["sensor.temp", "binary_sensor.fenster"]
    assert sh.check_ids(states, excluded, "light.lampe") == ["light.lampe"]   # Verlauf gibt es für jede Entität
    for bad in ("", "sensor.versteckt", "sensor.gibtsnicht", ",".join(["sensor.temp"] * 1 + [f"sensor.x{i}" for i in range(6)])):
        try:
            sh.check_ids(states, excluded, bad)
        except sh.SensorError as exc:
            assert exc.status in (403, 422)
        else:
            raise AssertionError(bad)

    t0 = 1_700_000_000_000

    class HA:
        def __init__(self):
            self.states, self.cmds, self.rest = states, [], []

        async def command(self, payload):
            self.cmds.append(payload)
            if payload["types"] == ["change"]:
                return {"sensor.zaehler": [{"start": t0, "change": 1.5}, {"start": t0 + 3600_000, "change": 2.25}]}
            return {"sensor.temp": [{"start": t0, "mean": 21.0, "min": 20.5, "max": 21.5}]}

        async def rest_get(self, path, params):
            self.rest.append(params["filter_entity_id"])
            now = sh.datetime.now(sh.timezone.utc)
            iso = lambda m: (now - sh.timedelta(minutes=m)).isoformat()  # noqa: E731
            return [[{"entity_id": "sensor.roh", "state": "5", "last_changed": iso(120)}, {"state": "9", "last_changed": iso(30)}, {"state": "unavailable", "last_changed": iso(10)}],
                    [{"entity_id": "binary_sensor.fenster", "state": "on", "last_changed": iso(90)}, {"state": "off", "last_changed": iso(20)}]]

    ha = HA()
    d = asyncio.run(sh.history(ha, ["sensor.temp", "sensor.zaehler", "sensor.roh", "binary_sensor.fenster"], "7d"))
    by = {s["id"]: s for s in d["series"]}
    assert by["sensor.temp"]["kind"] == "stat" and by["sensor.temp"]["points"] == [[t0, 21.0, 20.5, 21.5]]
    assert by["sensor.zaehler"]["kind"] == "bars" and by["sensor.zaehler"]["bars"][1] == [t0 + 3600_000, 2.25] and by["sensor.zaehler"]["period"] == "day"
    assert by["binary_sensor.fenster"]["kind"] == "state" and [x[1] for x in by["binary_sensor.fenster"]["segments"]] == ["on", "off"]
    roh = by["sensor.roh"]["points"]
    assert roh and min(p[2] for p in roh) == 5 and max(p[3] for p in roh) == 9   # Rohwerte verdichtet, "unavailable" ausgelassen
    assert [c["period"] for c in ha.cmds] == ["hour", "day"] and ha.rest == ["sensor.roh,binary_sensor.fenster"]
    try:
        asyncio.run(sh.history(ha, ["sensor.temp"], "5y"))
    except sh.SensorError as exc:
        assert exc.status == 422
    else:
        raise AssertionError("Zeitraum")



def test_automationen_im_raum_und_schalten():
    import asyncio
    from app import home

    reg = home.Registry()
    reg.areas = {"wz": {"area_id": "wz", "name": "Wohnzimmer"}}
    reg.entities = {"automation.a": {"area_id": "wz"}, "automation.b": {"area_id": "wz"}, "automation.versteckt": {"area_id": "wz", "labels": ["no_dboard"]},
                    "automation.ohne_raum": {}}
    reg.ready = True
    states = {
        "automation.a": {"entity_id": "automation.a", "state": "on", "attributes": {"friendly_name": "Wohnzimmer Abendlicht", "last_triggered": "2026-12-26T18:00:00+00:00", "current": 1}},
        "automation.b": {"entity_id": "automation.b", "state": "unavailable", "attributes": {"friendly_name": "Kaputt"}},
        "automation.versteckt": {"entity_id": "automation.versteckt", "state": "on", "attributes": {}},
        "automation.ohne_raum": {"entity_id": "automation.ohne_raum", "state": "on", "attributes": {}},
    }

    class HA:
        def __init__(self):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    ha, cfg = HA(), {"system": {}, "home": {}}
    autos = {a["id"]: a for a in home.build(states, reg, cfg)["automations"]}
    assert set(autos) == {"automation.a", "automation.b"}   # ohne Raum und ausgeschlossene fehlen
    assert autos["automation.a"] == {"id": "automation.a", "room": "wohnzimmer", "name": "Abendlicht", "on": True, "available": True,
                                     "last": "2026-12-26T18:00:00+00:00", "running": True}
    assert autos["automation.b"]["available"] is False
    asyncio.run(home.act(ha, reg, cfg, "toggle", ["automation.a"]))
    asyncio.run(home.act(ha, reg, cfg, "trigger", ["automation.a"]))
    assert ha.calls == [("automation", "turn_off", {"entity_id": ["automation.a"]}),
                        ("automation", "trigger", {"entity_id": ["automation.a"], "skip_condition": True})]
    for op, ids in (("trigger", ["automation.ohne_raum"]), ("trigger", ["automation.versteckt"]), ("toggle", ["automation.b"]), ("trigger", ["light.x"])):
        try:
            asyncio.run(home.act(ha, reg, cfg, op, ids))
        except home.HomeError as exc:
            assert exc.status in (403, 422)
        else:
            raise AssertionError((op, ids))
    assert len(ha.calls) == 2


def test_labels_einer_entitaet():
    import asyncio
    from app import home

    reg = home.Registry()
    reg.load([{"area_id": "wz", "name": "Wohnzimmer"}], [{"id": "d1", "labels": ["geraet"]}],
             [{"entity_id": "light.a", "device_id": "d1", "labels": ["fremd_alt"]}],
             [{"label_id": "licht", "name": "Licht", "color": "amber"}, {"label_id": "no_dboard", "name": "no-dboard"}, {"label_id": "geraet", "name": "Gerät"}])
    states = {"light.a": {"entity_id": "light.a", "state": "on", "attributes": {}}, "light.ohne_id": {"entity_id": "light.ohne_id", "state": "on", "attributes": {}}}

    class HA:
        def __init__(self):
            self.states, self.cmds = states, []

        async def command(self, payload):
            self.cmds.append(payload)
            return {"entity_entry": {"entity_id": payload["entity_id"], "device_id": "d1", "labels": payload["labels"]}}

    info = home.entity_labels(states, reg, "light.a")
    assert [x["name"] for x in info["labels"]] == ["Gerät", "Licht", "no-dboard"] and info["selected"] == [] and info["device"] == ["geraet"]
    ha = HA()
    out = asyncio.run(home.set_entity_labels(ha, reg, "light.a", ["licht", "no_dboard"]))
    # unbekannte, schon vorhandene Labels (z. B. gerade erst in HA angelegt) gehen nicht verloren
    assert ha.cmds == [{"type": "config/entity_registry/update", "entity_id": "light.a", "labels": ["fremd_alt", "licht", "no_dboard"]}]
    assert out["selected"] == ["licht", "no_dboard"] and reg.excluded("light.a")
    for eid, labels, status in (("light.ohne_id", ["licht"], 409), ("light.gibtsnicht", [], 404), ("light.a", ["erfunden"], 422), ("light.a", "licht", 422)):
        try:
            asyncio.run(home.set_entity_labels(ha, reg, eid, labels))
        except home.HomeError as exc:
            assert exc.status == status, (eid, exc.status)
        else:
            raise AssertionError(eid)
    assert len(ha.cmds) == 1


def test_entitaets_popup_freigabe_und_werte():
    import asyncio
    from app import entity, home

    reg = home.Registry()
    reg.load([{"area_id": "wz", "name": "Wohnzimmer"}], [], [
        {"entity_id": "climate.wz", "area_id": "wz"}, {"entity_id": "automation.a", "area_id": "wz"},
        {"entity_id": "switch.versteckt", "area_id": "wz", "labels": ["no_dboard"]}])
    states = {
        "climate.wz": {"entity_id": "climate.wz", "state": "heat", "attributes": {"temperature": 21, "min_temp": 7, "max_temp": 30, "hvac_modes": ["off", "heat"], "friendly_name": "Thermostat"}},
        "automation.a": {"entity_id": "automation.a", "state": "on", "attributes": {}},
        "switch.versteckt": {"entity_id": "switch.versteckt", "state": "on", "attributes": {}},
        "switch.fremd": {"entity_id": "switch.fremd", "state": "on", "attributes": {}},
        "number.min_soc": {"entity_id": "number.min_soc", "state": "15", "attributes": {"min": 10, "max": 100}},
    }
    cfg = {"system": {}, "home": {}, "entities": {"battery_min_soc": "number.min_soc"}}

    class HA:
        def __init__(self):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None):
            self.calls.append((domain, service, data))

    allowed = entity.allowed_ids(states, reg, cfg)
    assert {"climate.wz", "automation.a", "number.min_soc"} <= allowed and "switch.versteckt" not in allowed and "switch.fremd" not in allowed
    i = entity.info(states, reg, cfg, "climate.wz")
    assert i["area"] == "Wohnzimmer" and i["attributes"]["temperature"] == 21 and "friendly_name" not in i["attributes"] and "set_temperature" in i["services"]
    ha = HA()
    asyncio.run(entity.action(ha, reg, cfg, "climate.wz", "set_temperature", 22.5))
    asyncio.run(entity.action(ha, reg, cfg, "climate.wz", "set_hvac_mode", "off"))
    asyncio.run(entity.action(ha, reg, cfg, "automation.a", "trigger"))
    asyncio.run(entity.action(ha, reg, cfg, "number.min_soc", "set_value", 20))
    assert ha.calls == [("climate", "set_temperature", {"entity_id": "climate.wz", "temperature": 22.5}),
                        ("climate", "set_hvac_mode", {"entity_id": "climate.wz", "hvac_mode": "off"}),
                        ("automation", "trigger", {"entity_id": "automation.a", "skip_condition": True}),
                        ("number", "set_value", {"entity_id": "number.min_soc", "value": 20.0})]
    bad = [("climate.wz", "set_temperature", 45), ("climate.wz", "set_hvac_mode", "cool"), ("climate.wz", "turn_on_everything", None),
           ("switch.fremd", "turn_off", None), ("switch.versteckt", "turn_off", None), ("number.min_soc", "set_value", 5),
           ("number.min_soc", "set_value", True), ("automation.a", "set_value", 1)]
    for eid, svc, val in bad:
        try:
            asyncio.run(entity.action(ha, reg, cfg, eid, svc, val))
        except home.HomeError as exc:
            assert exc.status in (403, 404, 422), (eid, svc, exc.status)
        else:
            raise AssertionError((eid, svc, val))
    assert len(ha.calls) == 4
    try:
        asyncio.run(entity.action(ha, reg, {**cfg, "system": {"control_enabled": False}}, "climate.wz", "set_temperature", 20))
    except home.HomeError as exc:
        assert exc.status == 403


def test_kameras_je_geraet_mit_funktionen():
    from app import entity, home

    reg = home.Registry()
    reg.load([{"area_id": "hof", "name": "Hof"}],
             [{"id": "d1", "name": "Kamera Hof", "area_id": "hof"}],
             [{"entity_id": "camera.hof_sub", "device_id": "d1"}, {"entity_id": "camera.hof_main", "device_id": "d1"},
              {"entity_id": "camera.hof_snapshots_sub", "device_id": "d1"}, {"entity_id": "light.hof_flutlicht", "device_id": "d1"},
              {"entity_id": "button.hof_ptz_left", "device_id": "d1"}, {"entity_id": "switch.hof_versteckt", "device_id": "d1", "labels": ["no_dboard"]},
              {"entity_id": "binary_sensor.hof_bewegung", "device_id": "d1"}, {"entity_id": "update.hof_firmware", "device_id": "d1"}])
    st = lambda s, **a: {"state": s, "attributes": a}  # noqa: E731
    states = {"camera.hof_sub": st("idle", supported_features=2, friendly_name="Kamera Hof Sub"), "camera.hof_main": st("idle", supported_features=2),
              "camera.hof_snapshots_sub": st("idle", supported_features=0), "light.hof_flutlicht": st("off", friendly_name="Kamera Hof Flutlicht"),
              "button.hof_ptz_left": st("unknown"), "switch.hof_versteckt": st("on"), "binary_sensor.hof_bewegung": st("on", device_class="motion"),
              "update.hof_firmware": st("off"), "camera.einzeln": st("idle", supported_features=2, friendly_name="Einzelkamera")}
    for k, v in states.items():
        v["entity_id"] = k
    cfg = {"system": {}, "home": {}}
    cams = {c["id"]: c for c in home.build(states, reg, cfg)["cameras"]}
    hof = cams["d1"]
    assert hof["name"] == "Kamera Hof" and hof["room"] == "hof" and hof["stream"] == "camera.hof_sub" and hof["hd"] == "camera.hof_main"
    assert "camera.hof_snapshots_sub" not in hof["cams"] and hof["alarm"] == ["binary_sensor.hof_bewegung"]
    assert hof["entities"] == ["binary_sensor.hof_bewegung", "button.hof_ptz_left", "light.hof_flutlicht"]   # ohne versteckte und Updates
    assert cams["camera.einzeln"]["stream"] == "camera.einzeln" and cams["camera.einzeln"]["hd"] is None   # Kamera ohne Gerät
    info = home.camera_info(states, reg, cfg, "d1")
    assert {e["id"]: e["name"] for e in info["entities"]}["light.hof_flutlicht"] == "Flutlicht"   # Gerätename vorne abgeschnitten
    assert home.camera_entity_ok(states, reg, cfg, "camera.hof_main") and not home.camera_entity_ok(states, reg, cfg, "light.hof_flutlicht")
    # Funktionen der Kamera sind über das Entitäts-Popup bedienbar, versteckte nicht
    allowed = entity.allowed_ids(states, reg, cfg)
    assert {"light.hof_flutlicht", "button.hof_ptz_left"} <= allowed and "switch.hof_versteckt" not in allowed


def test_badge_kameras_speicherbar(tmp_path):
    from app.settings import Settings

    s = Settings(tmp_path)
    out = s.update({"display": {"inner": {"start.raeume": [{"id": "r-kueche", "x": 1, "y": 1, "w": 6, "h": 12}, {"id": "e-kameras", "x": 7, "y": 1, "w": 6, "h": 12}]}}})
    assert [c["id"] for c in out["display"]["inner"]["start.raeume"]] == ["r-kueche", "e-kameras"]


def test_ha_abo_ereignisse_landen_in_queue():
    import asyncio
    import json as _json
    import aiohttp
    from app.ha import HAClient

    class Msg:
        type = aiohttp.WSMsgType.TEXT
        def __init__(self, d): self.data = _json.dumps(d)
        def json(self): return _json.loads(self.data)

    class FakeWS:
        def __init__(self): self.sent = []
        async def send_json(self, d): self.sent.append(d)

    async def run():
        c = HAClient("ws://x", "http://x", "t")
        c._ws = FakeWS()
        sub = asyncio.create_task(c.subscribe({"type": "camera/webrtc/offer", "entity_id": "camera.a", "offer": "v=0"}))
        await asyncio.sleep(0)
        mid = c._ws.sent[0]["id"]
        msgs = [Msg({"id": mid, "type": "result", "success": True, "result": None}),
                Msg({"id": mid, "type": "event", "event": {"type": "session", "session_id": "s1"}}),
                Msg({"id": 999, "type": "event", "event": {"data": {"entity_id": "sensor.x", "new_state": {"state": "1"}}}})]

        class It:
            def __aiter__(self): return self
            async def __anext__(self):
                if not msgs: raise StopAsyncIteration
                await asyncio.sleep(0)
                return msgs.pop(0)
        try:
            await c._reader(It())
        except RuntimeError:
            pass
        got_mid, q = await sub
        assert got_mid == mid
        assert q.get_nowait() == {"type": "session", "session_id": "s1"}
        assert c.states["sensor.x"]["state"] == "1"   # normale Zustandsereignisse laufen weiter
        c._fail_pending()
        assert q.get_nowait() is None

    asyncio.run(run())


def test_klingel_sensor_erkannt():
    from app import home

    reg = home.Registry()
    reg.load([], [{"id": "d1", "name": "Klingel"}, {"id": "d2", "name": "Hof"}],
             [{"entity_id": "camera.klingel_sub", "device_id": "d1"},
              {"entity_id": "binary_sensor.klingel_bewegung", "device_id": "d1"},
              {"entity_id": "binary_sensor.klingel_besucher", "device_id": "d1"},
              {"entity_id": "camera.hof_sub", "device_id": "d2"},
              {"entity_id": "binary_sensor.hof_taste", "device_id": "d2", "translation_key": "visitor"}])
    st = lambda s, **a: {"state": s, "attributes": a}  # noqa: E731
    states = {"camera.klingel_sub": st("idle", supported_features=2), "binary_sensor.klingel_bewegung": st("on"),
              "binary_sensor.klingel_besucher": st("on"), "camera.hof_sub": st("idle", supported_features=2),
              "binary_sensor.hof_taste": st("off")}
    for k, v in states.items():
        v["entity_id"] = k
    cams = {c["id"]: c for c in home.build(states, reg, {"system": {}, "home": {}})["cameras"]}
    # Bewegung ist kein Klingeln, auch wenn "klingel" im Namen steht
    assert cams["d1"]["bell"] == "binary_sensor.klingel_besucher" and cams["d1"]["ringing"] is True
    assert cams["d2"]["bell"] == "binary_sensor.hof_taste" and cams["d2"]["ringing"] is False


def test_energie_statistik_monate():
    from datetime import datetime, timezone

    from app import energy_stats as es

    tz = timezone.utc
    ms = lambda y, m: int(datetime(y, m, 1, tzinfo=tz).timestamp() * 1000)  # noqa: E731
    raw = {
        "sensor.imp": [{"start": ms(2025, 6), "change": 100}, {"start": ms(2026, 6), "change": 80}],
        "sensor.exp": [{"start": ms(2025, 6), "change": 300}, {"start": ms(2026, 6), "change": 350}],
        "sensor.pv": [{"start": ms(2025, 6), "change": 800}, {"start": ms(2026, 6), "change": 900}],
        "sensor.cost": [{"start": ms(2026, 6), "change": 25.5}, {"start": ms(2026, 7), "change": None}],
    }
    ids = {"imp": ["sensor.imp"], "exp": ["sensor.exp"], "pv": ["sensor.pv"], "house": [], "cost": ["sensor.cost"]}
    months = es.months_from(raw, ids, tz)
    jun = next(m for m in months if m["month"] == "2026-06")
    # Verbrauch ohne eigenen Zähler: PV + Netz - Einspeisung = 630; Autarkie 1 - 80/630, Eigenverbrauch 1 - 350/900
    assert jun["house"] == 630 and jun["autarky"] == 87 and jun["self_use"] == 61 and jun["cost"] == 25.5
    assert es.year_sum(months, 2025)["autarky"] == 83
    assert es.year_sum(months, 2025, upto_month=5) == {}


def test_eigene_karten_und_ansichten(tmp_path):
    from app.settings import Settings, validate

    card = {"type": "liste", "title": "Garten", "entities": ["switch.pumpe", "sensor.boden", "switch.pumpe"], "opts": {"names": {"switch.pumpe": "Pumpe"}}}
    got = validate({"display": {"cards": {"c-abc123": card}}})["display"]["cards"]["c-abc123"]
    assert got["entities"] == ["switch.pumpe", "sensor.boden"]   # doppelte raus
    for wrong in ({"type": "unbekannt"}, {"type": "liste", "entities": ["kein id"]}, {"type": "liste", "opts": {"x": 1}}):
        with pytest.raises(ValueError):
            validate({"display": {"cards": {"c-abc123": wrong}}})
    with pytest.raises(ValueError):
        validate({"display": {"cards": {"karte1": card}}})
    # Eigene Karten auf bestehenden und eigenen Seiten, eigene Ansicht als Badge
    lay = {"tablet": {"start": [{"id": "uhr", "x": 1, "y": 1, "w": 8, "h": 4}, {"id": "c-abc123", "x": 9, "y": 1, "w": 8, "h": 4}],
                      "seite-garten": [{"id": "c-abc123", "x": 1, "y": 1, "w": 16, "h": 8}]}}
    assert validate({"display": {"layout": lay}})["display"]["layout"] == lay
    with pytest.raises(ValueError):
        validate({"display": {"layout": {"tablet": {"seite-garten": [{"id": "uhr", "x": 1, "y": 1, "w": 4, "h": 4}]}}}})
    assert validate({"display": {"pages": [{"slug": "garten", "name": " Garten ", "icon": "tree"}]}})["display"]["pages"][0]["name"] == "Garten"
    with pytest.raises(ValueError):
        validate({"display": {"pages": [{"slug": "Garten!", "name": "x"}]}})
    assert validate({"display": {"inner": {"start.raeume": [{"id": "p-garten", "x": 1, "y": 1, "w": 6, "h": 12}]}}})
    # Anlegen, dann löschen mit null; überlebt das Neuladen der Datei
    s = Settings(tmp_path)
    s.update({"display": {"cards": {"c-abc123": card, "c-def456": {"type": "text", "opts": {"text": "Hallo"}}}}})
    out = s.update({"display": {"cards": {"c-abc123": None}}})
    assert list(out["display"]["cards"]) == ["c-def456"]
    assert list(Settings(tmp_path).get()["display"]["cards"]) == ["c-def456"]


def test_eigene_karten_bedingungen_und_typen():
    from app import entity
    from app.settings import validate

    ok = {"type": "wetter", "entities": ["weather.zuhause"], "opts": {"fc": "hourly", "cond": [{"e": "switch.waschmaschine", "op": "is", "v": "on"}, {"e": "sensor.leistung", "op": "above", "v": "100,5"}]}}
    got = validate({"display": {"cards": {"c-abc123": ok}}})["display"]["cards"]["c-abc123"]
    assert got["opts"]["cond"][1] == {"e": "sensor.leistung", "op": "above", "v": "100,5"}
    for bad in ({"cond": [{"e": "switch.x", "op": "gleich", "v": "on"}]}, {"cond": [{"e": "switch.x", "op": "above", "v": "viel"}]}, {"fc": "monthly"}):
        with pytest.raises(ValueError):
            validate({"display": {"cards": {"c-abc123": {"type": "liste", "opts": bad}}}})
    # Entitäten aus Bedingungen werden mitgeschickt und sind freigegeben
    cfg = {"display": {"cards": {"c-abc123": got}}}
    assert entity.custom_ids(cfg) == {"weather.zuhause", "switch.waschmaschine", "sensor.leistung"}


def test_reminders_validation():
    from app.settings import validate, DEFAULTS
    assert any(r["word"] == "müll" for r in DEFAULTS["home"]["reminders"])
    out = validate({"home": {"reminders": [{"word": " Arzt ", "lead": 24, "say": ""}]}})
    assert out["home"]["reminders"] == [{"word": "arzt", "lead": 24, "say": ""}]
    for bad in ([{"word": "x"}], [{"word": "müll", "lead": 0}], [{"word": "müll", "foo": 1}], "müll"):
        try:
            validate({"home": {"reminders": bad}})
        except ValueError:
            continue
        raise AssertionError(bad)


def test_price_opts_validation(tmp_path):
    from app.settings import validate, Settings
    out = validate({"display": {"price": {"colors": "schwellen", "thr_lo": 15, "thr_hi": 30, "c_lo": "#00FF00", "labels": "auto", "ruhe_hours": 8}}})
    assert out["display"]["price"]["ruhe_hours"] == 8 and out["display"]["price"]["c_lo"] == "#00FF00"
    for bad in ({"colors": "bunt"}, {"c_lo": "grün"}, {"best_h": 0}, {"now_label": "ja"}, {"foo": 1}, {"thr_lo": 40, "thr_hi": 30}):
        try:
            validate({"display": {"price": bad}})
        except ValueError:
            continue
        raise AssertionError(bad)
    # nachsichtig laden: ein kaputtes Feld verwirft nur sich selbst
    (tmp_path / "settings.yaml").write_text("display:\n  price:\n    colors: bunt\n    labels: auto\n", encoding="utf-8")
    s = Settings(tmp_path)
    assert s.get()["display"]["price"] == {"labels": "auto"}


def test_wallbox_offline_since():
    from app.compute import offline_since
    st = {"sensor.wb": {"state": "unavailable", "last_changed": "2026-01-01T06:50:00+00:00"}}
    assert offline_since(st, "sensor.wb") == "2026-01-01T06:50:00+00:00"
    assert offline_since({"sensor.wb": {"state": "0.0", "last_changed": "x"}}, "sensor.wb") is None
    assert offline_since({}, "sensor.wb") == ""          # Entität gibt es gar nicht
    assert offline_since({}, "") is None                  # nicht konfiguriert


def test_delta_message_only_changed_parts():
    import json
    from app.main import split_parts, delta_message
    a = split_parts({"ts": 1, "power": {"pv": 1}, "home": {"rooms": [1], "lights": []}})
    b = split_parts({"ts": 2, "power": {"pv": 2}, "home": {"rooms": [1]}})
    m = json.loads(delta_message(a, b, 2))
    assert m["delta"] == {"power": {"pv": 2}} and m["removed"] == ["home.lights"] and m["ts"] == 2
    assert delta_message(b, b, 3) is None
    # Startseite wird leer (None): ganzer Teil "home", die Unterschlüssel fallen weg
    c = split_parts({"ts": 3, "power": {"pv": 2}, "home": None})
    m = json.loads(delta_message(b, c, 3))
    assert m["delta"] == {"home": None} and m["removed"] == ["home.rooms"]


def test_lademodus_automatik_plan():
    """web/auto.js: die Automatik nimmt die günstigsten Felder bis zur Abfahrt, wartet auf fehlende Preise und lädt bei Zeitnot durch."""
    import json, os, shutil, subprocess
    from pathlib import Path
    node = shutil.which("node")
    if not node:
        pytest.skip("node fehlt")
    js = """
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
globalThis.document = { addEventListener() {}, documentElement: {} };
import('./web/auto.js').then((m) => {
  const h = (x) => new Date(2026, 0, 10, x).getTime();
  const today = Array(96).fill(30), tomorrow = Array(96).fill(25);
  for (let i = 8; i < 20; i++) tomorrow[i] = 10 + i / 100;            // 02:00 bis 05:00 billig
  const S = (soc, auto, price = { today, tomorrow }) => ({ price, car: { soc, target_soc: 80, battery_kwh: 77, ready_by: '08:00' },
    wallbox: { session_kwh: 0, ctl: { automatik: { state: auto ? 'on' : 'off' }, max_preis: { state: 26 }, sofort: { state: 'off' }, max_strom: { state: 16 } } } });
  const slots = (P) => P.rows.filter((r) => r.cheap).map((r) => new Date(r.t).getHours() + new Date(r.t).getMinutes() / 60);
  const a = m.plan(S(60, true), h(22)), wait = m.plan(S(60, true, { today, tomorrow: [] }), h(12)), rush = m.plan(S(20, true, { today, tomorrow: [] }), h(6));
  console.log(JSON.stringify({
    a: slots(a), left: a.left, reached: a.reached, need: a.need, wait: slots(wait).length, waitComplete: wait.complete,
    rush: slots(rush).length, rows: rush.rows.length, done: slots(m.plan(S(80, true), h(22))).length, man: slots(m.plan(S(60, false), h(22))).length,
  }));
  process.exit(0);   // Kamera-Modul hält sonst per setInterval den Prozess offen
});"""
    r = json.loads(subprocess.run([node, "-e", js], cwd=Path(__file__).resolve().parent.parent, capture_output=True, text=True, check=True, env={**os.environ, "TZ": "Europe/Berlin"}).stdout)
    assert r["a"] == [2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75]           # 17,1 kWh = 7 Felder plus eins als Reserve
    assert r["left"] < 0.05 and round(r["reached"]) == 80 and round(r["need"], 1) == 17.1
    assert r["wait"] == 0 and r["waitComplete"] is False                 # Nachtpreise fehlen noch, Zeit reicht: warten
    assert r["rush"] == r["rows"] == 8                                   # zwei Stunden bis zur Abfahrt: alles nehmen
    assert r["done"] == 0
    assert r["man"] == 32                                                # Manuell: alles bis zur Preisgrenze


def test_lademodus_werte_und_schalten(tmp_path):
    import asyncio
    from app import control
    states = {
        "input_number.lastmanagement_auto_ladeziel": _st(90, "%", min=20, max=100, step=5),
        "input_datetime.lastmanagement_auto_abfahrt": _st("08:30:00"),
        "input_number.lastmanagement_auto_akkustand_eingabe": _st(0, "%", min=0, max=100, step=1),
        "input_boolean.lastmanagement_wallbox_automatik": _st("off"),
        "sensor.lastmanagement_auto_akkustand": _st("unknown", "%"),
    }
    cfg = copy.deepcopy(DEFAULTS)
    d = compute.build(states, cfg, True)
    assert (d["car"]["target_soc"], d["car"]["ready_by"], d["car"]["battery_kwh"], d["car"]["soc"]) == (90, "08:30", 77.0, None)
    assert set(d["car"]["ctl"]) == {"target_soc", "ready_by", "soc"}     # ohne Helfer bleibt die Akkugröße in den Einstellungen
    assert compute.build({}, cfg, True)["car"]["ready_by"] == "08:00"
    ha = _FakeHA(states)
    asyncio.run(control.apply(ha, cfg, "input_datetime.lastmanagement_auto_abfahrt", "07:15"))
    asyncio.run(control.apply(ha, cfg, "input_boolean.lastmanagement_wallbox_automatik", True))
    assert ha.calls == [
        ("input_datetime", "set_datetime", {"entity_id": "input_datetime.lastmanagement_auto_abfahrt", "time": "07:15:00"}),
        ("input_boolean", "turn_on", {"entity_id": "input_boolean.lastmanagement_wallbox_automatik"}),
    ]
    for bad in ("25:00", "7:15", 7, "07:15:00; x"):
        with pytest.raises(control.ControlError) as e:
            asyncio.run(control.apply(ha, cfg, "input_datetime.lastmanagement_auto_abfahrt", bad))
        assert e.value.status == 422
    # Der alte Platzhalter für den Akkustand wird durch den neuen Sensor ersetzt
    (tmp_path / "settings.yaml").write_text("entities:\n  car_soc: input_number.tavascan_akkustand\n", encoding="utf-8")
    assert Settings(tmp_path).get()["entities"]["car_soc"] == "sensor.lastmanagement_auto_akkustand"


def test_werte_einfaerben():
    """web/ziel.js: true = erreicht (grün), false = nicht erreicht (rötlich), null = neutral."""
    import json, shutil, subprocess
    from pathlib import Path
    import pytest
    node = shutil.which("node")
    if not node:
        pytest.skip("node fehlt")
    js = """
import('./web/ziel.js').then((z) => {
  const v = { max_preis: 20, min_pv: 4000, max_strom: 16, target_soc: 90 };
  const S = { price: { now: 25 }, power: { pv: 9000, house: 5000, wallbox: 4000, battery_charge: 1000 }, car: { soc: 60 },
    wallbox: { plugged: true, enabled: false, charging: false } };
  const P = { known: true, left: 3, complete: true };
  const wb = (s, p = P, w = v) => z.wbState({ ...S, ...s }, (k) => w[k], p);
  const H = { ww_temp: 50, flow_temp: 30, heating_active: false };
  console.log(JSON.stringify({
    sur: z.pvSurplus(S.power), a: wb({}), b: wb({ price: { now: 20 }, car: { soc: 90 } }, { ...P, left: 0 }),
    none: wb({ price: {}, power: {}, car: {}, wallbox: {} }, { known: false }),
    aus: wb({ power: { pv: 0, house: 500 }, wallbox: { plugged: true, enabled: true } }).aus,
    cap: wb({ wallbox: { limit_a: 10 } }).max_strom, later: wb({}, { ...P, complete: false }).ready_by,
    pvOff: wb({}, P, { ...v, min_pv: 0 }).min_pv,
    hp: ['wwseltemp', 'wwcomfoff', 'wwmaxtemp', 'selflowtemp', 'wwhyston'].map((k) => z.hpState(H, 'number.boiler_' + k, k === 'wwcomfoff' ? 55 : 50)),
    single: [false, true].map((o) => z.hpState(H, 'number.boiler_wwseltempsingle', 60, o)),
    flow: z.hpState({ ...H, heating_active: true }, 'number.boiler_selflowtemp', 35),
    cl: [z.climateState('heat', 20, 21), z.climateState('cool', 20, 21), z.climateState('off', 20, 21), z.climateState('heat', null, 21)],
    ww: z.wwState({ hp: H, price: { now: 10 }, power: { grid_export: 0 }, ww_auto: { mode: 'normal', hold_left: 5 } },
      (k) => ({ plan_hours: 3, limit_ct: 12, pv_surplus_w: 1000, base_temp: 48, boost_temp: 55 })[k], 2),
  }));
});"""
    r = json.loads(subprocess.run([node, "-e", js], cwd=Path(__file__).resolve().parent.parent, capture_output=True, text=True, check=True).stdout)
    assert r["sur"] == 7000   # der eigene Ladestrom zählt nicht als Verbrauch
    assert r["a"] == {"max_preis": False, "min_pv": True, "max_strom": None, "ein": False, "aus": None, "target_soc": False, "ready_by": False, "battery_kwh": None}
    assert (r["b"]["max_preis"], r["b"]["target_soc"], r["b"]["ready_by"], r["b"]["ein"]) == (True, True, True, None)
    assert set(r["none"].values()) == {None}
    assert (r["aus"], r["cap"], r["later"], r["pvOff"]) == (False, False, None, None)
    assert r["hp"] == [True, False, True, None, None]
    assert r["single"] == [None, False] and r["flow"] is False
    assert r["cl"] == [False, True, None, None]
    assert r["ww"] == {"plan_hours": True, "limit_ct": True, "pv_surplus_w": False, "base_temp": True, "boost_temp": False, "hold_min": False}


# --- Batterie-Fahrplan, Ersparnis, Ladeprotokoll -------------------------------------------------

def _slot(t, h=1.0, **kw):
    s = {"t": t, "h": h, "pv": 0.0, "imp": 0.0, "exp": 0.0, "chg": 0.0, "dis": 0.0, "wb": 0.0, **kw}
    s.setdefault("house", max(0.0, s["pv"] + s["imp"] + s["dis"] - s["exp"] - s["chg"]))
    return s


_BP = {"active": True, "cap": 8.0, "charge_kw": 4.0, "target": 90, "min": 15, "max": 100, "spread": 15, "kw": 1.0, "hold": True, "loss": 5}


def test_fahrplan_regeln_der_automation():
    from app.battery_plan import decide

    hor = [16.0] * 8 + [25.0] * 24 + [35.0] * 12 + [25.0] * 20
    assert decide(hor, 20, _BP, 1.0) == "laden"
    assert decide(hor, 90, _BP, 1.0) == "halten"                        # voll: für die Spitze aufheben
    assert decide(hor[32:], 90, _BP, 1.0) == "frei"                     # Spitze: entladen
    assert decide(hor, 20, {**_BP, "spread": 30}, 1.0) == "halten"      # Spread zu klein zum Laden
    assert decide(hor, 90, {**_BP, "hold": False}, 1.0) == "frei"
    assert decide([], 50, _BP, 1.0) == "frei"


def test_fahrplan_vorschau_laedt_haelt_entlaedt():
    from app.battery_plan import blocks, simulate

    hor = [16.0] * 8 + [25.0] * 24 + [35.0] * 12 + [25.0] * 20
    prices = [(1000 * 900 + i * 900, 0.25, c) for i, c in enumerate(hor)]
    rows = simulate(prices, 20, _BP, lambda t: 1.5, lambda t: 0.0, True, prices[0][0])
    seq = [b["m"] for b in blocks(rows, 0.25)]
    assert seq[:3] == ["laden", "halten", "entladen"]
    assert max(r["soc"] for r in rows) == 90 and min(r["soc"] for r in rows) >= 15
    peak = [r for r in rows if r["ct"] == 35.0]
    assert all(r["m"] == "entladen" for r in peak)                      # die ganze Spitze ist gedeckt
    # ausgeschaltete Automation: keine Netzladung, kein Halten
    off = simulate(prices, 60, {**_BP, "active": False}, lambda t: 1.0, lambda t: 0.0, False, prices[0][0])
    assert off[0]["m"] == "entladen" and "laden" not in {r["m"] for r in off}


def test_gelernter_wert_passt_zu_den_teuren_stunden():
    from app.battery_plan import decide, needed_kw

    # Vorrat 6 kWh, teuer sind 12 Abschnitte (3 h). Dort braucht das Haus 2 kW, sonst 0,5 kW
    hor = [25.0] * 16 + [35.0] * 12 + [26.0] * 8
    net = [0.5] * 16 + [2.0] * 12 + [0.5] * 8
    kw = needed_kw(hor, net, 90, _BP)
    assert round(kw, 2) == 2.0 and decide(hor, 90, _BP, kw) == "halten"
    assert 0.2 <= needed_kw(hor, [0.0] * 36, 90, _BP) <= 5


def test_verbrauchsprofil_nach_wochentag():
    from datetime import datetime, timezone

    from app.energy_log import load_at, profile

    t0 = int(datetime(2026, 11, 2, tzinfo=timezone.utc).timestamp())     # Montag
    slots = []
    for i in range(28 * 24):
        t = t0 + i * 3600
        d = datetime.fromtimestamp(t, timezone.utc)
        house = 3.0 if d.weekday() == 5 and d.hour == 12 else 1.0
        slots.append(_slot(t, imp=house + (11 if d.hour == 2 else 0), wb=11.0 if d.hour == 2 else 0.0))
    now = t0 + 28 * 86400
    p = profile(slots, timezone.utc, now)
    assert p["days"] == 28
    assert p["kw"][5][12] > 2 and p["kw"][1][12] < 1.3                  # Samstagmittag anders als Dienstag
    assert abs(p["kw"][0][2] - 1.0) < 0.01                              # Laden des Autos zählt nicht mit
    assert load_at(p, t0 + 5 * 86400 + 12 * 3600, timezone.utc, 9) == p["kw"][5][12]
    assert profile(slots[:24], timezone.utc, t0 + 86400) is None and load_at(None, now, timezone.utc, 0.7) == 0.7


def test_ersparnis_netz_und_sonne():
    from datetime import timezone

    from app.energy_log import by_month, savings

    t0 = 1_798_000_000 // 86400 * 86400
    # 4 kWh nachts für 16 ct aus dem Netz, abends 3 kWh bei 36 ct genutzt. Wechselrichter 5 %, Batterie 92 % (wenig Daten)
    slots = [_slot(t0, imp=5.2, chg=4.0, price=16.0, soc=30), _slot(t0 + 3600, imp=1.0, price=20.0, soc=60), _slot(t0 + 18 * 3600, dis=3.0, price=36.0, soc=30)]
    d = savings(slots, timezone.utc, 8.0, 5.0, 8.25)[0]
    cost = 4 / 0.95 * 16 * 3 / (4 * 0.92)
    assert abs(d["grid"] - (3 * 0.95 * 36 - cost) / 100) < 0.002 and d["pv"] == 0
    assert d["chg_ct"] == 16.0 and d["dis_ct"] == 36.0
    # Sonnenstrom kostet nur die entgangene Einspeisung
    sun = savings([_slot(t0, pv=4.0, chg=3.0, price=30.0, soc=50), _slot(t0 + 7200, dis=2.0, price=30.0, soc=30)], timezone.utc, 8.0, 5.0, 8.25)[0]
    assert sun["pv"] > 0.35 and sun["grid"] == 0
    # Entladen ohne bekannten Einkauf zählt nicht, ohne Preise gibt es keine Werte
    assert savings([_slot(t0, dis=2.0, price=30.0)], timezone.utc, 8, 5, 8.25)[0]["grid"] == 0
    assert savings([_slot(t0, dis=2.0)], timezone.utc, 8, 5, 8.25) == []
    assert by_month([d])[0]["grid"] == round(d["grid"], 2)


def test_zeitreihe_feine_werte_vor_stundenwerten():
    from app.energy_log import timeline

    hourly = {"imp": {0: 1.0, 3600: 2.0}, "pv": {0: 0.0, 3600: 0.0}, "price": {0: 20.0}}
    fine = {"imp": {3600 + i * 300: 3.0 for i in range(12)}, "price": {7200: 25.0}}
    out = timeline(hourly, fine)
    assert out[0]["h"] == 1.0 and out[0]["imp"] == 1.0 and len(out) == 13   # Stunde 1 nur fein, Preis allein zählt nicht
    assert abs(sum(s["imp"] * s["h"] for s in out) - 4.0) < 1e-6


def test_ladeprotokoll_sitzungen():
    from datetime import timezone

    from app.energy_log import charge_months, per_100km, sessions

    t0 = 1_798_000_000 // 3600 * 3600
    rows = [_slot(t0, imp=11, wb=11, price=20.0, session=11.0), _slot(t0 + 3600, imp=0.5, price=40.0, session=11.0),
            _slot(t0 + 6 * 3600, imp=11, wb=11, price=30.0, session=22.0),                      # Pause wegen Preis: gleiche Ladung
            _slot(t0 + 8 * 3600, imp=0.5, price=30.0, session=0.0),                             # abgesteckt
            _slot(t0 + 9 * 3600, pv=8, imp=3, house=11, wb=10, price=30.0, session=10.0)]
    s = sessions(rows, 8.0)
    assert [x["kwh"] for x in s] == [22.0, 10.0]
    assert s[0]["cost"] == 5.5 and s[0]["ct"] == 25.0 and s[0]["pv_pct"] == 0
    assert s[1]["pv_pct"] == 70 and s[1]["cost"] == round((7 * 8 + 3 * 30) / 100, 2)
    # ohne Sitzungszähler trennt eine lange Pause
    for r in rows:
        r.pop("session")
    assert len(sessions(rows, 8.0)) == 2
    m = charge_months(s, timezone.utc)[0]
    assert m["n"] == 2 and m["kwh"] == 32.0 and m["cost"] == 6.96
    day = 86400
    assert per_100km(s, [(t0 - day, 100), (t0 + 2 * day, 180)])["state"] == "wait"               # zu wenig Strecke
    k = per_100km(s, [(t0 - day, 100), (t0 + 20 * day, 300), (t0 + 30 * day, 300)])
    assert k["state"] == "ok" and k["km"] == 200 and k["until"] == t0 + 20 * day and k["kwh"] == 16.0


def test_verbrauch_lernen_setzt_helfer_und_stellt_zurueck(tmp_path, monkeypatch):
    import asyncio

    from app import battery_plan as bp
    from app.settings import DEFAULTS, Settings, validate

    assert DEFAULTS["battery_plan"]["learn_load"] is False
    with pytest.raises(ValueError):
        validate({"battery_plan": {"learn_load": 1}})
    eid = "input_number.lastmanagement_hausverbrauch_kw"

    class FakeHA:
        connected = True

        def __init__(self):
            self.states = {eid: {"entity_id": eid, "state": "1.0", "attributes": {"min": 0.2, "max": 5, "step": 0.1}}}
            self.calls = []

        async def call_service(self, domain, service, data=None, **_):
            self.calls.append(data["value"])
            self.states[eid]["state"] = str(data["value"])

    ha, st = FakeHA(), Settings(tmp_path)
    eng = bp.BatteryPlan(ha, st, tmp_path)

    async def fake_forecast(cfg, now=None):
        return {"want": 1.8, "prof": {}, "missing": ""}

    monkeypatch.setattr(eng, "forecast", fake_forecast)
    asyncio.run(eng.tick())
    assert ha.calls == []                                   # aus: nichts anfassen
    st.update({"battery_plan": {"learn_load": True}})
    asyncio.run(eng.tick())
    asyncio.run(eng.tick())
    assert ha.calls == [1.8] and eng.status()["value"] == 1.8
    # Neustart merkt sich den Wert von Hand; Ausschalten stellt ihn wieder her
    eng = bp.BatteryPlan(ha, st, tmp_path)
    assert eng.manual == 1.0
    st.update({"battery_plan": {"learn_load": False}})
    asyncio.run(eng.tick())
    asyncio.run(eng.tick())
    assert ha.calls == [1.8, 1.0] and eng.manual is None


def test_ladeprotokoll_trennt_bei_zu_kleinem_zaehler():
    from app.energy_log import sessions

    t0, h = 1_798_000_000 // 3600 * 3600, 3600
    # Zähler um den Faktor 1000 zu klein, wie bei falsch skaliertem Modbus-Register
    rows = [_slot(t0, imp=10, wb=10, price=20.0, session=0.010), _slot(t0 + h, imp=10, wb=10, price=20.0, session=0.020),
            _slot(t0 + 3 * h, imp=1, price=20.0, session=0.0), _slot(t0 + 6 * h, imp=10, wb=10, price=20.0, session=0.010)]
    assert [x["kwh"] for x in sessions(rows, 8.0)] == [20.0, 10.0]
    # in der letzten Ladestunde abgesteckt: Zähler steht am Ende der Stunde schon auf null
    rows = [_slot(t0, imp=10, wb=10, price=20.0, session=10.0), _slot(t0 + h, imp=5, wb=5, price=20.0, session=0.0), _slot(t0 + 6 * h, imp=10, wb=10, price=20.0, session=10.0)]
    assert [x["kwh"] for x in sessions(rows, 8.0)] == [15.0, 10.0]


# --- Alarmanlage ----------------------------------------------------------------------------------

def _alarm_setup():
    from app.home import Registry

    st = lambda e, s, **a: {"entity_id": e, "state": s, "attributes": a, "last_changed": "2026-12-30T06:00:00+00:00"}  # noqa: E731
    states = {x["entity_id"]: x for x in (
        st("input_select.alarmanlage_zustand", "Anwesend", options=["Anwesend", "Wird scharf", "Nacht", "Abwesend", "Alarm"]),
        st("input_text.alarmanlage_ausloser", "unknown"), st("input_boolean.alarmanlage_sirenen", "off"), st("script.alarmanlage_testnachricht", "off"),
        st("binary_sensor.tuer", "on", friendly_name="Flur Haustür Window", device_class="window"),
        st("binary_sensor.dach", "off", device_class="opening"), st("binary_sensor.ohne", "on", device_class="door"),
        st("binary_sensor.hof", "off", device_class="motion"), st("lock.tuer", "unlocked"), st("siren.hof", "unknown"), st("cover.tor", "unavailable", device_class="garage"),
        st("person.anna", "home", friendly_name="Anna"), st("person.gast", "home", friendly_name="Gast"))}
    reg = Registry()
    lab = lambda e, *x, **k: {"entity_id": e, "labels": ["alarmanlage", *x], **k}  # noqa: E731
    reg.load([{"area_id": "flur", "name": "Flur"}], [{"id": "d1", "labels": ["alarmanlage"]}],
             [lab("binary_sensor.tuer", "no_dboard", area_id="flur"), lab("binary_sensor.dach"), {"entity_id": "binary_sensor.ohne", "labels": []},
              lab("binary_sensor.hof", "alarmanlage_aussen"), {"entity_id": "lock.tuer", "device_id": "d1", "labels": []}, lab("siren.hof"), lab("cover.tor"), lab("person.anna")])
    return states, reg


def test_alarm_entitaeten_kommen_ueber_das_label():
    from app import home
    from app.settings import DEFAULTS

    states, reg = _alarm_setup()
    a = home.build(states, reg, DEFAULTS)["alarm"]
    by = {x["id"]: x for x in a["items"]}
    assert "binary_sensor.ohne" not in by and a["persons"] == ["person.anna"] and a["trigger"] == ""
    t = by["binary_sensor.tuer"]     # auch mit no-dboard, Raum und technischer Zusatz fallen aus dem Namen
    assert t["name"] == "Haustür" and t["room"] == "Flur" and t["on"] and t["watched"]
    assert by["binary_sensor.dach"]["watched"] is False
    assert by["binary_sensor.hof"]["outside"] and by["lock.tuer"]["on"]          # Label am Gerät zählt mit
    assert by["siren.hof"]["ok"] and not by["cover.tor"]["ok"] and not by["cover.tor"]["on"]
    del states["input_select.alarmanlage_zustand"]
    assert home.build(states, reg, DEFAULTS)["alarm"] is None


def test_alarm_schalten_nur_erlaubte_zustaende():
    import asyncio

    from app import control
    from app.settings import DEFAULTS

    states, _ = _alarm_setup()

    class FakeHA:
        def __init__(self):
            self.states, self.calls = states, []

        async def call_service(self, domain, service, data=None, **_):
            self.calls.append((domain, service, data))

    ha, z = FakeHA(), "input_select.alarmanlage_zustand"
    asyncio.run(control.apply(ha, DEFAULTS, z, "Wird scharf"))
    asyncio.run(control.apply(ha, DEFAULTS, "input_boolean.alarmanlage_sirenen", True))
    asyncio.run(control.apply(ha, DEFAULTS, "script.alarmanlage_testnachricht", True))
    assert [c[:2] for c in ha.calls] == [("input_select", "select_option"), ("input_boolean", "turn_on"), ("script", "turn_on")]
    for eid, value in ((z, "Alarm"), (z, "Abwesend"), (z, True), ("script.alarmanlage_testnachricht", False), ("script.anderes", True)):
        with pytest.raises(control.ControlError):
            asyncio.run(control.apply(ha, DEFAULTS, eid, value))
    assert len(ha.calls) == 3


def test_alarm_pin(tmp_path):
    from app.alarm_pin import AlarmPin
    from app.control import ControlError
    from app.settings import DEFAULTS

    now = [0.0]
    p, cfg = AlarmPin(tmp_path, clock=lambda: now[0]), DEFAULTS
    z, sir, test = "input_select.alarmanlage_zustand", "input_boolean.alarmanlage_sirenen", "script.alarmanlage_testnachricht"
    st = lambda s: {z: {"state": s}}  # noqa: E731

    def refused(fn, *a, status=423):
        with pytest.raises(ControlError) as e:
            fn(*a)
        assert e.value.status == status
        return e.value.message

    p.check_control(cfg, st("Alarm"), z, "Anwesend", None)       # ohne PIN-Steuerung bleibt alles frei
    refused(p.change, "enable", "1234", status=409)
    for bad in ("123", "12345", "12a4", 1234, None, "１２３４"):
        refused(p.change, "set", None, bad, status=422)
    assert p.change("set", None, "0042") == {"ok": True, "on": True, "set": True}
    assert "0042" not in p.path.read_text() and p.path.stat().st_mode & 0o077 == 0

    p.check_control(cfg, st("Anwesend"), z, "Wird scharf", None)      # scharf schalten ist frei
    p.check_control(cfg, st("Alarm"), test, True, None)
    p.check_control(cfg, st("Alarm"), "switch.anderes", False, None)
    for s, v in (("Abwesend", "Anwesend"), ("Alarm", "Wird scharf"), ("Nacht", "Anwesend"), ("Wird scharf", "Anwesend")):
        refused(p.check_control, cfg, st(s), z, v, None)
        p.check_control(cfg, st(s), z, v, "0042")
    refused(p.check_control, cfg, st("Anwesend"), sir, False, None)

    # andere Wege in der App
    refused(p.guard, cfg, ["automation.alarmanlage_melder"])
    refused(p.guard, cfg, [sir])
    p.guard(cfg, ["light.flur"])
    refused(p.guard_labels, ["alarmanlage"], [], ("alarmanlage",))
    p.guard_labels(["alarmanlage"], ["alarmanlage", "neu"], ("alarmanlage",))
    refused(p.guard_settings, cfg, {"entities": {"alarm_zustand": "input_select.x"}})
    p.guard_settings(cfg, {"entities": {"alarm_zustand": z}, "car": {}})

    # ändern nur mit der alten PIN, übersteht einen Neustart
    refused(p.change, "set", "1111", "9999")
    p.change("set", "0042", "9999")
    p = AlarmPin(tmp_path, clock=lambda: now[0])
    assert p.status() == {"on": True, "set": True}

    # Sperre nach fünf Fehlversuchen, danach gilt auch die richtige PIN erst nach der Pause
    msgs = [refused(p.change, "disable", "0000") for _ in range(5)]
    assert "60" in msgs[-1] and "warten" not in msgs[0]
    refused(p.change, "disable", "9999")
    now[0] = 61
    assert "120" in refused(p.change, "disable", "0000")
    now[0] = 200
    assert p.change("disable", "9999")["on"] is False
    p.check_control(cfg, st("Alarm"), z, "Anwesend", None)
    p.change("set", None, "5555")       # Schutz aus: neue PIN ohne die alte
    p.path.unlink()                      # vergessen
    assert p.status() == {"on": False, "set": False}


def test_alte_alarm_anordnung_stoert_nicht():
    from app.settings import _layout

    card = [{"id": "personen", "x": 1, "y": 1, "w": 4, "h": 4}]
    keep = [{"id": "melder", "x": 1, "y": 1, "w": 4, "h": 4}]
    assert _layout({"tablet": {"alarm-an": card, "alarm": keep}}) == {"tablet": {"alarm": keep}}


# --- Solarprognose mit Wetter und Schnee ----------------------------------------------------------

def _pv_wetter(days, frost=(), melt=None, dark=()):
    """Stundenreihen ab dem 1. Januar: 1000 Wh/m² und 3 kWh je Tag; frost = Tage mit Schnee auf den Modulen."""
    from datetime import datetime, timedelta
    from zoneinfo import ZoneInfo

    tz = ZoneInfo("Europe/Berlin")
    pv, irr, temp, rain = {}, {}, {}, {}
    for n in range(days):
        for h in range(24):
            t = int((datetime(2026, 1, 1, tzinfo=tz) + timedelta(days=n, hours=h)).timestamp())
            sun = 1 / 8 if 8 <= h < 16 else 0.0
            irr[t] = 1000 * sun
            pv[t] = 0.0 if n in frost or n in dark else 3 * sun
            temp[t] = -3.0 if n in frost else 4.0
            rain[t] = 0.5 if frost and n == min(frost) and h < 6 else 0.0
    return tz, pv, irr, temp, rain


def test_pv_prognose_lernt_und_erkennt_schnee():
    from datetime import datetime

    from app import pv_forecast as P

    tz, pv, irr, temp, rain = _pv_wetter(24, frost=(18, 19, 20, 21, 22))
    now = datetime(2026, 1, 21, 12, tzinfo=tz).timestamp()          # mitten in den Schneetagen, Tauwetter erst am Tag 23
    past = {t: v for t, v in pv.items() if t < now}
    a = P.analyse(past, irr, temp, rain, tz, now)
    assert abs(a["k"]["k"] * 1000 - 3) < 0.05                       # Schneetage verfälschen das Lernen nicht
    r = P.build(past, a, tz, now, 10)
    assert r["snow"] and r["tomorrow"] < 0.3 and r["plain_tomorrow"] == 3.0 and r["today"] < 0.2
    assert datetime.fromtimestamp(r["snow_until"] / 1000, tz).day == 24
    # zwei Tage vorher: noch frei, der Schnee ist angekündigt
    now = datetime(2026, 1, 18, 12, tzinfo=tz).timestamp()
    past = {t: v for t, v in pv.items() if t < now}
    r = P.build(past, P.analyse(past, irr, temp, rain, tz, now), tz, now, 10)
    assert not r["snow"] and r["snow_from"] and r["today"] == 3.0 and r["tomorrow"] < 0.3


def test_pv_prognose_ertrag_schlaegt_schaetzung():
    from datetime import datetime

    from app import pv_forecast as P

    # Schnee laut Wetter, aber die Module liefern: sie sind frei
    tz, pv, irr, temp, rain = _pv_wetter(20, frost=(17, 18, 19))
    for t in pv:
        pv[t] = irr[t] * 0.003
    now = datetime(2026, 1, 19, 18, tzinfo=tz).timestamp()
    a = P.analyse({t: v for t, v in pv.items() if t < now}, irr, temp, rain, tz, now)
    assert not a["snow"][int(now // 3600 * 3600)]
    # kein Ertrag bei Wärme ist kein Schnee, sondern ein Ausfall
    tz, pv, irr, temp, rain = _pv_wetter(20, dark=(17, 18))
    a = P.analyse(pv, irr, temp, rain, tz, max(pv) + 3600)
    assert not any(a["snow"].values())


def test_pv_prognose_faellt_auf_bisherige_zurueck():
    import copy
    import time

    from app import pv_forecast as P
    from app.settings import DEFAULTS, validate

    with pytest.raises(ValueError):
        validate({"pv_forecast": {"adjust": "ja"}})

    class FakeHA:
        states: dict = {}

    cfg = copy.deepcopy(DEFAULTS)
    f = P.PvForecast(FakeHA(), None)
    data = {"forecast": {"watts": [["a", 1]]}, "energy": {"pv_forecast_today": 5, "pv_forecast_tomorrow": 6}}
    f.apply(data, cfg)
    assert data["energy"]["pv_forecast_today"] == 5 and not data["pv_forecast"]["ready"] and not data["pv_forecast"]["active"]
    f.result, f.at = {"watts": [], "today": 1.0, "tomorrow": 0.1, "plain_today": 2, "plain_tomorrow": 3, "snow": True, "snow_until": None, "snow_from": None, "days": 20}, time.time()
    f.apply(data, cfg)
    assert data["energy"]["pv_forecast_tomorrow"] == 0.1 and data["pv_forecast"]["snow"]
    cfg["pv_forecast"]["adjust"] = False
    assert f.current(cfg) is None
    cfg["pv_forecast"]["adjust"], f.at = True, time.time() - 3 * 3600       # veraltet
    assert f.current(cfg) is None
    assert P.series({"attributes": {"data": [{"datetime": "2026-12-30T09:00:00.000Z", "value": 6.0}, {"value": 1}]}}) == {1798621200: 6.0}


def test_batterie_von_hand_im_fahrplan_und_freigabe():
    import asyncio
    import copy

    from app import battery_plan as bp, control
    from app.settings import DEFAULTS

    p = {"active": True, "cap": 10.0, "charge_kw": 5.0, "target": 80.0, "min": 10.0, "max": 100.0, "spread": 15.0, "kw": 1.0, "hold": False, "loss": 0.0}
    prices = [(i * 900.0, 0.25, 30.0) for i in range(40)]
    run = lambda **k: bp.simulate(prices, 50.0, {**p, **k}, lambda t: 1.0, lambda t: 0.0, False, 0.0)  # noqa: E731
    assert run()[0]["m"] == "entladen"
    rows = run(hand="laden")
    assert rows[0]["m"] == "laden" and max(r["soc"] for r in rows) == 80.0 and any(r["m"] == "entladen" for r in rows)   # nach dem Ziel wieder automatisch
    assert all(r["soc"] == 50.0 for r in run(hand="halten"))

    eid = "input_select.lastmanagement_batterie_modus"
    calls = []

    class FakeHA:
        states = {eid: {"entity_id": eid, "state": "Automatisch", "attributes": {"options": ["Automatisch", "Jetzt laden", "Nicht entladen"]}}}

        async def call_service(self, domain, service, data=None, **_):
            calls.append((domain, service, data["option"]))

    cfg = copy.deepcopy(DEFAULTS)
    asyncio.run(control.apply(FakeHA(), cfg, eid, "Jetzt laden"))
    assert calls == [("input_select", "select_option", "Jetzt laden")]
    with pytest.raises(control.ControlError):
        asyncio.run(control.apply(FakeHA(), cfg, eid, "Alles aus"))


def _node(js):
    import json, shutil, subprocess
    from pathlib import Path
    node = shutil.which("node")
    if not node:
        pytest.skip("node fehlt")
    pre = "globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) }; globalThis.document = { addEventListener() {}, documentElement: {} };"
    out = subprocess.run([node, "--input-type=module", "-e", pre + js + "\nprocess.exit(0);"], cwd=Path(__file__).resolve().parent.parent, capture_output=True, text=True, check=True, timeout=30)
    return json.loads(out.stdout)


def test_hilfe_gibt_es_zu_jeder_einstellung():
    """web/hilfe.js: jeder Regler mit Beschriftung hat auch eine Erklärung."""
    from app.settings import DEFAULTS
    ids = DEFAULTS["entities"]["heatpump_controls"]
    r = _node("const { HELP } = await import('./web/hilfe.js'); const { ENERGY_CARDS } = await import('./web/esteuer.js');"
              "console.log(JSON.stringify({ help: HELP, roles: ENERGY_CARDS.flatMap((c) => c[2].map((x) => x[0])) }));")
    assert [i for i in ids if i not in r["help"]] == []
    assert [x for x in r["roles"] if x not in r["help"] and x not in ("status", "max_leistung")] == []   # reine Anzeigen
    assert all(t[0].endswith(".") and len(t) == 2 for t in r["help"].values())


def test_satz_zur_lage():
    """web/lage.js: Beschreibung und Grund passen zu Messwerten und Fahrplan."""
    r = _node("""
const L = await import('./web/lage.js');
const now = new Date(2026, 0, 10, 12).getTime(), h = 3600e3;
const bat = (w, modus, blocks = [], p = {}) => L.lageBatterie({ power: { battery: w, pv: 0, grid_import: 5000, ...p }, battery: { soc: 60 }, price: { now: 20 }, energy_ctl: { modus: { state: modus } } }, { blocks }, now);
const dear = { m: 'entladen', start: now + 5 * h, end: now + 8 * h, ct: 40 };
const S = (W, ctl = {}) => ({ power: { wallbox: 11000, pv: 0, house: 11500 }, price: { now: 20 }, car: { ready_by: '08:00' }, wallbox: { ...W, ctl: { max_preis: { state: 25 }, min_pv: { state: 4000 }, ...ctl } } });
const P = (o) => ({ pause: false, sofort: false, auto: true, known: true, soc: 50, target: 80, complete: true, ...o });
const wp = (hp, ...on) => ({ hp: { ww_temp: 44, ww_setpoint: 50, controls: [['switch.boiler_wwactivated', 'on'], ['switch.boiler_wwonetime', 'off'], ['switch.boiler_heatingactivated', on[0] || 'on']].map(([id, state]) => ({ id, state })), ...hp } });
console.log(JSON.stringify({
  netz: bat(4000, 'Automatisch', [{ m: 'laden', start: now, end: now + h, ct: 20 }, dear]), sonne: bat(2000, 'Automatisch', [], { pv: 3000, grid_import: 0 }),
  halten: bat(0, 'Automatisch', [{ m: 'halten', start: now, end: now + 5 * h, ct: 20 }, dear]), hand: bat(0, 'Nicht entladen'), ohne: bat(0, 'Automatisch'), fehlt: bat(null, 'Automatisch'),
  leer: L.lageAuto(S({ plugged: false }), P({})), grenze: L.lageAuto(S({ plugged: false }), P({ auto: false })), sofort: L.lageAuto(S({ plugged: true, charging: true }), P({ sofort: true })),
  aus: L.lageAuto(S({ plugged: true }), P({ pause: true })), wartet: L.lageAuto(S({ plugged: true }), P({}), ['01:00–03:00']), voll: L.lageAuto(S({ plugged: true }), P({ soc: 80 })),
  wasser: L.lageWasser(wp({ ww_charging: true, ww_target: 55 })), pause: L.lageHeizung(wp({ ww_charging: true })), kalt: L.lageHeizung(wp({}, 'off')),
}));""")
    assert r["netz"] == "Die Batterie lädt mit 4,0 kW aus dem Netz, weil Strom jetzt nur 20 ct kostet und ab 17:00 Uhr im Schnitt 40 ct."
    assert "Sonne" in r["sonne"] and "Netz" not in r["sonne"]
    assert r["halten"] == "Die Batterie hebt ihre Ladung auf: Strom kostet jetzt 20 ct, ab 17:00 Uhr im Schnitt 40 ct."
    assert "Nicht entladen" in r["hand"] and "60 %" in r["ohne"] and r["fehlt"] == ""
    assert r["leer"].endswith("lädt es in den günstigsten Stunden bis 08:00 Uhr.") and r["grenze"].endswith("lädt es, sobald Strom höchstens 25 ct kostet.")
    assert "Sofort laden" in r["sofort"] and "Nicht laden" in r["aus"] and "01:00–03:00" in r["wartet"] and "80 %" in r["voll"]
    assert r["wasser"] == "Das Wasser wird gerade geheizt bis 55 °C, weil es kühler ist als die gewünschten 50 °C."
    assert "Pause" in r["pause"] and "ausgeschaltet" in r["kalt"]


def test_one_map_replaces_person_maps():
    from app.settings import _layout
    c = lambda i, x, y, w, h: {"id": i, "x": x, "y": y, "w": w, "h": h}  # noqa: E731
    old = [c("karte-1", 25, 7, 12, 8), c("karte-2", 37, 7, 12, 8), c("karte-3", 25, 15, 12, 8),
           c("kalender", 37, 15, 12, 8), c("vertretung", 25, 23, 12, 10), c("hinweise", 37, 23, 12, 10)]
    got = _layout({"tablet": {"start": old}})["tablet"]["start"]
    by = {x["id"]: (x["x"], x["y"], x["w"], x["h"]) for x in got}
    assert by == {"karte": (25, 7, 12, 8), "kalender": (37, 7, 12, 16), "vertretung": (25, 15, 12, 18), "hinweise": (37, 23, 12, 10)}
    assert _layout({"tablet": {"start": got}})["tablet"]["start"] == got      # zweites Laden ändert nichts
    # Ohne passenden Nachbarn bleibt der Platz frei, andere Karten bleiben unberührt
    got = _layout({"tablet": {"start": [c("karte-2", 1, 1, 12, 8), c("karte-3", 13, 1, 12, 8), c("uhr", 1, 9, 24, 4)]}})["tablet"]["start"]
    assert {x["id"]: x["w"] for x in got} == {"karte": 12, "uhr": 24}


# --- Wetter aus mehreren Quellen ------------------------------------------------------------------

def _wx_zeit():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    tz = ZoneInfo("Europe/Berlin")
    return tz, datetime(2026, 5, 20, 12, 0, tzinfo=tz).timestamp()


def _wx_reihe(now, temp, **more):
    cur = int(now // 3600 * 3600)
    return {cur + h * 3600: {"t": temp, "mm": 0.0, "p": 10, "w": 10.0, "g": 20.0, "c": "cloudy", **more} for h in range(192)}


def test_wetter_lernt_korrektur_und_gewicht():
    from app import weather as W

    tz, now = _wx_zeit()
    fc, obs = {}, {}
    for n in range(1, 20 * 24):
        t = int(now) - n * 3600
        obs[t] = 10.0
        # "gut" liegt immer 2 Grad zu hoch (korrigierbar), "wild" schwankt um 4 Grad
        fc[t] = {"gut": [12.0] * 4, "wild": [10 + (4 if n % 2 else -4)] * 4, W.MIX: [10.5] * 4}
    k = W.learn(fc, obs, tz, now)
    assert 1.7 < k["gut"][0]["bias"][2] <= 2.0 and abs(k["wild"][0]["bias"][2]) < 0.3
    assert k["gut"][0]["mse"] < k["wild"][0]["mse"] / 5 and W.MIX not in k
    mix = W.blend({"gut": _wx_reihe(now, 17.0), "wild": _wx_reihe(now, 21.0)}, k, tz, now)
    assert 15.0 < mix[int(now) + 24 * 3600]["t"] < 16.0
    s = W.score(fc, obs, now)
    assert s["gut"]["mae"] == 2.0 and s["wild"]["mae"] == 4.0 and s[W.MIX]["mae"] == 0.5
    # ohne Vergleichswerte zählen alle gleich
    assert W.blend({"a": _wx_reihe(now, 10.0), "b": _wx_reihe(now, 14.0)}, {}, tz, now)[int(now) + 7200]["t"] == 12.0


def test_wetter_messwert_wirkt_nur_kurz():
    from app import weather as W

    tz, now = _wx_zeit()
    mix = W.blend({"a": _wx_reihe(now, 10.0)}, {}, tz, now, measured=12.0)
    assert mix[int(now)]["t"] == 12.0 and 10.2 < mix[int(now) + 6 * 3600]["t"] < 10.4 and mix[int(now) + 24 * 3600]["t"] < 10.01


def test_wetter_regen_und_tage():
    from app import weather as W

    tz, now = _wx_zeit()
    wet, dry = _wx_reihe(now, 10.0, mm=1.0, p=90, c="rainy"), _wx_reihe(now, 11.0, c="sunny")
    assert W.blend({"a": wet, "b": wet}, {}, tz, now)[int(now)]["c"] == "rainy"
    assert W.blend({"a": dry, "b": dry, "c": _wx_reihe(now, 10.0, mm=0.1, p=40, c="rainy")}, {}, tz, now)[int(now)]["c"] == "sunny"
    d = W.days(W.blend({"a": dry}, {}, tz, now), {int(now) - 3600: 19.0, int(now) - 86400: 30.0}, tz, now)
    assert len(d) == 7 and d[0]["max"] == 19.0 and d[1]["max"] == 11.0 and d[0]["sure"] is None and d[1]["c"] == "sunny"
    d = W.days(W.blend({"a": _wx_reihe(now, 10.0), "b": _wx_reihe(now, 16.0)}, {}, tz, now), {}, tz, now)
    assert d[1]["sure"] == "unsicher"


def test_wetter_quellen_vereinheitlicht():
    from app import weather as W

    r = W.from_ha([{"datetime": "2026-05-20T10:00:00Z", "temperature": 50, "wind_speed": 10, "precipitation": 1}, {"datetime": "x"}, {"datetime": "2026-05-20T11:00:00+00:00", "temperature": None}],
                  {"temperature_unit": "°F", "wind_speed_unit": "m/s", "precipitation_unit": "in"})
    (v,) = r.values()
    assert v["t"] == 10 and v["w"] == 36 and v["mm"] == 25.4
    o = W.from_online({"hourly": {"time": [0, 3600], "temperature_2m": [5, 6], "precipitation": [9, 0.4], "weather_code": [61, 95]}})
    assert o[0]["mm"] == 0.4 and o[0]["c"] == "rainy" and o[0]["p"] is None and o[3600]["mm"] is None and o[3600]["c"] == "lightning-rainy"
    assert W.from_online({"error": True}) == {}
    a = {"supported_features": 3, "attribution": "Dienst A"}
    st = {"weather.a": {"state": "sunny", "attributes": a}, "weather.a2": {"state": "sunny", "attributes": a}, "weather.weg": {"state": "unavailable", "attributes": a},
          "weather.nur_tage": {"state": "sunny", "attributes": {"supported_features": 1}}}
    assert [x[2] for x in W.pick(st)] == ["weather.a"]


def test_wetter_merkt_sich_vorhersagen(tmp_path):
    from app import weather as W
    from app.settings import validate

    with pytest.raises(ValueError):
        validate({"weather": {"online": 1}})
    tz, now = _wx_zeit()
    w = W.Weather(None, None, tmp_path)
    src = {"a": _wx_reihe(now, 10.0)}
    assert w.note(src, src["a"], now) and not w.note({"a": _wx_reihe(now, 20.0)}, src["a"], now + 60)     # je Stunde nur einmal
    w._save()
    assert W.Weather(None, None, tmp_path).fc == w.fc and w.fc[int(now) + 24 * 3600]["a"] == [None, None, 10.0, None]
    w.path.write_text("kaputt")
    assert W.Weather(None, None, tmp_path).fc == {}


def test_wetter_luftdruck():
    from app import weather as W

    tz, now = _wx_zeit()
    a, b = _wx_reihe(now, 10.0), _wx_reihe(now, 10.0)
    for i, t in enumerate(sorted(a)):
        a[t]["hp"] = 1000.0 - i * 0.5
    mix = W.blend({"a": a, "ohne": b}, {}, tz, now)
    # Sensor misst 12 hPa weniger (Höhenlage) und ist um 1 hPa je Stunde gefallen
    obs = {int(now) - h * 3600: 988.0 + h for h in range(1, 40)}
    p = W.pressure(mix, obs, now)
    assert p["now"] == 1000.0 and p["d3"] == -3.0 and p["n24"] == -12.0 and len(p["hist"]) == 24 and p["hist"][-1][1] == 1000.0
    p = W.pressure(mix, {}, now)
    assert p["hist"] == [] and p["d3"] is None and p["n3"] == -1.5
    assert W.pressure(W.blend({"ohne": b}, {}, tz, now), obs, now) is None

    class FakeHA:
        states = {"sensor.handy": {"state": "990", "attributes": {"device_class": "pressure", "unit_of_measurement": "hPa"}},
                  "sensor.reifen": {"state": "2500", "attributes": {"device_class": "pressure", "unit_of_measurement": "hPa", "state_class": "measurement"}},
                  "sensor.wetter_luftdruck": {"state": "1001", "attributes": {"device_class": "pressure", "unit_of_measurement": "hPa", "state_class": "measurement"}}}
    w = W.Weather(FakeHA(), None, "/nirgends")
    assert w.barometer({"entities": {}}) == "sensor.wetter_luftdruck" and w.barometer({"entities": {"weather_pressure": "sensor.eigen"}}) == "sensor.eigen"


def test_hinweise_einstellungen():
    ok = validate({"home": {"hints": {"price": False, "ride_temp": 5, "idle_max": 4}}})
    assert ok["home"]["hints"] == {"price": False, "ride_temp": 5, "idle_max": 4}
    assert validate({"home": {"hints": {"idle_wasch": False, "idle_band": False}}})["home"]["hints"] == {"idle_wasch": False, "idle_band": False}
    assert validate({"display": {"layout": {"tablet": {"ruhe": [{"id": "fenster", "x": 1, "y": 7, "w": 12, "h": 2}]}}}})
    for bad in ({"quatsch": True}, {"idle_auto": 1}, {"price": 1}, {"ride_temp": 99}, {"idle_max": 0}, [True]):
        with pytest.raises(ValueError):
            validate({"home": {"hints": bad}})


def test_angel_und_motorradwetter():
    import json
    import os
    import shutil
    import subprocess
    from pathlib import Path
    node = shutil.which("node")
    if not node:
        pytest.skip("node fehlt")
    js = """
    import('./web/freizeit.js').then(({ fishing, riding }) => {
      const H = 3600e3, now = new Date(2026, 5, 10, 0, 0).getTime();
      const mk = (f) => ({ weather: { hours: [...Array(48)].map((_, i) => { const h = i % 24; return { t: now + i * H, temp: 18, mm: 0, p: 5, g: 20, hp: 1015, c: 'cloudy', dark: h < 6 || h >= 21, ...f(i) }; }), days: [] } });
      const press = (step) => (i) => ({ hp: 1015 + step * i });
      const f = (x) => fishing(mk(x), now)?.text ?? null, r = (x, t) => riding(mk(x), t, now)?.text ?? null;
      const sun = (i) => ({ c: 'sunny' });
      const late = mk(() => ({})); late.weather.days = [{ d: now + 72 * H, c: 'sunny', mm: 0, p: 5, max: 21, g: 20, sure: 'mittel' }];
      console.log(JSON.stringify([
        f(press(-0.5)), f(press(0)), f(press(0.6)), f(press(-1.5)), f((i) => ({ hp: 1015 - 0.5 * i, c: 'lightning-rainy' })),
        r(sun, 10), r(sun, 20), r(() => ({}), 10), r((i) => ({ c: 'sunny', mm: i === 9 ? 1 : 0 }), 10), r((i) => ({ c: 'sunny', mm: i < 9 ? 1 : 0 }), 10),
        riding(late, 10, now).text, fishing({}, now), riding({}, 10, now)]));
      process.exit(0);
    });"""
    root = Path(__file__).resolve().parent.parent
    out = subprocess.run([node, "-e", js], cwd=root, capture_output=True, text=True, check=True, env={**os.environ, "TZ": "Europe/Berlin"}).stdout
    assert json.loads(out) == [
        "Gutes Angelwetter heute 6 bis 21 Uhr", "Ordentliches Angelwetter heute 6 bis 21 Uhr", None, None, None,
        "Motorradwetter heute 6 bis 21 Uhr", None, None, "Motorradwetter heute 6 bis 9 Uhr", "Motorradwetter heute 10 bis 21 Uhr",
        "Motorradwetter am Samstag", None, None]


def test_muell_und_zeiten_in_der_hinweisliste():
    import json
    import os
    import shutil
    import subprocess
    from pathlib import Path
    node = shutil.which("node")
    if not node:
        pytest.skip("node fehlt")
    js = """
    globalThis.localStorage = { getItem: () => null, setItem() {} };
    globalThis.addEventListener = () => {}; globalThis.window = globalThis; globalThis.location = { hash: '', search: '', pathname: '/' };
    globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
    const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {}, setAttribute() {}, appendChild() {} });
    globalThis.document = { documentElement: el(), body: el(), createElement: el, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] };
    import('./web/planen.js').then(({ calendarHints, idleWindowHints }) => {
      const now = new Date(2026, 5, 10, 18, 0).getTime();
      const cal = (title) => calendarHints({ reminders: [{ word: 'müll', lead: 8, say: 'raus' }], calendar: [{ title, start: '2026-06-11', all_day: true }] }, now).length;
      const price = { today: Array(24).fill(30), tomorrow: Array(24).fill(20) };
      const S = (hints, car = {}) => ({ price, car, home: { hints } });
      const ids = (s, list = []) => idleWindowHints(s, list).map((h) => h.icon).join();
      const auto = { battery_kwh: 77, soc: 50, target_soc: 80 };
      console.log(JSON.stringify([['Restmüll', 'Müll', 'Mülltonne', 'Mülleimer leeren', 'Geburtstag Müller', 'Müllers zu Besuch', 'Müller: Müll'].map(cal),
        ids(S({})), ids(S({ idle_wasch: false })), ids(S({ idle_inlist: false })), ids(S({}, auto)), ids(S({}, auto), [{ icon: 'plug' }])]));
      process.exit(0);
    });"""
    root = Path(__file__).resolve().parent.parent
    out = subprocess.run([node, "-e", js], cwd=root, capture_output=True, text=True, check=True, env={**os.environ, "TZ": "Europe/Berlin"}).stdout
    assert json.loads(out) == [[1, 1, 1, 1, 0, 0, 1], "wash,dish", "dish", "", "wash,dish,car", "wash,dish"]


def test_auto_meldet_sich_selbst():
    cfg = copy.deepcopy(DEFAULTS)
    car = compute.build({}, cfg, True)["car"]
    assert car["plugged"] is None and car["online"] is None and car["limit"] is None
    cfg["entities"].update({"car_soc": "sensor.auto_stand", "car_range": "sensor.auto_reichweite", "car_charging": "binary_sensor.auto_laedt",
                            "car_plugged": "binary_sensor.auto_stecker", "car_online": "binary_sensor.auto_online", "car_limit": "sensor.auto_ziel"})
    states = {"sensor.auto_stand": _st(74, "%"), "sensor.auto_reichweite": _st("255.0", "km"), "sensor.auto_ziel": _st(80, "%"),
              "binary_sensor.auto_laedt": _st("on"), "binary_sensor.auto_stecker": _st("off"), "binary_sensor.auto_online": _st("on")}
    car = compute.build(states, cfg, True)["car"]
    assert (car["soc"], car["range_km"], car["limit"], car["charging"], car["plugged"], car["online"]) == (74, 255, 80, True, False, True)


def test_webfiles_version_im_pfad(tmp_path):
    """Dateien der Oberfläche liegen unter ihrer Prüfsumme, nur dort dürfen Browser sie dauerhaft speichern."""
    from app.webfiles import WebFiles
    (tmp_path / "index.html").write_text('<head><link rel="stylesheet" href="style.css"></head><script type="module" src="app.js"></script>', encoding="utf-8")
    (tmp_path / "style.css").write_text("a{}", encoding="utf-8")
    (tmp_path / "app.js").write_text("import { b } from './b.js';", encoding="utf-8")
    (tmp_path / "b.js").write_text("import {\n  a,\n} from './app.js';\nexport const b = 1;", encoding="utf-8")
    web = WebFiles(tmp_path)
    web.refresh()
    old = web.version
    assert f'href="v/{old}/style.css"' in web.index and f'src="v/{old}/app.js"' in web.index
    assert web.index.count("modulepreload") == 2
    assert "immutable" in web.cache_control(f"/v/{old}/app.js")
    assert web.cache_control("/") == web.cache_control("/v/alt/app.js") == "no-cache"
    (tmp_path / "b.js").write_text("export const b = 22;", encoding="utf-8")
    web.refresh()
    assert web.version != old and web.cache_control(f"/v/{old}/app.js") == "no-cache"


def test_oberflaeche_vollstaendig_vorgeladen():
    from app import config
    from app.webfiles import WebFiles
    web = WebFiles(config.WEB_DIR)
    web.refresh()
    assert {p.name for p in config.WEB_DIR.glob("*.js")} == set(re.findall(r'modulepreload" href="v/\w+/([\w-]+\.js)"', web.index))


def test_registry_sofort_nach_verbindung():
    """Nach dem Verbinden kommen Räume und Personen gleich, nicht erst nach Sekunden."""
    from app import home

    class Fake:
        connected = False
        changed = None

        async def command(self, msg):
            return [{"area_id": "kueche"}] if "area" in msg["type"] else []

    async def go():
        fake, reg = Fake(), home.Registry()
        fake.changed = asyncio.Event()
        task = asyncio.create_task(home.run(fake, reg))
        await asyncio.sleep(0.05)
        assert not reg.ready
        fake.connected = True
        await asyncio.wait_for(fake.changed.wait(), 2)
        task.cancel()
        assert reg.ready and "kueche" in reg.areas
    asyncio.run(go())


def test_kameraseite_anordnen():
    """Karten der Kameraseite heißen nach der Kamera; anderswo gelten diese Karten nicht."""
    from app.settings import validate
    card = {"id": "k-0123abcdef", "x": 1, "y": 1, "w": 24, "h": 16}
    got = validate({"display": {"layout": {"tablet": {"kameras": [card]}}}})
    assert got["display"]["layout"]["tablet"]["kameras"] == [card]
    for page, cid in (("start", "k-0123abcdef"), ("kameras", "k-<b>"), ("kameras", "fluss"), ("kameras", 5)):
        with pytest.raises(ValueError):
            validate({"display": {"layout": {"tablet": {page: [{**card, "id": cid}]}}}})


def test_zustaende_in_kurzform():
    """subscribe_entities: neu, geändert (nur Unterschiede), entfernt; die Auswahl nach Art bleibt dabei aktuell."""
    from app.ha import apply_compressed
    from app.states import States, ids_of

    s = States()
    apply_compressed(s, {"a": {"sensor.b": {"s": "1", "a": {"unit_of_measurement": "W", "alt": 1}, "c": "x", "lc": 0}, "light.a": {"s": "off", "a": {}, "c": "x", "lc": 0, "lu": 60}}})
    assert s["light.a"]["last_changed"] == "1970-01-01T00:00:00+00:00" and s["light.a"]["last_updated"] == "1970-01-01T00:01:00+00:00"
    before = s["sensor.b"]
    apply_compressed(s, {"c": {"sensor.b": {"+": {"s": "2", "lc": 3600, "a": {"neu": 5}}, "-": {"a": ["alt"]}}, "sensor.fremd": {"+": {"s": "9"}}}})
    assert s["sensor.b"] == {"entity_id": "sensor.b", "state": "2", "attributes": {"unit_of_measurement": "W", "neu": 5},
                             "last_changed": "1970-01-01T01:00:00+00:00", "last_updated": "1970-01-01T01:00:00+00:00"}
    assert before["state"] == "1" and before["attributes"]["alt"] == 1 and "sensor.fremd" not in s
    apply_compressed(s, {"c": {"sensor.b": {"+": {"lu": 7200}}}})
    assert s["sensor.b"]["last_changed"].startswith("1970-01-01T01") and s["sensor.b"]["last_updated"].startswith("1970-01-01T02")
    assert list(ids_of(s, "sensor", "light")) == ["light.a", "sensor.b"]
    apply_compressed(s, {"a": {"sensor.a": {"s": "1", "a": {}, "lc": 0}}, "r": ["sensor.b", "sensor.gibtsnicht"]})
    assert list(ids_of(s, "sensor")) == ["sensor.a"] and list(ids_of(dict(s), "sensor", "light")) == sorted(s)


def test_registry_laedt_nur_bei_aenderung(monkeypatch):
    from app import home

    class Fake:
        connected = True
        loads = 0
        abos: list = []

        def __init__(self):
            self.changed = asyncio.Event()

        async def command(self, msg):
            self.loads += "entity_registry" in msg["type"]
            return []

        async def subscribe(self, msg, queue=None):
            self.q = queue
            self.abos.append(msg["event_type"])

    async def go():
        monkeypatch.setattr(home, "REFRESH_S", 0)
        monkeypatch.setattr(home, "GATHER_S", 0.02)
        real = asyncio.sleep
        fake = Fake()
        task = asyncio.create_task(home.run(fake, home.Registry()))
        await real(0.1)
        assert fake.loads == 1 and len(fake.abos) == 4
        for _ in range(3):
            fake.q.put_nowait({"data": {}})   # mehrere Meldungen auf einmal: einmal laden
        await real(0.1)
        assert fake.loads == 2
        fake.q.put_nowait(None)               # Verbindung weg: neu anmelden und laden
        await real(0.1)
        assert fake.loads == 3 and len(fake.abos) == 8
        task.cancel()
    asyncio.run(go())


def test_einstellungen_lesen_aendert_nichts(tmp_path):
    """Der Stand fürs Display liest die Einstellungen ohne Kopie und darf sie deshalb nicht verändern."""
    from app import compute, home
    from app.settings import Settings
    s = Settings(tmp_path)
    before = s.get()
    reg = home.Registry()
    reg.load([{"area_id": "kueche", "name": "Küche"}], [], [])
    compute.build({}, s.view(), True)
    home.build({}, reg, s.view(), [])
    assert s.view() == before and s.view() is s.view() and s.get() is not s.view()


def test_kosten_je_monat_aus_tagesstaenden():
    """Ohne last_reset ist "change" der Kosten fast null: gezählt werden die Endstände der Tage."""
    import asyncio
    from datetime import date, datetime, timedelta, timezone
    from types import SimpleNamespace

    from app import energy_stats as es

    tz = timezone.utc
    ms = lambda *a: int(datetime(*a, tzinfo=tz).timestamp() * 1000)  # noqa: E731
    days = es.day_values([{"start": ms(2026, 6, 29), "state": 4.5}, {"start": ms(2026, 6, 30), "state": 5.5}, {"start": ms(2026, 7, 1), "state": 2.0},
                          {"start": ms(2026, 7, 2), "state": None}], tz)
    assert days == {date(2026, 6, 29): 4.5, date(2026, 6, 30): 5.5, date(2026, 7, 1): 2.0}
    raw = {"sensor.cost": [{"start": ms(2026, 6, 1), "change": 0.3}], "sensor.imp": [{"start": ms(2026, 6, 1), "change": -4800}, {"start": ms(2026, 7, 1), "change": 70}]}
    ids = {"imp": ["sensor.imp"], "exp": [], "pv": [], "house": [], "cost": ["sensor.cost"]}
    jun, jul = es.months_from(raw, ids, tz, {"sensor.cost": days, "sensor.imp": {date(2026, 6, 30): 12.0, date(2026, 7, 1): 9.0}})
    assert jun["cost"] == 10.0 and jul["cost"] == 2.0
    assert jun["imp"] == 12.0 and jul["imp"] == 70.0   # nur der unmögliche Wert wird ersetzt

    now = datetime.now(tz)
    first = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    rows = [{"start": int((first + timedelta(days=i)).timestamp() * 1000), "state": 2.0} for i in range(now.day)]

    async def command(msg, timeout=0):
        return {"sensor.cost": rows}

    ha = SimpleNamespace(states={"sensor.cost": {"state": "3.5", "attributes": {}}}, command=command)
    mc = es.MonthCost(ha, SimpleNamespace(get=lambda: {"entities": {"cost_today": "sensor.cost"}}))
    assert mc.value() is None
    old, es._tz["tz"] = es._tz["tz"], tz
    try:
        asyncio.run(mc.refresh())
    finally:
        es._tz["tz"] = old
    same = datetime.combine(mc.day, datetime.min.time(), tz) + timedelta(hours=12)
    assert mc.value(same) == round((mc.day.day - 1) * 2.0 + 3.5, 2)
    ha.states["sensor.cost"]["state"] = "0.1"   # Mitternacht: erst nach dem Nachrechnen ändert sich die Summe
    assert mc.value(same + timedelta(days=1)) == round((mc.day.day - 1) * 2.0 + 3.5, 2)
    ha.states["sensor.cost"]["state"] = "unavailable"
    assert mc.value(same) == mc.day.day * 2.0
