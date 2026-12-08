# Better Energy Dashboard

Zeigt Energiefluss, Preise, Batterie, Wärmepumpe und Wallbox auf einem Tablet.

## Anzeige

- In der Seitenleiste von Home Assistant unter **Energie** (Ingress, ohne Token).
- Für eine Ansicht im eigenen Dashboard: in der App unter **Netzwerk** einen Port für `8099/tcp` eintragen
  (z. B. 8099) und dann eine **Webseiten-Karte** mit `http://<HA-Adresse>:8099` im Panel-Modus anlegen.
  Das geht nur, wenn Home Assistant selbst über HTTP läuft. Bei HTTPS blockiert der Browser die Karte.

## Einstellungen

Die Datei `settings.yaml` liegt im Konfigurationsordner der App
(in Home Assistant unter `/addon_configs/…_better_energy_dashboard/`).
Sie wird beim ersten Start angelegt und enthält die Zuordnung der Entities. Änderungen gelten sofort.

## Entities zuordnen

Unter `entities:` steht pro Wert die Home-Assistant-Entity. Einheiten (W/kW, Wh/kWh, ct/€) werden
automatisch erkannt. Mehrere Entities als Liste werden addiert (z. B. Prognose Ost und West).

## Steuerung einschalten

Die Wärmepumpen-Steuerung ist standardmäßig aus, die App zeigt nur an. Zum Einschalten in der `settings.yaml` (HA-Ordner `addon_configs`) eintragen:

```yaml
system:
  control_enabled: true
```

Danach die App neu starten. Lass den Netzwerk-Port leer, solange die Steuerung an ist, denn die App hat keine eigene Anmeldung.
