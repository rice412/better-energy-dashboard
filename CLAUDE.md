# Hinweise für Claude

Hilfe für KI-Sitzungen in diesem Repo. Keine Zugangsdaten, keine echten Entity-IDs,
keine persönlichen Daten in dieser Datei oder im übrigen Repo (siehe „Private Daten“).

## Was das hier ist

Home-Assistant-App (Add-on) mit Energie- und Haus-Dashboard für ein Tablet.
Backend: FastAPI (`app/`). Frontend: ES-Module in `web/`, ohne Build-Schritt und
ohne Framework. Daten kommen über die WebSocket-Verbindung zu Home Assistant.

- `app/` – Backend. `main.py` Routen, `ha.py` Verbindung, `compute.py` Anzeige-Stand, `control.py` Schalten,
  `settings.py` `settings.yaml`, `home.py` Startseite/Räume, weitere Module je Thema (erste Zeile lesen).
- `web/` – Oberfläche. `app.js` ist Router und Ereignis-Verteiler (`data-act="art:id"`), `layout.js`/`inner.js`
  das Raster, `style.css` + `start.css`.
- `tests/test_core.py` – alle Tests.
- `tools/` – `fake_ha.py` nachgebautes Home Assistant, dazu die Skripte unter „Prüfen“.
- `better_energy_dashboard/` – Add-on-Metadaten, `config.yaml` und `CHANGELOG.md`.

## Was steht wo (`web/`)

| Bereich | Dateien |
| --- | --- |
| Startseite, Räume | `start.js`, `raum.js`, `geraete.js`, `tor.js` (Garagentor), `homedemo.js` (Beispieldaten) |
| Energie | `overview.js` (Reiter), `flow.js`, `planen.js`, `batterie.js`, `statistik.js`, `esteuer.js` (weitere Einstellungen) |
| Auto | `auto.js` |
| Wärmepumpe | `wp.js` (Reiter), `wwauto.js` (nach Strompreis), `wwmodi.js` |
| Einfache Ansichten, Satz zur Lage, „?“-Texte | `einfach.js`, `lage.js`, `hilfe.js` |
| Reglerzeile, Rückfragen, Absenden | `steuerung.js` |
| Rollos nach Sonnenhöhe | `sonne.js`, `app/sun_blinds.py` |
| Hinweise | `planen.js` (`hints`), `freizeit.js` (Angeln, Motorrad), `erinnerungen.js` (Einstellungen) |
| Wetter aus mehreren Quellen | `wetter.js`, `app/weather.py` |
| Alarmanlage | `alarm.js`, `app/alarm.py`, `app/alarm_pin.py` |
| Popups | `entity.js`, `licht.js`, `rollo.js`, `kameras.js`, `sensor.js`, `labels.js` |
| Einstellungen | `einstellungen.js` (Reiter), `wandtablet.js` + `device.js` (dieses Gerät, Ruhemodus), `vollbild.js` (Kopfzeile von Home Assistant), `preiseinstellungen.js`, `erinnerungen.js`, `sicherung.js` |
| Anordnen, eigene Karten | `editmode.js`, `layouteditor.js`, `karteneditor.js`, `eigene.js` |
| Strompreisdiagramme | `pricechart.js`, `preisopts.js` |

## Vor jeder Änderung

`git fetch origin main` und von dort abzweigen. Pull Requests werden oft zwischendurch
gemergt, sonst wird die Version doppelt vergeben.

## Pflicht bei jeder funktionalen Änderung

1. `version` in `better_energy_dashboard/config.yaml` erhöhen – ohne das zeigt
   Home Assistant kein Update an.
2. Eintrag oben in `better_energy_dashboard/CHANGELOG.md`, in ganzen Sätzen und
   aus Sicht des Benutzers, nicht als Liste geänderter Dateien.

Reine Dokumentation und `tools/` ändern die Version nicht.

## Prüfen

```bash
tools/check.sh             # Tests, Syntax, Browser-Rundgang (knapp 1 Minute), neue Entity-IDs, Version
tools/check.sh schnell     # ohne Browser-Rundgang, für zwischendurch
python tools/ui_smoke.py start   # nur ein Teil des Rundgangs: energie, auto, start oder bearbeiten
python tools/shots.py auto uebersicht:steuerung waermepumpe:ctl+mehr
```

`shots.py` legt alle Seiten auf je ein Bild für Tablet und Handy (`/tmp/shots`). „:“ wählt den Reiter, „+mehr“
öffnet „Weitere Einstellungen“. Externe Kartenkacheln sind in der Testumgebung nicht erreichbar, leere Karten
sind dort normal. Neue Bedienwege bekommen eine Station in `tools/ui_smoke.py`,
in dem Teil (`teil_…`), der thematisch passt. Die Teile laufen gleichzeitig, jeder mit eigenem Home Assistant.

## Pull Requests

Jede Änderung auf einen eigenen Zweig und als PR gegen `main`. Gemergt wird erst nach einem Ja des Benutzers (siehe unten).
Nach `check.sh` und dem Durchsehen des Diffs auf private Daten:

```bash
tools/pr.sh "Titel" "Beschreibung"   # Commit, Push, PR, wartet auf GitHub (gh pr create schlägt hier fehl)
```

Den Link zum PR immer mitteilen.

## Mergen und installieren (jedes Mal vorher fragen)

Ist die GitHub-Prüfung bestanden, den Benutzer mit einer Ja/Nein-Auswahl zum Antippen fragen (`AskUserQuestion`), mit PR-Nummer,
Version und kurz dem Inhalt. Ein Ja gilt nur für diesen PR. Ohne Ja weder mergen noch installieren. Nach einem Ja:

1. `tools/release.sh <PR-Nummer>`: mergt, wartet auf „Build image“ und prüft die Version auf `main`.
2. `ha_manage_app` mit `check_updates`, dann `update` für `54420bf0_better_energy_dashboard`.
3. `/api/health` der App: Version stimmt, `ha_connected` ist true. Danach soll der Benutzer die Seite neu laden.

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

## Bedienung

- Zuerst die einfache Ansicht mit dem Wichtigsten, alles andere hinter „Weitere Einstellungen“. Wenige Unterreiter.
- Jede Einstellung gibt es nur an einer Stelle.
- Werte gelten sofort, kein „Setzen“-Knopf. Mehrere Tipps werden zu einem Befehl zusammengefasst.
  Rückfragen nur, wo es teuer oder gefährlich wird (`confirmFor` in `steuerung.js`).
- Alltagssprache statt Fachwörtern. Jede neue Einstellung bekommt einen Text in `hilfe.js`.

## Was zusammengehört

- Neue Seite oder Karte: `layout.js` (Raster und Namen) und `LAYOUT_PAGES` in `app/settings.py`.
- Neue Elemente in einer Karte: `inner.js` und `INNER_PARTS` in `app/settings.py`.
- Neuer Helfer aus Home Assistant: Vorgabe in `app/settings.py`, Liste in `app/compute.py`, Nachbildung in `tools/fake_ha.py`.
  Fehlt er beim Benutzer, muss die Oberfläche ohne ihn auskommen.

## Stolperfallen

- Gespeicherte eigene Anordnungen haben feste Höhen: In vorhandenen Elementen keine Zeile dazubauen und
  Beschriftungen kurz halten, sonst überlappt es beim Benutzer. Vorhandene Element-IDs nicht umbenennen.
- Entfällt eine Seite, gehört sie in `RETIRED_PAGES`, sonst scheitert das Laden gespeicherter Layouts.
- Ein fehlender Import in einem Modul legt die ganze Oberfläche lahm; `node --check` merkt das nicht, der Rundgang schon.
- `ui_smoke.py`: nach einem Klick kurz warten (`asyncio.sleep(0.4)`), gezeichnet wird erst im nächsten Bild.
- Die Oberfläche liegt unter `/v/<Prüfsumme>/` (`app/webfiles.py`). Wer im Browser ein Modul nachlädt, braucht denselben Pfad
  (`MOD` in `ui_smoke.py`), sonst entsteht eine zweite Instanz mit eigenem Zustand.
- Seiten ohne feste Kartenliste (`kameras`): Standard und Namen entstehen in `layout.js` aus den Daten (`setCameras`, `camDefault`).
- `data-keep` braucht einen Wert, der den Inhalt benennt (z. B. die Kamera), sonst bleibt beim Umsortieren der alte Inhalt stehen.
- Android schickt nach langem Drücken keinen Klick, Playwright schon. Langes Drücken deshalb mit eigenen Pointer-Ereignissen testen.
- Im Stand fürs Display (`snapshot` in `app/main.py`) nie über alle Entitäten laufen, sondern `ids_of(states, "light", …)` aus `app/states.py` nehmen,
  und Einstellungen mit `settings.view()` lesen (nicht verändern). `/api/health` zeigt unter `load`, was die App an Rechenzeit braucht.
- Im Ruhemodus wird die Seite darunter nicht gezeichnet (`unseen` in `app.js`).
- Node-Tests mit `process.exit(0)` beenden, `kameras.js` hält den Prozess sonst offen.

## Sparsam arbeiten

- Erst mit `grep -n` suchen, dann nur den passenden Ausschnitt lesen, keine ganzen Dateien.
- Ausgaben kürzen (`tail`, `cut -c1-200`). Höchstens ein Screenshot-Durchgang je Änderung.
- Mehrere kleine Wünsche in einem PR zusammenfassen.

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
