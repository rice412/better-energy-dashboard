# Hinweise für Claude

Hilfe für KI-Sitzungen in diesem Repo. Keine Zugangsdaten, keine echten Entity-IDs,
keine persönlichen Daten in dieser Datei oder im übrigen Repo (siehe „Private Daten“).

## Was das hier ist

Home-Assistant-App (Add-on) mit Energie- und Haus-Dashboard für ein Tablet.
Backend: FastAPI (`app/`). Frontend: ES-Module in `web/`, ohne Build-Schritt und
ohne Framework. Daten kommen über die WebSocket-Verbindung zu Home Assistant.

- `app/` – Backend. `main.py` Routen, `ha.py` Verbindung, `home.py` Startseite/Räume,
  `settings.py` `settings.yaml`, `control.py` Schalten, weitere Module je Thema.
- `web/` – Oberfläche. Eine Datei je Seite (`start.js`, `raum.js`, `wp.js` …),
  `app.js` ist Router und Ereignis-Verteiler, `layout.js`/`inner.js` das Raster,
  `style.css` + `start.css`.
- `tests/test_core.py` – alle Tests.
- `tools/fake_ha.py` – nachgebautes Home Assistant zum Ausprobieren.
- `better_energy_dashboard/` – Add-on-Metadaten, `config.yaml` und `CHANGELOG.md`.

## Vor jeder Änderung

`git fetch origin main` und von dort abzweigen. Pull Requests werden oft zwischendurch
gemergt, sonst wird die Version doppelt vergeben.

## Pflicht bei jeder funktionalen Änderung

1. `version` in `better_energy_dashboard/config.yaml` erhöhen – ohne das zeigt
   Home Assistant kein Update an.
2. Eintrag oben in `better_energy_dashboard/CHANGELOG.md`, in ganzen Sätzen und
   aus Sicht des Benutzers, nicht als Liste geänderter Dateien.

Reine Dokumentation ändert die Version nicht.

## Prüfen

```bash
python -m pytest -q          # muss vollständig grün sein
node --check web/*.js        # Syntax der Frontend-Module
python tools/ui_smoke.py     # Browser-Rundgang (läuft auch bei jedem PR in GitHub Actions)
```

Oberfläche ohne echtes Home Assistant ansehen:

```bash
python tools/fake_ha.py &
HA_URL=http://127.0.0.1:8123 HA_TOKEN=test BED_CONFIG_DIR=/tmp/bed \
  python -m uvicorn app.main:app --port 8099
```

Screenshots mit Playwright gegen `http://127.0.0.1:8099`, Chrome mit `--no-sandbox`.
Sinnvolle Fenstergrößen: 1472 × 864 (Tablet) und 390 × 780 mit Touch (Smartphone).
Externe Kartenkacheln sind in der Testumgebung nicht erreichbar, leere Karten sind dort normal.

## Pull Requests

Jede Änderung auf einen eigenen Zweig und als PR gegen `main`; der Benutzer merged selbst.
`gh pr create` schlägt hier fehl, stattdessen:

```bash
gh api repos/rice412/better-energy-dashboard/pulls \
  -f title=… -f head=<zweig> -f base=main -f body=…
```

Den Link zum PR immer mitteilen.

## Konventionen

- Oberfläche und Kommentare auf Deutsch. Kommentare erklären das Warum, nicht das Offensichtliche.
- Keine neuen Abhängigkeiten ohne guten Grund, im Frontend gar keine.
- Nichts scrollt auf dem Tablet: feste Bühne 1280 × 800, die skaliert wird.
  Lange Inhalte bekommen einen eigenen Bereich mit `overflow-y: auto`.
- Neue Karten gehören ins Layout-Raster (`layoutFor`, `gridHtml`) und, wenn sie
  mehrere Elemente haben, zusätzlich ins innere Raster (`innerGrid`), damit sie
  im Layout-Editor anzuordnen sind.
- Einstellungen des Benutzers liegen in `settings.yaml` und müssen Updates überstehen:
  nachsichtig laden, unbekannte Felder stehen lassen, fehlende mit Standardwerten füllen.
- Schalten geht nur über die Endpunkte in `app/`, die prüfen, ob die Entität in der
  aktuellen Liste steht. Das Frontend schickt nie direkt an Home Assistant.
- Bedienelemente brauchen `aria-label` und müssen mit der Tastatur erreichbar sein.

## Private Daten

Das Repo ist öffentlich. Echte Entity-IDs, `person.*`-IDs, Namen, Orte, Tokens und
Kalender gehören ausschließlich in die private `settings.yaml` des Benutzers.
Im Code stehen nur neutrale Vorgabewerte, die Beispieldaten in `web/homedemo.js` nur erfundene Namen.

Achtung: Entity-IDs verraten oft mehr, als man denkt. Tibber hängt zum Beispiel den Namen des
Zuhauses an, der häufig die Adresse ist; andere Integrationen nehmen Personen- oder Ortsnamen.
Solche IDs nie als Vorgabewert, in `tools/fake_ha.py`, in Tests, im Changelog oder in PR-Texten
verwenden, sondern neutral benennen (z. B. `sensor.power_zuhause`).

Vor jedem Push den Diff auf Straßennamen, Hausnummern, Orte, Personennamen und echte
Entity-IDs aus Home Assistant durchsehen. Was einmal in der Historie steht, bekommt man aus
einem öffentlichen Repo nur mit großem Aufwand wieder heraus.
