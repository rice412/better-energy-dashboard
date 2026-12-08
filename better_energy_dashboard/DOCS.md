# Better Energy Dashboard

Zeigt Energiefluss, Preise, Batterie, Wärmepumpe und Wallbox auf einem Tablet.

## Anzeige

- In der Seitenleiste von Home Assistant unter **Energie** (Ingress, ohne Token).
- Die App ist nur über die HA-Oberfläche erreichbar. Direkte Zugriffe aus dem Netz (auch über einen freigegebenen Port) werden abgewiesen.
  Nur wenn du das bewusst willst (z. B. Webseiten-Karte per `http://<HA-Adresse>:8099`), setze in `settings.yaml`
  `system.allow_direct_access: true` und trage unter **Netzwerk** einen Port ein. Dann kann jeder im Netz ohne Anmeldung lesen und schalten.

## Einstellungen

Die Datei `settings.yaml` liegt im Konfigurationsordner der App
(in Home Assistant unter `/addon_configs/…_better_energy_dashboard/`).
Sie wird beim ersten Start angelegt und enthält die Zuordnung der Entities. Änderungen gelten sofort.

## Entities zuordnen

Unter `entities:` steht pro Wert die Home-Assistant-Entity. Einheiten (W/kW, Wh/kWh, ct/€) werden
automatisch erkannt. Mehrere Entities als Liste werden addiert (z. B. Prognose Ost und West).

## Steuerung

Die Wärmepumpen-Steuerung ist eingeschaltet. Zum Ausschalten (nur Anzeige) in der `settings.yaml`:

```yaml
system:
  control_enabled: false
```

## Warmwasser nach Strompreis

Reiter Wärmepumpe → Warmwasser. Der Schalter aktiviert die Automatik (standardmäßig aus). Sie wirkt nur auf die Solltemperatur `number.boiler_wwseltemp`:

- Strompreis höchstens **Preisgrenze** (oder Einspeisung ab **PV-Überschuss**): Solltemperatur = **Boost**.
- Sonst: Solltemperatur = **Normal**.
- Zwischen zwei Umschaltungen liegen mindestens 20 Minuten (`ww_auto.hold_min`), die Grenze hat 0,5 ct Spielraum.
- Fehlt der Strompreis, gilt Normal.

Stelle **Normal** vor dem Einschalten auf deinen gewohnten Wert, denn die Automatik setzt sie sofort als Solltemperatur. Beim Ausschalten geht die Solltemperatur auf **Normal** zurück.
