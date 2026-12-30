"""Messwerte der letzten Monate aus der Langzeitstatistik: gelernter Hausverbrauch, Ersparnis der Batterie, Ladeprotokoll.

Home Assistant bewahrt 5-Minuten-Mittel rund zehn Tage auf, Stundenmittel dauerhaft. Gelesen wird beides und zu einer
Zeitreihe verbunden: wo es feine Werte gibt, zählen sie, davor die Stundenwerte. Es wird nichts eigenes gespeichert,
deshalb stehen auch Tage vor der Installation sofort zur Verfügung.
"""
from __future__ import annotations

import asyncio
import time
from datetime import datetime, timedelta

from .compute import _POWER, _ids, _price_ct, _unit
from .energy_stats import _timezone
from .ha import HAClient

HOUR = 3600
FINE_DAYS = 9          # so weit zurück gibt es sicher 5-Minuten-Werte
MONTHS_BACK = 3        # volle Monate vor dem laufenden
REFRESH_S = 300
PROFILE_DAYS = 28
MIN_PROFILE_DAYS = 3
# Leistungen (kW) und ihr Schlüssel in den Einstellungen
POWER_KEYS = {"pv": "pv_power", "imp": "grid_import_power", "exp": "grid_export_power", "chg": "battery_charge_power",
              "dis": "battery_discharge_power", "house": "house_power", "wb": "wallbox_power"}
STATE_KEYS = {"price": "price_now", "soc": "battery_soc", "session": "wallbox_session_energy"}
WB_ON_KW = 0.3         # ab dieser mittleren Leistung lädt das Auto
SESSION_GAP_S = 3 * HOUR      # ohne Sitzungszähler: längere Pause = neue Ladung
SESSION_MAX_GAP_S = 24 * HOUR
MIN_SESSION_KWH = 0.3
MIN_KM, MIN_KM_DAYS = 200, 14   # darunter sagt "Kosten je 100 km" nichts aus


class LogError(Exception):
    def __init__(self, status: int, msg: str):
        super().__init__(msg)
        self.status = status


# --- Lesen ------------------------------------------------------------------------------------

def _epoch(v) -> int:
    return int(v / 1000) if isinstance(v, (int, float)) else int(datetime.fromisoformat(str(v)).timestamp())


class Reader:
    """Hält die gelesenen Statistikzeilen und holt bei jedem Aufruf nur, was dazugekommen ist."""

    def __init__(self) -> None:
        self.key = None
        self.rows: dict[str, dict[str, dict[int, float]]] = {"hour": {}, "5minute": {}}
        self.at = 0.0
        self.since: dict[str, int] = {}
        self.lock = asyncio.Lock()

    async def _fetch(self, ha: HAClient, cfg: dict, period: str, start: int, now: int) -> None:
        ent = cfg["entities"]
        ids = {k: [i for i in _ids(ent.get(v)) if i.startswith("sensor.")] for k, v in {**POWER_KEYS, **STATE_KEYS}.items()}
        flat = sorted({i for v in ids.values() for i in v})
        frm = max(start, self.since.get(period, 0) - 2 * HOUR)
        raw = await ha.command({"type": "recorder/statistics_during_period", "start_time": datetime.fromtimestamp(frm).astimezone().isoformat(),
                                "end_time": datetime.fromtimestamp(now).astimezone().isoformat(), "statistic_ids": flat, "period": period,
                                "types": ["mean", "state"], "units": {"power": "kW", "energy": "kWh"}}, timeout=60) or {}
        store = self.rows[period]
        for key, sids in ids.items():
            fresh: dict[int, float] = {}
            for sid in sids:
                unit = _unit(ha.states.get(sid) or {})
                for row in raw.get(sid) or []:
                    v = row.get("mean") if row.get("mean") is not None else row.get("state")
                    if not isinstance(v, (int, float)):
                        continue
                    t = _epoch(row.get("start"))
                    if key == "price":
                        fresh[t] = _price_ct(float(v), unit)   # nur ein Preissensor sinnvoll, der letzte gewinnt
                    elif key in POWER_KEYS:
                        fresh[t] = fresh.get(t, 0.0) + max(0.0, float(v))
                    else:
                        fresh[t] = float(v)
            store.setdefault(key, {}).update(fresh)
        for vals in store.values():
            for t in [t for t in vals if t < start]:
                del vals[t]
        self.since[period] = now

    async def slots(self, ha: HAClient, cfg: dict, tz) -> list[dict]:
        ent = cfg["entities"]
        key = tuple(str(ent.get(v)) for v in (*POWER_KEYS.values(), *STATE_KEYS.values()))
        async with self.lock:
            if key != self.key:
                self.key, self.at, self.since = key, 0.0, {}
                self.rows = {"hour": {}, "5minute": {}}
            if time.time() - self.at > REFRESH_S:
                now = int(time.time())
                d = datetime.now(tz)
                y, m = d.year, d.month - MONTHS_BACK
                if m < 1:
                    y, m = y - 1, m + 12
                await self._fetch(ha, cfg, "hour", int(datetime(y, m, 1, tzinfo=tz).timestamp()), now)
                await self._fetch(ha, cfg, "5minute", (now - FINE_DAYS * 86400) // HOUR * HOUR, now)
                self.at = time.time()
            return timeline(self.rows["hour"], self.rows["5minute"])


def timeline(hourly: dict, fine: dict) -> list[dict]:
    """Zeitreihe aus Stunden- und 5-Minuten-Werten: je Stunde die feinen Werte, falls vorhanden.

    Ein Abschnitt ist {t, h, pv, imp, exp, chg, dis, house, wb, price, soc, session}; house ist der ganze Hausverbrauch
    einschließlich Wallbox. Abschnitte ohne Netzbezug und PV-Wert fehlen (Ausfall von Home Assistant).
    """
    def merge(src: dict, h: float) -> dict[int, dict]:
        out: dict[int, dict] = {}
        for key, vals in src.items():
            for t, v in vals.items():
                out.setdefault(t, {"t": t, "h": h})[key] = v
        return out

    fine_slots = merge(fine, 5 / 60)
    covered = {t // HOUR for t, s in fine_slots.items() if "imp" in s or "pv" in s}
    all_slots = {t: s for t, s in merge(hourly, 1.0).items() if t // HOUR not in covered} | {t: s for t, s in fine_slots.items() if t // HOUR in covered}
    out = []
    for t in sorted(all_slots):
        s = all_slots[t]
        if "imp" not in s and "pv" not in s:
            continue
        for k in POWER_KEYS:
            if k != "house":
                s.setdefault(k, 0.0)
        if "house" not in s:
            s["house"] = max(0.0, s["pv"] + s["imp"] + s["dis"] - s["exp"] - s["chg"])
        out.append(s)
    return out


# --- Gelernter Hausverbrauch ------------------------------------------------------------------

def profile(slots: list[dict], tz, now: float) -> dict | None:
    """Mittlerer Hausverbrauch ohne Wallbox in kW je Wochentag und Stunde aus den letzten vier Wochen.

    Der gleiche Wochentag zählt am meisten, andere Tage der gleichen Art (Werktag, Wochenende) weniger, übrige kaum.
    Jüngere Tage zählen mehr, damit das Profil dem Wetter folgt (die Wärmepumpe ist enthalten).
    """
    hours: dict[tuple, list[float]] = {}
    for s in slots:
        if s["t"] < now - PROFILE_DAYS * 86400:
            continue
        d = datetime.fromtimestamp(s["t"], tz)
        acc = hours.setdefault((d.date(), d.hour), [0.0, 0.0])
        acc[0] += max(0.0, s["house"] - s["wb"]) * s["h"]
        acc[1] += s["h"]
    good = {k: e / h for k, (e, h) in hours.items() if h >= 0.5}
    days = {k[0] for k in good}
    if len(days) < MIN_PROFILE_DAYS:
        return None
    today = datetime.fromtimestamp(now, tz).date()
    table = []
    for wd in range(7):
        row = []
        for hr in range(24):
            num = den = 0.0
            for day in days:
                v = good.get((day, hr))
                if v is None:
                    continue
                same = day.weekday() == wd
                kind = (day.weekday() >= 5) == (wd >= 5)
                w = (4.0 if same else 1.0 if kind else 0.25) * 0.5 ** ((today - day).days / 10)
                num += v * w
                den += w
            row.append(round(num / den, 3) if den else None)
        known = [v for v in row if v is not None]
        avg = sum(known) / len(known) if known else 0.0
        table.append([avg if v is None else v for v in row])
    return {"days": len(days), "kw": table}


def load_at(prof: dict | None, t: float, tz, fallback: float) -> float:
    if not prof:
        return fallback
    d = datetime.fromtimestamp(t, tz)
    return prof["kw"][d.weekday()][d.hour]


# --- Ersparnis der Batterie -------------------------------------------------------------------

def dc_efficiency(slots: list[dict]) -> float:
    """Anteil der geladenen Energie, der wieder herauskommt, aus den Messwerten (begrenzt, falls wenig gemessen wurde)."""
    chg = sum(s["chg"] * s["h"] for s in slots)
    dis = sum(s["dis"] * s["h"] for s in slots)
    return max(0.75, min(0.97, dis / chg)) if chg >= 20 else 0.92


def savings(slots: list[dict], tz, feed_ct: float, inverter_loss: float, capacity: float | None) -> list[dict]:
    """Gewinn je Tag: Wert des entladenen Stroms minus das, was er beim Laden gekostet hat.

    Geführt wird ein Lager mit zwei Fächern, Netzstrom und Sonnenstrom, je mit Menge und Einkaufswert. Netzstrom kostet
    den Tibber-Preis beim Laden, Sonnenstrom die entgangene Einspeisung. Der Gewinn entsteht beim Entladen. Verluste im
    Wechselrichter und in der Batterie sind abgezogen. Energie, deren Herkunft unbekannt ist (Bestand am Anfang), zählt nicht.
    """
    inv = 1 - inverter_loss / 100
    eff = dc_efficiency(slots)
    stock = {"grid": [0.0, 0.0], "pv": [0.0, 0.0]}   # kWh, ct
    days: dict[str, dict] = {}
    price = None
    for s in slots:
        price = s.get("price", price)
        if price is None:
            continue
        day = days.setdefault(datetime.fromtimestamp(s["t"], tz).strftime("%Y-%m-%d"),
                              {"grid": 0.0, "pv": 0.0, "chg_grid": 0.0, "chg_pv": 0.0, "chg_ct": 0.0, "dis": 0.0, "dis_ct": 0.0})
        chg, dis = s["chg"] * s["h"], s["dis"] * s["h"]
        if chg > 0:
            from_pv = min(chg, max(0.0, s["pv"] - s["house"]) * s["h"])
            from_grid = chg - from_pv
            stock["grid"][0] += from_grid * eff
            stock["grid"][1] += from_grid / inv * price
            stock["pv"][0] += from_pv * eff
            stock["pv"][1] += from_pv * inv * feed_ct
            day["chg_grid"] += from_grid / inv
            day["chg_ct"] += from_grid / inv * price
            day["chg_pv"] += from_pv
        have = stock["grid"][0] + stock["pv"][0]
        if dis > 0:
            sold = min(dis, s["exp"] * s["h"])       # Batteriestrom, der ins Netz ging, bringt nur die Einspeisung
            value = ((dis - sold) * price + sold * feed_ct) * inv / dis
            day["dis"] += dis * inv
            day["dis_ct"] += dis * value
            if have > 0:
                take = min(1.0, dis / have)
                for kind, box in stock.items():
                    kwh, ct = box[0] * take, box[1] * take
                    day[kind] += kwh * value - ct
                    box[0] -= kwh
                    box[1] -= ct
                have = stock["grid"][0] + stock["pv"][0]
        # Der Ladestand begrenzt das Lager. Was rechnerisch zu viel ist, ging verloren; sein Einkaufswert bleibt stehen.
        # Nicht während des Ladens: der gemittelte Ladestand hinkt dann hinterher. 15 % Spielraum für die Größenangabe.
        if capacity and s.get("soc") is not None and s["chg"] < 0.05:
            top = s["soc"] / 100 * capacity * 1.15
            if have > top > 0:
                for box in stock.values():
                    box[0] *= top / have
    return [{"day": k, "grid": round(v["grid"] / 100, 3), "pv": round(v["pv"] / 100, 3), "chg_grid": round(v["chg_grid"], 2), "chg_pv": round(v["chg_pv"], 2),
             "chg_ct": round(v["chg_ct"] / v["chg_grid"], 2) if v["chg_grid"] > 0.2 else None,
             "dis": round(v["dis"], 2), "dis_ct": round(v["dis_ct"] / v["dis"], 2) if v["dis"] > 0.2 else None} for k, v in sorted(days.items())]


def by_month(days: list[dict]) -> list[dict]:
    out: dict[str, dict] = {}
    for d in days:
        m = out.setdefault(d["day"][:7], {"month": d["day"][:7], "grid": 0.0, "pv": 0.0, "chg_grid": 0.0, "dis": 0.0, "_c": 0.0, "_d": 0.0})
        for k in ("grid", "pv", "chg_grid", "dis"):
            m[k] += d[k]
        m["_c"] += (d["chg_ct"] or 0) * d["chg_grid"]
        m["_d"] += (d["dis_ct"] or 0) * d["dis"]
    return [{"month": m["month"], **{k: round(m[k], 2) for k in ("grid", "pv", "chg_grid", "dis")},
             "chg_ct": round(m["_c"] / m["chg_grid"], 1) if m["chg_grid"] > 0.2 else None,
             "dis_ct": round(m["_d"] / m["dis"], 1) if m["dis"] > 0.2 else None} for m in out.values()]


# --- Ladeprotokoll ----------------------------------------------------------------------------

def sessions(slots: list[dict], feed_ct: float) -> list[dict]:
    """Ladungen des Autos. Pausen (z. B. teure Stunden) gehören dazu, solange der Sitzungszähler der Wallbox nicht zurückspringt."""
    out: list[dict] = []
    cur: dict | None = None
    price = low = None      # low: kleinster Sitzungszähler seit dem letzten Laden
    for s in slots:
        price = s.get("price", price)
        if s.get("session") is not None:
            low = s["session"] if low is None else min(low, s["session"])
        if s["wb"] < WB_ON_KW:
            continue
        gap = s["t"] - cur["end"] if cur else None
        if cur:
            if cur["_ses"] is not None and low is not None:
                # Verhältnis statt fester kWh: manche Wallbox-Zähler melden in falscher Größenordnung
                new = gap > 0 and (low < cur["_ses"] * 0.9 or gap > SESSION_MAX_GAP_S)
            else:
                new = gap > SESSION_GAP_S
        if cur is None or new:
            cur = {"start": s["t"], "end": s["t"], "kwh": 0.0, "pv": 0.0, "ct": 0.0, "priced": 0.0, "_ses": None}
            out.append(cur)
        kwh = s["wb"] * s["h"]
        # Sonnenstrom fürs Auto: was das übrige Haus nicht selbst braucht
        pv = min(kwh, max(0.0, s["pv"] - max(0.0, s["house"] - s["wb"])) * s["h"])
        cur["end"] = int(s["t"] + s["h"] * HOUR)
        cur["kwh"] += kwh
        cur["pv"] += pv
        if price is not None:
            cur["ct"] += (kwh - pv) * price + pv * feed_ct
            cur["priced"] += kwh
        if s.get("session") is not None:
            # Höchststand merken: Wird im selben Abschnitt abgesteckt, steht der Zähler am Ende schon wieder auf null
            cur["_ses"], low = max(cur["_ses"] or 0.0, s["session"]), s["session"]
    res = []
    for c in out:
        if c["kwh"] < MIN_SESSION_KWH:
            continue
        ok = c["priced"] > 0.9 * c["kwh"]
        res.append({"start": c["start"], "end": c["end"], "kwh": round(c["kwh"], 2), "pv_pct": round(c["pv"] / c["kwh"] * 100),
                    "cost": round(c["ct"] / 100, 2) if ok else None, "ct": round(c["ct"] / c["priced"], 1) if ok else None})
    return res


def charge_months(rows: list[dict], tz) -> list[dict]:
    out: dict[str, dict] = {}
    for r in rows:
        key = datetime.fromtimestamp(r["start"], tz).strftime("%Y-%m")
        m = out.setdefault(key, {"month": key, "n": 0, "kwh": 0.0, "cost": 0.0, "pv": 0.0, "_k": 0.0})
        m["n"] += 1
        m["kwh"] += r["kwh"]
        m["pv"] += r["kwh"] * r["pv_pct"] / 100
        if r["cost"] is not None:
            m["cost"] += r["cost"]
            m["_k"] += r["kwh"]
    return [{"month": m["month"], "n": m["n"], "kwh": round(m["kwh"], 1), "cost": round(m["cost"], 2), "pv_pct": round(m["pv"] / m["kwh"] * 100),
             "ct": round(m["cost"] / m["_k"] * 100, 1) if m["_k"] else None} for m in out.values()]


def per_100km(rows: list[dict], odo: list[tuple[int, float]]) -> dict:
    """Stromkosten je 100 km aus dem Kilometerstand [(Zeit, km)]. Gerechnet wird nur bis zur letzten Änderung des Stands,
    denn danach fehlen die gefahrenen Kilometer."""
    pts = [p for i, p in enumerate(odo) if i == 0 or p[1] > odo[i - 1][1]]
    if len(pts) < 2:
        return {"state": "wait", "km": 0}
    (t0, k0), (t1, k1) = pts[0], pts[-1]
    km = k1 - k0
    if km < MIN_KM or t1 - t0 < MIN_KM_DAYS * 86400:
        return {"state": "wait", "km": round(km), "until": t1}
    part = [r for r in rows if t0 <= r["start"] <= t1 and r["cost"] is not None]
    kwh = sum(r["kwh"] for r in part)
    if not kwh:
        return {"state": "wait", "km": round(km), "until": t1}
    return {"state": "ok", "km": round(km), "since": t0, "until": t1, "cost": round(sum(r["cost"] for r in part) / km * 100, 2), "kwh": round(kwh / km * 100, 1)}


async def odometer(ha: HAClient, cfg: dict, start: int) -> list[tuple[int, float]] | None:
    """Tageswerte des Kilometerstands, None ohne eingestellte Entität."""
    ids = [i for i in _ids(cfg["entities"].get("car_odometer")) if i.startswith("sensor.")][:1]
    if not ids:
        return None
    raw = await ha.command({"type": "recorder/statistics_during_period", "start_time": datetime.fromtimestamp(start).astimezone().isoformat(),
                            "statistic_ids": ids, "period": "day", "types": ["state", "mean"]}, timeout=30) or {}
    out = []
    for row in raw.get(ids[0]) or []:
        v = row.get("state") if row.get("state") is not None else row.get("mean")
        if isinstance(v, (int, float)) and v > 0:
            out.append((_epoch(row.get("start")) + 86400, float(v)))   # Stand am Ende des Tages
    return out


# --- Für die Oberfläche -----------------------------------------------------------------------

reader = Reader()


async def load(ha: HAClient, cfg: dict) -> tuple[list[dict], object]:
    if not any(_ids(cfg["entities"].get(v)) for v in ("pv_power", "grid_import_power")):
        raise LogError(404, "Keine Leistungssensoren eingestellt")
    tz = await _timezone(ha)
    try:
        return await reader.slots(ha, cfg, tz), tz
    except Exception as exc:  # noqa: BLE001
        raise LogError(502, f"Statistik von Home Assistant nicht lesbar: {exc}") from exc


async def charges(ha: HAClient, cfg: dict) -> dict:
    if not _ids(cfg["entities"].get("wallbox_power")):
        raise LogError(404, "Keine Wallbox eingestellt")
    slots, tz = await load(ha, cfg)
    rows = sessions(slots, cfg["battery_plan"]["feed_in_ct"])
    try:
        odo = await odometer(ha, cfg, int(time.time()) - 365 * 86400)
    except Exception:  # noqa: BLE001 - ohne Kilometerstand bleibt nur diese eine Kennzahl leer
        odo = []
    now = datetime.now(tz)
    return {"sessions": rows[::-1][:200], "months": charge_months(rows, tz), "month": now.strftime("%Y-%m"),
            "km": None if odo is None else per_100km(rows, odo), "rough_before": int((now - timedelta(days=FINE_DAYS)).timestamp())}
