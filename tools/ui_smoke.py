"""Oberflächentest: klickt mit einem echten Browser die wichtigsten Seiten durch, gegen das nachgebaute Home Assistant.

Läuft bei jedem Pull Request (.github/workflows/ui-test.yml) und lokal:
    pip install playwright && python -m playwright install chromium
    python tools/ui_smoke.py               (BED_CHROME=/pfad/zu/chrome nutzt einen vorhandenen Browser)

Geprüft wird je Seite: keine JavaScript-Fehler, das erwartete Element ist da. Dazu Abläufe, die schon einmal
kaputt waren: Bearbeiten und Speichern (auch der Raum-Badges), eigene Ansicht mit eigener Karte, Klingel-Popup,
die Seiten auf dem Smartphone. Ergebnis: Liste der Fehler, Rückgabewert 1 bei Fehlern.
"""
from __future__ import annotations

import asyncio
import re
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from contextlib import contextmanager
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent
HA_PORT = int(os.environ.get("BED_SMOKE_PORT", 18123))
APP_PORT = HA_PORT + 1
# Adresse eines Moduls der laufenden Oberfläche: nur mit demselben Pfad ist es dieselbe Instanz
MOD = "new URL('%s', [...document.scripts].find((s) => s.type === 'module' && s.src).src).href"
BASE = f"http://127.0.0.1:{APP_PORT}/"
NO_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))
# Meldungen, die in der Testumgebung normal sind (Kartenkacheln aus dem Netz, absichtlich fehlende Standbilder)
IGNORE = ("Failed to load resource", "accounts.google", "tile", "net::ERR")

failures: list[str] = []
SHOTS = os.path.join(tempfile.gettempdir(), "ui-smoke")


def check(ok: bool, what: str) -> None:
    print(("  ok   " if ok else "  FEHLER ") + what, flush=True)
    if not ok:
        failures.append(what)


def http(path: str, data: dict | None = None, method: str = "GET", base: str = BASE) -> dict:
    req = urllib.request.Request(base + path, method=method, data=json.dumps(data).encode() if data is not None else None,
                                 headers={"Content-Type": "application/json"})
    with NO_PROXY.open(req, timeout=10) as r:
        return json.loads(r.read() or b"{}")


def wait_up(url: str, secs: float = 30) -> None:
    end = time.time() + secs
    while time.time() < end:
        try:
            NO_PROXY.open(url, timeout=2)
            return
        except Exception:  # noqa: BLE001
            time.sleep(0.3)
    raise SystemExit(f"{url} startet nicht")


async def page_ok(pg, errs: list, hash_: str, selector: str, name: str, wait: float = 0.8) -> None:
    before = len(errs)
    await pg.goto(BASE + hash_) if not pg.url.startswith(BASE) else await pg.evaluate(f"location.hash = {json.dumps(hash_)}")
    try:
        await pg.wait_for_selector(selector, timeout=8000)
        found = True
    except Exception:  # noqa: BLE001
        found = False
    await asyncio.sleep(wait)
    check(found, f"{name}: {selector} sichtbar")
    check(len(errs) == before, f"{name}: keine JavaScript-Fehler" + (f" ({errs[before:]})" if len(errs) > before else ""))
    if not found or len(errs) > before:
        # Bildschirmfoto für die Fehlersuche; GitHub Actions lädt den Ordner bei Fehlern hoch
        os.makedirs(SHOTS, exist_ok=True)
        await pg.screenshot(path=os.path.join(SHOTS, re.sub(r"[^a-z0-9]+", "-", name.lower()) + ".png"))


async def long_press(pg, selector: str) -> None:
    box = await pg.locator(selector).first.bounding_box()
    await pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + 20)
    await pg.mouse.down()
    await asyncio.sleep(0.8)
    await pg.mouse.up()
    await asyncio.sleep(0.3)


async def tablet(browser, watch, errs: list):
    """Tablet-Seite öffnen und warten, bis die Startseite mit echten Daten steht."""
    pg = await browser.new_page(viewport={"width": 1472, "height": 864}, reduced_motion="reduce")
    watch(pg)
    await pg.goto(BASE + "#/start")
    await pg.wait_for_selector("[data-egrid]", timeout=15000)
    # warten, bis die echten Daten da sind (vorher zeigt die Startseite Beispieldaten)
    for _ in range(60):
        if not await pg.locator(".st-demo").count():
            break
        await asyncio.sleep(0.25)
    await page_ok(pg, errs, "#/start", "[data-egrid='start'] [data-rowbar]", "Start")
    return pg


async def teil_energie(browser, watch, errs: list) -> None:
    pg = await tablet(browser, watch, errs)
    # Eine Karte mit allen Standorten; wer am selben Ort ist, bekommt trotzdem einen eigenen sichtbaren Punkt
    spread = """(sel) => { const r = [...document.querySelectorAll(sel + ' .st-pin')].map((e) => e.getBoundingClientRect());
      return r.length === 3 && r.every((a, i) => r.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) > a.width * 0.9)); }"""
    check(await pg.evaluate(spread, ".st-mapmini"), "Startkarte: drei Punkte nebeneinander")
    await pg.click(".st-map .st-maplink")
    await pg.wait_for_selector("[data-map='full'] .st-pin")
    await asyncio.sleep(0.8)
    check(pg.url.endswith("#/karte/alle") and await pg.evaluate(spread, "[data-map='full']"), "Große Karte zeigt alle")
    await pg.click(".st-kc >> text=Jonas")
    await asyncio.sleep(0.8)
    check(await pg.locator(".st-pin.big").count() == 1, "Große Karte: einzelne Person gewählt")
    await page_ok(pg, errs, "#/start", ".st-mapmini .st-pin", "Start nach Karte")
    for tab, sel in (("jetzt", "[data-egrid='uebersicht']"), ("planen", "[data-egrid='e-plan'] .pl-card"), ("batterie", "[data-card='fahrplan'] .bt-b"), ("laden", "[data-card='liste'] tbody tr"), ("statistik", "[data-egrid='e-stat']"), ("steuerung", "[data-card='schritte'] .bt-b")):
        await page_ok(pg, errs, "#/uebersicht", "[data-act='etab:jetzt']", f"Energie {tab}")
        await pg.click(f"[data-act='etab:{tab}']")
        await asyncio.sleep(1.2)
        check(await pg.locator(sel).count() > 0, f"Energie {tab}: {sel}")
        if tab == "statistik":
            check(await pg.locator("[data-card='prognose'] .es-prog").count() > 0, "Energie statistik: Hochrechnung")
        if tab == "jetzt":
            check(await pg.locator("[data-card='preis'] .pr-now").count() > 0, "Energie jetzt: aktueller Preis im Diagramm")
    await pg.evaluate("""fetch('api/settings', {method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({entities: {
        pv_irradiance: 'sensor.wetter_einstrahlung', pv_temperature: 'sensor.wetter_aussen', pv_precipitation: 'sensor.wetter_niederschlag'}})})""")
    await pg.click("[data-act='etab:planen']")
    await asyncio.sleep(4)
    check("gelernt aus" in await pg.inner_text("[data-card='hinweise']"), "Solarprognose: aus dem Wetter gelernt")
    check("Schnee auf den Modulen erwartet" in await pg.inner_text("[data-card='hinweise']"), "Solarprognose: Schnee angekündigt")
    await pg.click("[data-act^='pvadj:']")
    await asyncio.sleep(3.5)
    check(await pg.locator("[data-act='pvadj:1']").count() == 1, "Solarprognose: ausgeschaltet")
    # Einfache Steuerung und "Weitere Einstellungen"
    await pg.click("[data-act='etab:steuerung']")
    await pg.click(".ein-b[data-val='Nicht entladen']")
    await asyncio.sleep(1.5)
    check(await pg.locator(".ein-b[data-val='Nicht entladen'][aria-checked='true']").count() == 1, "Batterie: nicht entladen")
    await pg.click(".ein-b[data-val='Jetzt laden']")
    await pg.click("[data-act='ctl:confirm']")
    await asyncio.sleep(1.5)
    check(await pg.locator(".ein-b[data-val='Jetzt laden'][aria-checked='true']").count() == 1, "Batterie: jetzt laden nach Rückfrage")
    await pg.click("[data-act='mehr:e']")
    await asyncio.sleep(0.4)
    check(await pg.locator("[data-card='lastmanagement'] [data-act='ctl:toggle']").count() == 1, "Energie: weitere Einstellungen")
    # Zahlen gelten ohne "Setzen": zwei Tipps, ein Befehl mit dem letzten Wert
    sent: list = []
    pg.on("request", lambda r: sent.append(r.post_data_json) if r.url.endswith("api/control") else None)
    plus = pg.locator("[data-act='ctl:step'][data-id='input_number.lastmanagement_min_preisspread'][data-dir='1']")
    await plus.click()
    await plus.click()
    await asyncio.sleep(0.3)
    check(await pg.locator("[data-act='ctl:apply']").count() == 0 and not sent, "Regler: kein Setzen-Knopf")
    await asyncio.sleep(1.5)
    val = next(c["state"] for c in http("api/state")["energy_ctl"].values() if c["id"] == "input_number.lastmanagement_min_preisspread")
    check(len(sent) == 1 and float(val) == sent[0]["value"], f"Regler: von allein übernommen ({sent}, {val})")
    # Mehr Leistung am Hausanschluss nur nach Rückfrage; Abbrechen stellt den alten Wert wieder her
    await pg.click("[data-act='ctl:step'][data-id='input_number.lastmanagement_hausanschluss_limit'][data-dir='1']")
    await pg.click("[data-act='ctl:cancel']", timeout=4000)
    await asyncio.sleep(0.5)
    check(len(sent) == 1, "Hausanschluss: Abbrechen ändert nichts")
    await pg.click("[data-act='mehr:e']")


async def teil_auto(browser, watch, errs: list) -> None:
    """Auto, Wärmepumpe, Einstellungen und die Einbettung in Home Assistant."""
    pg = await tablet(browser, watch, errs)
    await page_ok(pg, errs, "#/auto", "[data-egrid='auto']", "Auto")
    for val in ("aus", "sofort", "auto"):
        await pg.click(f"[data-act='wb:wahl'][data-val='{val}']")
        await asyncio.sleep(3)
        check(await pg.locator(f"[data-act='wb:wahl'][data-val='{val}'][aria-checked='true']").count() == 1, f"Auto laden: {val}")
    check(await pg.locator(".ein-l").count() == 1, "Auto: Satz zur Lage")
    await pg.click("[data-act='hilfe:car-target_soc']")
    await asyncio.sleep(0.4)
    check(await pg.locator(".hlp-d").count() == 1, "Hilfe öffnet sich")
    await pg.keyboard.press("Escape")
    await asyncio.sleep(0.4)
    check(await pg.locator(".hlp-d").count() == 0, "Hilfe schließt mit Escape")
    await pg.click("[data-act='mehr:auto']")
    await asyncio.sleep(0.4)
    check(await pg.locator("[data-act='wb:step']").count() >= 8, "Auto: weitere Einstellungen")
    # Eigene Anordnung: feste Höhen je Element, dort darf nichts abgeschnitten sein
    await pg.evaluate(f"import({MOD % 'inner.js'}).then((m) => m.setCustomInner({{ 'auto.laden': m.innerInfo('auto.laden').def }}))")
    await pg.click("[data-act='mehr:auto']")
    await pg.click("[data-act='mehr:auto']")
    await asyncio.sleep(0.5)
    parts = pg.locator("[data-card='laden'] [data-part]")
    check(await parts.count() == 11, "Auto: eigene Anordnung")
    cut = await parts.evaluate_all("""(els) => els.flatMap((p) => { const r = p.getBoundingClientRect();
      return [...p.querySelectorAll('*')].filter((c) => { const q = c.getBoundingClientRect(); return q.bottom > r.bottom + 1 || q.right > r.right + 1; }).map((c) => p.dataset.part + ': ' + c.textContent.slice(0, 30)); })""")
    check(not cut, f"Auto: nichts abgeschnitten {cut}")
    await pg.evaluate(f"import({MOD % 'inner.js'}).then((m) => m.setCustomInner({{}}))")
    await pg.click("[data-act='mehr:auto']")
    await page_ok(pg, errs, "#/waermepumpe", "[data-act^='wptab:']", "Wärmepumpe")
    for tab in ("live", "stat", "ww", "einfach"):
        await pg.click(f"[data-act='wptab:{'ctl' if tab == 'einfach' else tab}']")
        await asyncio.sleep(0.6)
        check(await pg.locator(f"[data-egrid='wp-{tab}']").count() > 0, f"Wärmepumpe {tab}")
    for tab, key, grid in (("ctl", "wp", "wp-ctl"), ("ww", "ww", "wp-modi")):
        await pg.click(f"[data-act='wptab:{tab}']")
        await pg.click(f"[data-act='mehr:{key}']")
        await asyncio.sleep(0.4)
        check(await pg.locator(f"[data-egrid='{grid}']").count() > 0, f"Wärmepumpe: weitere Einstellungen {tab}")
        await pg.click(f"[data-act='mehr:{key}']")
    await page_ok(pg, errs, "#/einstellungen", "[data-act='settab:themes']", "Einstellungen")
    for tab, sel in (("geraet", "[data-devt='swipe']"), ("preis", "[data-po='colors']"), ("hinweise", "[data-rma='add']"), ("layout", "[data-bk='export']"), ("themes", "[data-act^='theme:']")):
        await pg.click(f"[data-act='settab:{tab}']")
        await asyncio.sleep(0.4)
        check(await pg.locator(sel).count() > 0, f"Einstellungen {tab}: {sel}")
    await pg.click("[data-act='settab:hinweise']")
    await asyncio.sleep(0.4)
    await pg.click("[data-hns='price']")
    await pg.select_option("[data-hn='ride_temp']", "5")
    await asyncio.sleep(3.5)      # danach muss der Stand vom Server kommen, nicht mehr der getippte
    check(await pg.get_attribute("[data-hns='price']", "aria-checked") == "false", "Hinweise: Strompreis ausgeschaltet")
    check(await pg.input_value("[data-hn='ride_temp']") == "5", "Hinweise: Temperatur gespeichert")
    await pg.click("[data-hns='price']")
    await asyncio.sleep(0.4)
    await pg.close()

    # --- Eingebettet in Home Assistant: Vollbild und Menüsymbol ---
    print("Vollbild", flush=True)
    ha = await browser.new_page(viewport={"width": 1280, "height": 800}, has_touch=True, is_mobile=True, reduced_motion="reduce")
    watch(ha)
    # Nachbau der umgebenden Seite: merkt sich die Nachrichten und antwortet wie Home Assistant
    await ha.route("**/rahmen", lambda r: r.fulfill(content_type="text/html", body="""<body style="margin:0"><script>
        window.msgs = []; addEventListener('message', (e) => { msgs.push(e.data.type.split('/')[1] + (e.data.kioskMode ? ':kiosk' : ''));
        if (e.data.type.endsWith('/subscribe-properties')) e.source.postMessage({ type: 'home-assistant/properties' }, '*'); });
        </script><iframe src="./" style="border:0;width:1280px;height:800px"></iframe></body>"""))
    await ha.goto(BASE + "rahmen")
    fr = ha.frame_locator("iframe")
    last = "window.msgs[window.msgs.length - 1]"
    await fr.locator(".st-top [data-hamenu]").click(timeout=15000)
    await asyncio.sleep(0.4)      # Nachrichten zwischen Fenstern kommen verzögert an
    check(await ha.evaluate("window.msgs[0]") == "subscribe-properties:kiosk", "Vollbild: auf dem Tablet von selbst an")
    check(await ha.evaluate(last) == "toggle-menu", "Vollbild: Menüsymbol öffnet die Seitenleiste")
    await fr.locator(".st-top a[href='#/einstellungen']").click()
    await asyncio.sleep(0.4)
    check(await fr.locator("#top [data-hamenu]").count() == 1, "Vollbild: Menüsymbol auf den anderen Seiten")
    await fr.locator("[data-act='settab:geraet']").click()
    await fr.locator("[data-devt='full']").click()
    await asyncio.sleep(0.4)
    check(await ha.evaluate(last) == "unsubscribe-properties", "Vollbild: ausschalten")
    check(await fr.locator("[data-hamenu]").count() == 0, "Vollbild aus: kein Menüsymbol")
    await fr.locator("[data-devt='full']").click()
    await asyncio.sleep(0.4)
    check(await ha.evaluate(last) == "subscribe-properties:kiosk", "Vollbild: wieder einschalten")
    if os.environ.get("BED_SHOT"):
        await ha.screenshot(path=os.environ["BED_SHOT"] + "-einst.png")
        await fr.locator("#top a[href='#/start']").click()
        await asyncio.sleep(1)
        await ha.screenshot(path=os.environ["BED_SHOT"] + "-start.png")
    await ha.close()


async def teil_start(browser, watch, errs: list) -> None:
    """Startseite, Raumleiste, Kameras und Alarmanlage."""
    pg = await tablet(browser, watch, errs)
    # Ohne Hauptmenü: Energiefluss der Startseite führt zu den Seiten, „Start“ zurück
    await page_ok(pg, errs, "#/start", "[data-card='fluss'] [data-fn='wp']", "Startseite ohne Menü")
    check(await pg.locator("#top nav").count() == 0, "Startseite: kein Hauptmenü")
    for fn, ziel in (("wp", "#/waermepumpe"), ("auto", "#/auto"), ("bat", "#/uebersicht"), ("haus", "#/uebersicht")):
        await pg.locator(f"[data-card='fluss'] [data-fn='{fn}']").last.click()
        await asyncio.sleep(0.5)
        check(await pg.evaluate("location.hash") == ziel, f"Energiefluss {fn} öffnet {ziel}")
        await pg.click("#top a[href='#/start']")
        await asyncio.sleep(0.5)
    await pg.click(".st-top a[href='#/einstellungen']")
    await asyncio.sleep(0.4)
    await pg.click("[data-act='settab:geraet']")
    await asyncio.sleep(0.4)
    for soll in (1, 0):
        await pg.click("[data-devt='menu']")
        await asyncio.sleep(0.4)
        check(await pg.locator("#top nav").count() == soll, f"Hauptmenü {'ein' if soll else 'aus'}")
    # Räume auf der Startseite: zwei Reihen und zurück
    for reihen in (2, 1):
        await pg.select_option("[data-dev='rows']", str(reihen))
        await asyncio.sleep(0.4)
        await pg.click("#top a[href='#/start']")
        await asyncio.sleep(0.6)
        check(await pg.locator(".st-line").count() == (2 if reihen == 2 else 0), f"Räume: {reihen} Reihe(n)")
        if reihen == 2:
            check(await pg.evaluate("""() => { const b = document.querySelector('.st-bar.two').getBoundingClientRect();
                return [...document.querySelectorAll('.st-line .st-b')].every((x) => { const r = x.getBoundingClientRect();
                    return r.height >= 24 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1; }); }"""), "Räume: beide Reihen ganz sichtbar")
            # Viele Räume: Schrift und Abstände schrumpfen, bis alles ohne Wischen passt
            viele = await pg.evaluate("""async () => {
                const m = await import(new URL('start.js', [...document.scripts].find((s) => s.type === 'module' && s.src).src).href);
                const wrap = document.querySelector('.st-rowwrap.two'), box = document.createElement('div');
                box.style.cssText = 'position:absolute;left:80px;top:250px;width:1060px;height:92px;display:flex;z-index:99;background:#000';
                box.id = 'probe'; box.append(wrap.cloneNode(true));
                const bar = box.querySelector('[data-rowbar]'); delete bar.dataset.init;
                const proto = bar.querySelector('.st-b');
                const rows = [['Wohnen', 'Schlafen', 'Kind', 'Küche', 'Büro', 'Flur', 'Masterbad', 'Gäste Bad', 'Ankleide', 'Garage', 'Basteln'],
                              ['HWR', 'Vorgarten', 'Garten', 'Kameras', 'Wetter', 'Energie', 'Anwesend']];
                bar.querySelectorAll('.st-line').forEach((l, i) => l.replaceChildren(...rows[i].map((n) => { const b = proto.cloneNode(true); b.lastChild.textContent = n; return b; })));
                wrap.closest('#stage, body').append(box);
                m.syncRoomBars(box);
                await new Promise((r) => setTimeout(r, 300));
                // Eigene Anordnung: nicht ganz gerade ausgerichtet, Alarmanlage in der zweiten Zeile
                const L = ['a', 'b', 'c', 'e-alarm'].map((id) => ({ id, name: id }));
                const O = [{ id: 'b', x: 5, y: 1, h: 10 }, { id: 'a', x: 1, y: 2, h: 10 }, { id: 'c', x: 1, y: 11, h: 10 }, { id: 'e-alarm', x: 9, y: 12, h: 10 }];
                const zeilen = m.twoRows(L, O).map((l) => l.map((r) => r.id).join(',')).join('|');
                return { zeilen, passt: bar.scrollWidth <= bar.clientWidth + 1, k: Number(bar.style.getPropertyValue('--k')) };
            }""")
            print("  18 Räume:", viele, flush=True)
            check(viele["zeilen"] == "a,b|c,e-alarm", "Räume: eigene Anordnung in zwei Zeilen bleibt")
            check(viele["passt"], "Räume: 18 Badges in zwei Reihen ohne Wischen")
            if os.environ.get("BED_SHOT"):
                await pg.screenshot(path=os.environ["BED_SHOT"] + "-reihen.png")
            await pg.evaluate("document.getElementById('probe')?.remove()")
        await pg.click(".st-top a[href='#/einstellungen']")
        await asyncio.sleep(0.4)
    await page_ok(pg, errs, "#/kameras", ".cam-pair", "Kameras")
    # Kameraseite bearbeiten: wie auf Android kommt nach langem Drücken kein Klick, der erste Tipp auf „Bearbeiten“ muss trotzdem zählen
    anzahl = await pg.locator("[data-egrid='kameras'] .cam-card").count()
    zweite = await pg.locator(".cam-pair").nth(1).get_attribute("data-ent")
    await pg.evaluate("""async () => { const el = document.querySelector('.cam-card .cam-h'), r = el.getBoundingClientRect();
        const ev = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, isPrimary: true, pointerType: 'touch', clientX: r.x + 40, clientY: r.y + 8 }));
        ev('pointerdown'); await new Promise((f) => setTimeout(f, 1000)); ev('pointerup'); }""")
    await asyncio.sleep(0.3)
    await pg.click(".em-pen")
    await asyncio.sleep(0.4)
    check(await pg.locator(".em-bar").count() == 1, "Kameras: Bearbeiten nach dem ersten Tipp")
    await pg.locator("[data-em='hide']").first.click()
    await asyncio.sleep(0.4)
    check(await pg.locator(".cam-pair").first.get_attribute("data-ent") == zweite, "Kameras: nach dem Ausblenden rückt das richtige Bild nach")
    if anzahl > 1:
        await pg.click("[data-em='done']")
        await asyncio.sleep(1)
        check(await pg.locator(".em-bar").count() == 0 and await pg.locator(".cam-card").count() == anzahl - 1, "Kameras: eine ausgeblendet und gespeichert")
        check("1 ausgeblendet" in await pg.inner_text("#top"), "Kameras: Hinweis auf ausgeblendete")
        http("api/settings", {"display": {"layout": {"tablet": {"kameras": []}}}}, "PUT")
    # Langsamer Tipp ohne Klick vom Browser
    await pg.evaluate("location.hash = '#/start'")
    await asyncio.sleep(0.6)
    await pg.evaluate("""async () => { const el = document.querySelector('.st-top a[href="#/einstellungen"]');
        const ev = (t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, isPrimary: true, pointerType: 'touch', clientX: 1, clientY: 1 }));
        ev('pointerdown'); await new Promise((f) => setTimeout(f, 550)); ev('pointerup'); }""")
    await asyncio.sleep(0.5)
    check(pg.url.endswith("#/einstellungen"), "Langsamer Tipp zählt auch")
    check(await pg.evaluate("fetch('api/state').then(r => r.json()).then(s => !!s.home.alarm)"), "Alarmanlage in den Daten")
    await page_ok(pg, errs, "#/alarm", "[data-card='melder'] .st-t", "Alarm")

    async def pin(code: str) -> None:
        for d in code:
            await pg.click(f"[data-act='al:key'][data-val='{d}']")
        await asyncio.sleep(0.6)

    check(await pg.locator("[data-act='al:set']").count() == 0, "Alarm: bei Automatik kein zweiter Einschalter")
    await pg.click("[data-card='status'] [data-act='ctl:toggle']")
    await asyncio.sleep(1.8)
    check(await pg.locator("[data-card='status'] [data-act='ctl:toggle'][aria-checked='false']").count() == 1, "Alarm: Automatik aus")
    await pg.click("[data-act='al:set'][data-val='Wird scharf']")
    await asyncio.sleep(1.8)
    check("Geht gleich an" in await pg.inner_text("[data-card='status']"), "Alarm: von Hand einschalten")
    await pg.click("[data-act='al:view']")
    await asyncio.sleep(0.4)
    check(await pg.locator("[data-card='nacht'] [data-act='al:time']").count() == 0, "Alarm: Uhrzeiten nur mit Nachtschalter")
    nacht = pg.locator("[data-card='nacht'] [data-act='ctl:toggle']")
    await nacht.click()
    await asyncio.sleep(0.1)
    check(await nacht.get_attribute("aria-checked") == "true", "Schalter springt sofort um")
    await asyncio.sleep(0.4)
    check(await pg.locator("[data-card='nacht'] [data-act='al:time']").count() == 4, "Alarm: Einstellungen hinter dem Zahnrad")
    await pg.click("[data-act='al:pin'][data-val='toggle']")
    await pin("1357")
    await pin("1357")
    await asyncio.sleep(1.2)
    check(await pg.locator("[data-act='al:pin'][aria-checked='true']").count() == 1, "Alarm-PIN: festgelegt und an")
    await pg.click("[data-act='al:view']")
    await asyncio.sleep(0.4)
    await pg.click("[data-act='al:set'][data-val='Anwesend']")
    await pin("0000")
    check("Falsche PIN" in await pg.inner_text(".al-pin"), "Alarm-PIN: falsche Eingabe abgelehnt")
    await pin("1357")
    await asyncio.sleep(1.5)
    check(await pg.locator(".al-pin").count() == 0 and await pg.locator("[data-act='al:set'][data-val='Wird scharf']").count() == 1, "Alarm-PIN: ausschalten mit PIN")


async def teil_bearbeiten(browser, watch, errs: list) -> None:
    """Räume, Listen, Bearbeiten, eigene Ansichten, Klingel und Smartphone."""
    pg = await tablet(browser, watch, errs)
    room = await pg.evaluate("(() => { const a = document.querySelector('a[href^=\"#/raum/\"]'); return a ? a.getAttribute('href') : '#/raum/kueche'; })()")
    await page_ok(pg, errs, room, "[data-egrid^='raum-']", "Raumseite")
    await page_ok(pg, errs, "#/liste/lichter", "[data-egrid='liste-lichter']", "Liste Lichter")
    await page_ok(pg, errs, "#/kalender", "[data-egrid='kalender']", "Kalender")
    await page_ok(pg, errs, "#/wetter", "[data-egrid='wetter'] .wx-day", "Wetter")
    check(await pg.locator("a[href='#/start']:visible").count() == 1, "Tablet: nur ein Knopf zur Startseite")
    check("Wetter" in await pg.inner_text("#top") and await pg.locator(".st-lhead").count() == 0, "Tablet: Titel in der Kopfleiste")
    check(await pg.locator(".wx-q").count() == 2, "Wetter: zwei Quellen, derselbe Dienst zählt einmal")
    check("hPa" in await pg.inner_text("[data-card='druck']") and await pg.locator("[data-card='druck'] polyline").count() == 2, "Wetter: Luftdruck mit Verlauf und Vorhersage")
    check(await pg.locator(".wx-day").count() == 7, "Wetter: sieben Tage")
    await pg.select_option("[data-wxsensor]", "sensor.garten_temperatur")
    await asyncio.sleep(3)
    check(await pg.input_value("[data-wxsensor]") == "sensor.garten_temperatur", "Wetter: Außensensor gewählt")
    await page_ok(pg, errs, "#/liste/lichter", "#top [data-do='alloff']", "Alle ausschalten in der Kopfleiste")
    await pg.click("#top [data-do='alloff']")
    await asyncio.sleep(1.5)
    check(await pg.locator("#top [data-do='alloff'][disabled]").count() == 1, "Alle ausschalten wirkt aus der Kopfleiste")
    await page_ok(pg, errs, "#/ruhe", ".rh-page [data-egrid='ruhe']", "Ruhemodus-Vorschau")
    check(await pg.locator(".rh-n > svg").count() >= 3, "Ruhemodus: Symbole vor den Werten")
    await pg.click("[data-rh='edit']")
    await asyncio.sleep(0.4)
    await pg.click("[data-em='tray']")
    await asyncio.sleep(0.4)
    await pg.click("[data-em='add'][data-v='hinweise']")
    await asyncio.sleep(0.6)
    check(await pg.locator("[data-card='hinweise'] .rh-h").count() >= 2, "Ruhemodus: Hinweisliste")
    await pg.click("[data-em='add'][data-v='fenster']")
    await asyncio.sleep(0.6)
    check(await pg.locator("[data-card='fenster'] .rh-when").count() >= 2, "Ruhemodus: günstige Zeitfenster hinzugefügt")
    await pg.click("[data-em='add'][data-v='monat']")
    await asyncio.sleep(0.6)
    check("€" in await pg.locator("[data-card='monat'] .rh-n").inner_text() and "–" not in await pg.locator("[data-card='monat'] .rh-n").inner_text(), "Ruhemodus: Kosten im Monat hinzugefügt")

    # Bearbeiten: Startseite, Inhalt der Raum-Badges anordnen und speichern (war schon einmal kaputt)
    await page_ok(pg, errs, "#/start", "[data-card='uhr']", "Start für Bearbeiten")
    await long_press(pg, "[data-card='uhr']")
    check(await pg.locator(".em-pen").count() == 1, "Langes Drücken zeigt Bearbeiten")
    await pg.click(".em-pen")
    await asyncio.sleep(0.4)
    check(await pg.locator(".em-bar").count() == 1, "Bearbeitungsleiste")
    await pg.click("[data-em='inner'][data-v='start.raeume']")
    await asyncio.sleep(0.4)
    parts = await pg.locator("[data-emp]").count()
    check(parts > 0, f"Raum-Badges anordnen ({parts} Elemente)")
    # die ersten zwei Badges tauschen (über dem anderen halten), damit wirklich gespeichert wird
    a = await pg.locator("[data-emp]").nth(0).bounding_box()
    b = await pg.locator("[data-emp]").nth(1).bounding_box()
    await pg.mouse.move(a["x"] + a["width"] / 2, a["y"] + a["height"] / 2)
    await pg.mouse.down()
    await pg.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2, steps=8)
    await asyncio.sleep(0.7)
    await pg.mouse.up()
    await asyncio.sleep(0.3)
    await pg.click("[data-em='done']")
    await asyncio.sleep(1)
    msg = await pg.locator(".em-msg").all_inner_texts()
    check(await pg.locator(".em-bar").count() == 0 and not msg, f"Speichern der Badge-Anordnung ({msg})")
    saved = http("api/settings")["display"]["inner"].get("start.raeume") or []
    check(any(c["id"] == "e-kameras" for c in saved), "Kameras-Badge in gespeicherter Anordnung")

    # Eigene Ansicht mit eigener Karte (über die API angelegt), Darstellung und Editor
    http("api/settings", {"display": {
        "cards": {"c-smoke1": {"type": "liste", "title": "Test", "entities": ["light.wz_decke", "sensor.wz_temp"], "opts": {}}},
        "pages": [{"slug": "smoke", "name": "Smoke", "icon": "star"}],
        "layout": {"tablet": {"seite-smoke": [{"id": "c-smoke1", "x": 1, "y": 1, "w": 16, "h": 12}]}},
    }}, "PUT")
    await pg.goto(BASE + "?neu=1#/seite/smoke")
    await page_ok(pg, errs, "#/seite/smoke", ".ec-row", "Eigene Ansicht")
    await long_press(pg, "[data-card='c-smoke1']")
    await pg.click(".em-pen")
    await asyncio.sleep(0.3)
    await pg.click("[data-em='cedit'][data-v='c-smoke1']")
    await asyncio.sleep(0.8)
    check(await pg.locator(".ce-pick").count() > 0, "Karten-Editor mit Entitäten-Auswahl")
    await pg.click("[data-ce='close']")
    await pg.keyboard.press("Escape")
    await asyncio.sleep(0.2)
    await pg.keyboard.press("Escape")
    await asyncio.sleep(0.3)

    # Zurück zur Startseite nach Pause (hier 3 s), aber nicht bei ausgeschalteter Einstellung
    await pg.goto(BASE + "#/einstellungen")
    await pg.click("[data-act='settab:geraet']")
    await asyncio.sleep(0.4)
    check(await pg.locator("[data-dev='home']").count() == 1, "Einstellung: zurück zur Startseite")
    await pg.select_option("[data-dev='home']", "0")
    await page_ok(pg, errs, "#/auto", "[data-egrid='auto']", "Auto vor Pause", 9)
    check(pg.url.endswith("#/auto"), "Ausgeschaltet: Seite bleibt")
    await pg.evaluate("localStorage.setItem('bed.device', JSON.stringify({ home: 0.05, idle: 0 }))")
    await asyncio.sleep(9)
    check(pg.url.endswith("#/start"), "Nach der Pause zurück zur Startseite")
    await pg.evaluate("localStorage.setItem('bed.device', JSON.stringify({ home: 0, idle: 0 }))")
    # Ruhemodus: die Seite darunter steht still, nach dem Wecken ist sie wieder aktuell
    await page_ok(pg, errs, "#/einstellungen", "[data-act='settab:geraet']", "Einstellungen für Ruhemodus")
    await pg.click("[data-act='settab:geraet']")
    await asyncio.sleep(0.4)
    await pg.click("[data-devidle]")
    await asyncio.sleep(0.3)
    check(await pg.locator("html.idle-on").count() == 1, "Ruhemodus an")
    await pg.evaluate("document.querySelector('#view [data-devidle]').textContent = 'alt'")
    await asyncio.sleep(3)
    check(await pg.inner_text("#view [data-devidle]") == "alt", "Ruhemodus: verdeckte Seite wird nicht gezeichnet")
    await pg.mouse.click(600, 500)
    await asyncio.sleep(0.6)
    check(await pg.locator("html.idle-on").count() == 0 and await pg.inner_text("#view [data-devidle]") == "Jetzt zeigen", "Wecken zeichnet die Seite neu")

    # Klingel (und Badge der eigenen Ansicht in der Raumleiste)
    await page_ok(pg, errs, "#/start", "[data-egrid='start']", "Start vor Klingel")
    check(await pg.locator("[data-rowbar] a[href='#/seite/smoke']").count() == 1, "Badge der eigenen Ansicht in der Raumleiste")
    await asyncio.sleep(1)
    NO_PROXY.open(urllib.request.Request(f"http://127.0.0.1:{HA_PORT}/fake/ring", method="POST"), timeout=5)
    try:
        await pg.wait_for_selector(".cam-pop .cam-ring", timeout=8000)
        rang = True
    except Exception:  # noqa: BLE001
        rang = False
    check(rang, "Klingel öffnet das Kamera-Popup")
    await pg.close()

    # --- Smartphone ---
    print("Smartphone", flush=True)
    ph = await browser.new_page(viewport={"width": 390, "height": 780}, has_touch=True, reduced_motion="reduce")
    watch(ph)
    await ph.goto(BASE)
    await ph.evaluate("localStorage.setItem('bed.layout', 'phone')")
    await ph.goto(BASE + "?phone=1#/start")
    await ph.wait_for_selector("[data-egrid]", timeout=15000)
    for h, sel, name in (("#/start", "[data-egrid='start']", "Start"), ("#/uebersicht", "[data-egrid='uebersicht']", "Energie"),
                         ("#/auto", "[data-egrid='auto']", "Auto"), ("#/einstellungen", "[data-act='settab:themes']", "Einstellungen"),
                         ("#/kameras", ".cam-pair", "Kameras"), ("#/seite/smoke", ".ec-row", "Eigene Ansicht")):
        await page_ok(ph, errs, h, sel, f"Smartphone {name}")


# Jeder Teil läuft in einem eigenen Prozess mit eigenem Home Assistant und eigener App, damit sie sich nicht stören
TEILE = {"energie": teil_energie, "auto": teil_auto, "start": teil_start, "bearbeiten": teil_bearbeiten}


async def run(name: str) -> None:
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=find_chrome(), args=["--no-sandbox"])
        errs: list[str] = []

        def watch(pg):
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and not any(s in m.text for s in IGNORE) else None)

        try:
            await TEILE[name](browser, watch, errs)
        finally:
            await browser.close()


def find_chrome() -> str | None:
    """BED_CHROME oder ein schon vorhandener Browser; None = der von Playwright installierte."""
    found = sorted(Path("/opt/pw-browsers").glob("chromium-*/*/chrome"))
    return os.environ.get("BED_CHROME") or (str(found[-1]) if found else None)


@contextmanager
def servers():
    """Nachgebautes Home Assistant und App mit leerer Konfiguration, auch für tools/shots.py."""
    cfg = tempfile.mkdtemp(prefix="bed-smoke-")
    env = {**os.environ, "HA_URL": f"http://127.0.0.1:{HA_PORT}", "HA_TOKEN": "test", "BED_CONFIG_DIR": cfg, "NO_PROXY": "127.0.0.1,localhost"}
    procs = [
        subprocess.Popen([sys.executable, str(ROOT / "tools" / "fake_ha.py"), str(HA_PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT),
    ]
    try:
        wait_up(f"http://127.0.0.1:{HA_PORT}/api/config")
        procs.append(subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(APP_PORT)], cwd=ROOT, env=env,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT))
        wait_up(BASE + "api/health")
        # Müllkalender des Test-HA einbinden: morgen Restabfall, ergibt am Vorabend einen Hinweis
        http("api/settings", {"home": {"calendars": ["calendar.muell"]}}, "PUT")
        time.sleep(2)   # Registry und erster Stand von Home Assistant
        yield
    finally:
        for p in procs:
            p.terminate()
        for p in procs:
            p.wait(timeout=10)


def main() -> int:
    if len(sys.argv) > 1:   # einzelner Teil, z. B. "python tools/ui_smoke.py start"
        name = sys.argv[1]
        if name not in TEILE:
            raise SystemExit(f"Unbekannter Teil {name}, möglich: {', '.join(TEILE)}")
        with servers():
            asyncio.run(run(name))
        print(f"{name}: {len(failures)} Fehler", flush=True)
        return 1 if failures else 0
    # Ohne Angabe alle Teile gleichzeitig. Ausgabe je Teil am Stück, sonst wäre sie nicht lesbar.
    jobs = {}
    for n, name in enumerate(TEILE, 1):
        out = tempfile.TemporaryFile("w+", encoding="utf-8")
        jobs[name] = (subprocess.Popen([sys.executable, "-u", __file__, name], stdout=out, stderr=subprocess.STDOUT,
                                       env={**os.environ, "BED_SMOKE_PORT": str(HA_PORT + 1000 * n)}), out)
    bad = []
    for name, (proc, out) in jobs.items():
        if proc.wait() != 0:
            bad.append(name)
        out.seek(0)
        print(f"== {name}\n{out.read()}", flush=True)
    print(f"Fehler in: {', '.join(bad)}" if bad else "0 Fehler", flush=True)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
