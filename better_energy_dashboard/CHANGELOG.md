# Änderungen

## 0.1.5

- Beide Diagramme haben jetzt eine Y-Achse mit Gitterlinien und Einheit.
- Diagramm antippen oder darüberwischen zeigt die Details zum Zeitpunkt (Uhrzeit, Werte, beim Preis auch Rang und Abweichung zum Durchschnitt). Zweites Antippen schließt.
- Tagesverlauf in Viertelstunden. Netz, Batterie und Wärmepumpe lassen sich per Schalter oberhalb des Diagramms zuschalten.
- Strompreis: Umschalter Heute/Morgen, sobald die Preise für morgen da sind.

## 0.1.4

- Die installierte Version steht oben rechts in der Oberfläche und unter `/api/health`.

## 0.1.3

- Die Oberfläche wird nicht mehr zwischengespeichert, Updates erscheinen sofort nach dem Neuladen.

## 0.1.2

- Energiefluss: durchgehende Linien statt Punkten, dazu ein Lichtstrahl, der in Flussrichtung läuft.
- Die Animation ignoriert die Android-Einstellung „Animationen entfernen“ nicht mehr automatisch. Abschalten geht in den Einstellungen (`display.animations`).

## 0.1.1

- Übersicht: Strompreis-Diagramm steht jetzt links unten, das PV-Diagramm rechts.
- Strompreis in Viertelstunden-Balken statt Stunden.
- Batterie und Wärmepumpe kompakter, das PV-Diagramm dafür deutlich größer.

## 0.1.0

- Erste Version: Übersicht mit Energiefluss, Preisverlauf, Wallbox, Batterie und Wärmepumpe (nur Anzeige).
- Einstellungen in `settings.yaml`, wirken ohne Neustart.
