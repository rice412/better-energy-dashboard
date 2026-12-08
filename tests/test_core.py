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


def test_heatpump_block_computes_cop_and_circuit_labels():
    cfg = copy.deepcopy(DEFAULTS)
    cfg["entities"]["heatpump_circuit"] = ["sensor.boiler_hptc0"]
    states = {
        "sensor.boiler_hpcurrpower": _st("1250", "W"),
        "sensor.boiler_nrgconscomptotal": _st("1000", "kWh"),
        "sensor.boiler_auxelecheatnrgconstotal": _st("100", "kWh"),
        "sensor.boiler_nrgsupptotal": _st("3300", "kWh"),
        "sensor.boiler_curflowtemp": _st("30", "°C"),
        "sensor.boiler_rettemp": _st("25", "°C"),
        "sensor.boiler_hptc0": _st("23.5", "°C", friendly_name="ems-esp Boiler Kältemittelrücklauf (TC0)"),
    }
    hp = compute.build(states, cfg, True)["hp"]
    assert hp["power"] == 1250
    assert hp["cop"] == 3.0  # 3300 / (1000 + 100)
    assert hp["delta_t"] == 5.0
    assert hp["circuit"] == [{"label": "Kältemittelrücklauf (TC0)", "value": 23.5, "unit": "°C"}]


def test_old_settings_file_gets_new_entity_defaults(tmp_path):
    (tmp_path / "settings.yaml").write_text("display:\n  theme: oled\nentities:\n  pv_power: sensor.x\n", encoding="utf-8")
    cfg = Settings(tmp_path).get()
    assert cfg["display"]["theme"] == "oled"
    assert cfg["entities"]["pv_power"] == "sensor.x"
    assert cfg["entities"]["heatpump_return_temp"] == "sensor.boiler_rettemp"
