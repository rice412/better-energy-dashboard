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
- **Günstigste Stunden** (`ww_auto.plan_hours`, 0 = aus): zusätzlich gilt Boost in den günstigsten so vielen Stunden jedes Kalendertags (heute und, sobald die Preise da sind, morgen). So wird auch an Tagen geheizt, an denen der Preis nie unter die Grenze fällt.
- Sonst: Solltemperatur = **Normal**.
- Zwischen zwei Umschaltungen liegen mindestens 20 Minuten (`ww_auto.hold_min`), die Grenze hat 0,5 ct Spielraum.
- Fehlt der Strompreis, gilt Normal.

Das große Diagramm zeigt die Viertelstundenpreise von heute und morgen, die geplanten Heizzeiten (hellgrün: günstigste Stunden, dunkelgrün: unter der Preisgrenze), die Preisgrenze und darunter den geplanten Verlauf der Solltemperatur. Die Vorschau rechnet nur mit Preisen und Einstellungen. PV-Überschuss und die 20-Minuten-Sperre sind nicht eingerechnet. Vergangene Zeiten sind abgedunkelt.

Stelle **Normal** vor dem Einschalten auf deinen gewohnten Wert, denn die Automatik setzt sie sofort als Solltemperatur. Beim Ausschalten geht die Solltemperatur auf **Normal** zurück.

## Auto (Wallbox und Fahrzeug)

Die Seite **Auto** zeigt das Fahrzeug, den Zustand der Wallbox (KEBA über Modbus), die Ladeeinstellungen und eine Ladevorschau bis zur Abfahrt.

- **Ladeeinstellungen** (Lastmanagement, Sofortladen, Preisgrenze, PV-Überschuss, maximaler Strom, Ein- und Ausschaltverzögerung) sind die Helfer der Lastmanagement-Automation in Home Assistant. Die App schaltet nur diese Helfer (`entities.wallbox_ctl_*`), nie die Wallbox selbst. Der Strom ist auf 6 bis 16 A (11 kW) begrenzt.
- **Ladeziel, Abfahrtszeit und Akkugröße** gehören der App und stehen in `settings.yaml` unter `car`.
- **Ladevorschau:** Sie rechnet nach den Regeln der Automation: Geladen wird in allen Zeiträumen mit einem Preis bis zur Preisgrenze (oder bei Sofortladen sofort) mit voller Leistung, bis das Ziel erreicht ist. PV-Überschuss und das Tibber-Bestpreisfenster kommen in der Praxis dazu und sind nicht eingerechnet. Ist der Akkustand des Fahrzeugs nicht bekannt, rechnet die Vorschau mit 30 % und sagt das.


## Zurück zum Home-Assistant-Dashboard

Oben links zeigt die App den Button **Zurück**. Er führt zu `system.back_url` (Standard `/dashboard-strategy`). Ein leerer Wert blendet den Button aus. Es sind nur Pfade im selben Home Assistant erlaubt, keine fremden Adressen.


## Eigene Einstellungen bleiben bei Updates erhalten

Alles, was du in der Oberfläche änderst (Layout, Themes, Entitäten, Fluss-Elemente, Farben), steht in `settings.yaml` im Ordner `/addon_configs/`. Dieser Ordner wird bei einem Update nicht angefasst.

- Neue Standardwerte einer Version überschreiben nie, was du selbst geändert hast. Gespeichert wird nur, was du geändert hast.
- Passt ein gespeicherter Teil nach einem Update nicht mehr (z. B. eine Karte wurde umbenannt), gilt nur für diesen Teil wieder der Standard. Alles andere bleibt.
- Bei jeder neuen Version legt die App einmal eine Kopie an: `settings.backup-<alte Version>.yaml` (die letzten 5 bleiben).
