"""Screenshots der Oberfläche mit Beispieldaten, zusammen auf einem Bild.

    python tools/shots.py auto uebersicht:steuerung waermepumpe:ctl+mehr        Tablet und Handy
    python tools/shots.py --tablet einstellungen:geraet                         nur Tablet (oder --handy)

Seite = Teil hinter „#/“, nach „:“ der Reiter, „+mehr“ öffnet „Weitere Einstellungen“.
Ergebnis: tablet.png und handy.png in /tmp/shots (Ordner mit --out ändern).
"""
from __future__ import annotations

import argparse
import asyncio
import io
import math
import sys
from pathlib import Path

from playwright.async_api import async_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ui_smoke import BASE, find_chrome, servers  # noqa: E402

TAB_ACT = {"uebersicht": "etab", "waermepumpe": "wptab", "einstellungen": "settab"}
SIZES = {"tablet": {"width": 1472, "height": 864}, "handy": {"width": 390, "height": 780}}
PER_ROW = {"tablet": 2, "handy": 5}


async def shoot(names: list[str], device: str, browser) -> list[bytes]:
    ctx = await browser.new_context(viewport=SIZES[device], has_touch=True, is_mobile=device == "handy", reduced_motion="reduce")
    # Nichts darf während der Aufnahmen von allein umschalten
    await ctx.add_init_script("if (location.protocol !== 'about:') localStorage.setItem('bed.device', JSON.stringify({ home: 0, idle: 0 }))")
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: print(f"JavaScript-Fehler ({device}): {e}"))
    out = []
    for name in names:
        page, _, tab = name.removesuffix("+mehr").partition(":")
        await pg.goto("about:blank")
        await pg.goto(f"{BASE}#/{page}")
        await pg.wait_for_selector("[data-egrid], .card", timeout=15000)
        await asyncio.sleep(1.5)
        if tab:
            await pg.click(f"[data-act='{TAB_ACT[page]}:{tab}']")
            await asyncio.sleep(1)
        more = pg.locator("[data-act^='mehr:']").first
        # Die App merkt sich die Ansicht, deshalb nur umschalten, wenn sie nicht passt
        if await more.count() and ("Einfache" in await more.inner_text()) != name.endswith("+mehr"):
            await more.click()
            await asyncio.sleep(0.6)
        out.append(await pg.screenshot())
    await ctx.close()
    return out


def save(shots: list[bytes], names: list[str], device: str, out: Path) -> None:
    try:
        from PIL import Image
    except ImportError:   # ohne Pillow einzelne Dateien
        for name, data in zip(names, shots):
            f = out / f"{device}-{name.replace(':', '-').replace('/', '-').replace('+', '-')}.png"
            f.write_bytes(data)
            print(f)
        return
    imgs = [Image.open(io.BytesIO(d)) for d in shots]
    w, h = imgs[0].size
    cols = min(PER_ROW[device], len(imgs))
    sheet = Image.new("RGB", (cols * (w + 12) - 12, math.ceil(len(imgs) / cols) * (h + 12) - 12), "#444")
    for i, im in enumerate(imgs):
        sheet.paste(im, ((i % cols) * (w + 12), i // cols * (h + 12)))
    if sheet.width > 2000:
        sheet = sheet.resize((2000, round(sheet.height * 2000 / sheet.width)))
    sheet.save(out / f"{device}.png")
    print(out / f"{device}.png")


async def run(names: list[str], devices: list[str], out: Path) -> None:
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=find_chrome(), args=["--no-sandbox"])
        for d in devices:
            save(await shoot(names, d, browser), names, d, out)
        await browser.close()


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("seiten", nargs="+")
    ap.add_argument("--tablet", action="store_true")
    ap.add_argument("--handy", action="store_true")
    ap.add_argument("--out", default="/tmp/shots")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    devices = [d for d in SIZES if getattr(a, d)] or list(SIZES)
    with servers():
        asyncio.run(run(a.seiten, devices, out))


if __name__ == "__main__":
    main()
