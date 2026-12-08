import copy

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


def test_control_is_off_by_default():
    assert DEFAULTS["system"]["control_enabled"] is False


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
