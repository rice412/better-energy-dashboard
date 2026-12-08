# Better Energy Dashboard

Energiemanagement-Anzeige für ein Tablet, abgestimmt auf diese Anlage:

- FoxESS Hybrid-Wechselrichter mit Batterie
- Buderus-Wärmepumpe (EMS-ESP)
- KEBA P30 Wallbox
- Tibber (dynamischer Tarif)
- Cupra Tavascan

Alle Werte kommen aus Home Assistant. Die Oberfläche passt sich automatisch an das Display an
(Bühne 1280 × 800, wird skaliert) und scrollt nie.

**Stand 0.1.0:** Übersicht mit Live-Werten (nur Anzeige). Auto, Wärmepumpe und Einstellungen folgen.

## Installation als Home-Assistant-App (HAOS)

1. Einmalig das Image veröffentlichen: nach dem ersten Lauf der GitHub Action unter
   *GitHub → Profil → Packages → better-energy-dashboard → Package settings* die Sichtbarkeit auf **Public** stellen.
2. In Home Assistant: *Einstellungen → Apps → App-Store → ⋮ → Repositories* und
   `https://github.com/rice412/better-energy-dashboard` hinzufügen.
3. **Better Energy Dashboard** installieren und starten. Es erscheint als **Energie** in der Seitenleiste.
   Ein Token ist nicht nötig.
4. Für eine Ansicht im eigenen Dashboard siehe `better_energy_dashboard/DOCS.md`.

## Betrieb als Container (z. B. Unraid)

```bash
docker run -d --name better-energy-dashboard \
  -p 8099:8099 \
  -e HA_URL=http://homeassistant.local:8123 \
  -e HA_TOKEN=<langlebiges Zugriffstoken> \
  -v /mnt/user/appdata/better-energy-dashboard:/config \
  ghcr.io/rice412/better-energy-dashboard:latest
```

Das Token erzeugst du in Home Assistant unter *Profil → Sicherheit → Langlebige Zugriffstokens*.

## Einstellungen

`settings.yaml` im Konfigurationsordner (HA-App: `/addon_configs/…_better_energy_dashboard/`,
Container: das Volume `/config`). Die Datei wird beim ersten Start mit den Standardwerten angelegt
und enthält die Zuordnung der Home-Assistant-Entities. Änderungen gelten sofort, ein Neustart ist nicht nötig.
Eine kaputte Datei wird ignoriert, es gelten dann die letzten gültigen Werte.

## Updates

1. Änderung nach `main` pushen. Die GitHub Action testet und baut das Image (amd64 und arm64) nach `ghcr.io`.
2. Für die HA-App die `version` in `better_energy_dashboard/config.yaml` erhöhen. Home Assistant zeigt dann ein Update an.
3. Im Container: Image neu ziehen, in Unraid per Klick auf „Force Update“.

## Entwickeln

```bash
python -m venv .venv && . .venv/bin/activate
pip install -r app/requirements.txt pytest
pytest

# Ohne echtes Home Assistant:
python tools/fake_ha.py &
HA_URL=http://127.0.0.1:8123 HA_TOKEN=test BED_CONFIG_DIR=/tmp/bedcfg \
  python -m uvicorn app.main:app --port 8099
```

Aufbau: `app/` (Server: HA-Verbindung, Berechnung, Einstellungen), `web/` (Oberfläche ohne Build-Schritt),
`better_energy_dashboard/` (HA-App-Beschreibung), `tools/fake_ha.py` (Testdaten).

## Eigenes Foto der Wärmepumpe

Lege eine Datei `waermepumpe.jpg` (oder `.png`, `.webp`) in den Konfigurationsordner der App (dort, wo auch `settings.yaml` liegt). Sie ersetzt auf der Seite „Wärmepumpe“ die Zeichnung. Zum Entfernen die Datei löschen.

## Steuerung der Wärmepumpe

Der Reiter „Steuerung“ unter „Wärmepumpe“ schaltet über Home Assistant. Freigegeben ist nur, was unter `entities.heatpump_controls` in `settings.yaml` steht; Temperaturen und Leistung bleiben in festen Grenzen, und riskante Änderungen fragen vorher nach. Standardmäßig ist die Steuerung **ausgeschaltet**, die App zeigt nur an. Zum Einschalten in `settings.yaml` `system.control_enabled: true` setzen.

Hinweis: Die App hat keine eigene Anmeldung. Als HA-App ist sie nur über die HA-Oberfläche (Ingress) erreichbar. Wer den Port 8099 freigibt oder die App als Container im Heimnetz betreibt, sollte `control_enabled` ausgeschaltet lassen oder den Zugriff auf den Port einschränken.
