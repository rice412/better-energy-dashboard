"""Oberfläche ausliefern: Dateien liegen unter /v/<Prüfsumme>/ und bleiben im Browser gespeichert, bis sich etwas ändert.

Die Oberfläche besteht aus rund 50 Modulen. Ohne das fragt der Browser bei jedem Laden für jede Datei einzeln nach.
Die Startseite selbst wird nie gespeichert und verweist immer auf die aktuelle Prüfsumme, nach einem Update kommt also alles neu.
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path

_IMPORT = re.compile(r"^(?:import|export)\s[^;]*?from '\./([\w-]+\.js)'", re.M)


class WebFiles:
    def __init__(self, root: Path) -> None:
        self.root = Path(root)
        self._stamp: tuple | None = None
        self.version = ""
        self.index = ""

    def refresh(self) -> None:
        """Neu einlesen, wenn sich eine Datei geändert hat (beim Entwickeln ohne Neustart)."""
        files = sorted(p for p in self.root.rglob("*") if p.is_file())
        stamp = tuple((str(p), (st := p.stat()).st_mtime_ns, st.st_size) for p in files)
        if stamp == self._stamp:
            return
        digest = hashlib.sha256()
        for p in files:
            digest.update(str(p.relative_to(self.root)).encode() + b"\0" + p.read_bytes() + b"\0")
        self.version = digest.hexdigest()[:12]
        self.index = self._build_index()
        self._stamp = stamp

    def _modules(self, start: str = "app.js") -> list[str]:
        """Alle Module, die die Oberfläche braucht, in der Reihenfolge des Findens."""
        found, queue = [start], [start]
        while queue:
            for name in _IMPORT.findall((self.root / queue.pop(0)).read_text(encoding="utf-8")):
                if name not in found and (self.root / name).is_file():
                    found.append(name)
                    queue.append(name)
        return found

    def _build_index(self) -> str:
        base = f"v/{self.version}/"
        html = (self.root / "index.html").read_text(encoding="utf-8")
        html = re.sub(r'(href|src)="((?:vendor/)?[\w./-]+\.(?:css|js))"', lambda m: f'{m[1]}="{base}{m[2]}"', html)
        # Module gleich alle anfordern, statt dass der Browser sie Ebene für Ebene entdeckt
        preload = "".join(f'<link rel="modulepreload" href="{base}{n}">\n' for n in self._modules())
        return html.replace("</head>", preload + "</head>", 1)

    def cache_control(self, path: str) -> str:
        """Dauerhaft speichern nur unter der aktuellen Prüfsumme, sonst bei jedem Laden nachfragen."""
        return "public, max-age=31536000, immutable" if self.version and path.startswith(f"/v/{self.version}/") else "no-cache"
