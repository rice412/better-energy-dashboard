# Änderungen

## 0.83.0

- **Stromkosten je Monat stimmen jetzt:** In der Statistik und der Hochrechnung standen fast überall 0 €. Home Assistant hielt das Zurücksetzen des Tageszählers um Mitternacht für eine Gutschrift. Die App addiert jetzt die Kosten der einzelnen Tage, auch rückwirkend. Monate, in denen Tage ohne Aufzeichnung fehlen, bleiben entsprechend zu niedrig.
- Auch Netzbezug und Einspeisung eines Monats werden so berechnet, wenn Home Assistant dafür einen unmöglichen Wert liefert.
- Neu: **Kosten im Monat** als Element für den Ruhemodus. Du findest es dort beim Anordnen unter „+ Karte“.

## 0.82.2

- **Noch weniger Last für Home Assistant:** Die App durchsuchte für jede Kamera, das Garagentor und den Kamin jedes Mal die komplette Liste aller Entitäten. Jetzt schlägt sie die Geräte direkt nach.

## 0.82.1

- **Weniger Last am Tablet:** Die laufenden Linien im Energiefluss brauchen nur noch etwa halb so viel Rechenleistung. Sie waren der mit Abstand größte Verbraucher, solange die Startseite oder Energie zu sehen ist.
- Im Ruhemodus und wenn der Browser im Hintergrund ist, wird die verdeckte Seite nicht mehr mitgezeichnet. Beim Wecken ist sie sofort aktuell.
- **Weniger Last für Home Assistant:** Die App bekommt von Home Assistant nur noch, was sich geändert hat, statt jedes Mal den ganzen Zustand mit allen Angaben. Die Listen der Geräte, Räume und Labels lädt sie nur noch bei Änderungen statt jede Minute.
- Ohne geöffnetes Dashboard rechnet die App nur noch alle 10 Sekunden statt ungefähr jede Sekunde.

## 0.82.0

- Neu: **Günstige Zeiten in der Hinweisliste des Ruhemodus.** Waschmaschine, Spülmaschine und Auto stehen mit ihrer günstigsten Zeit jetzt auch in der Liste „Hinweise“, ohne dass du ein eigenes Element brauchst. Warnungen und andere Hinweise kommen zuerst, Angel- und Motorradwetter zuletzt.
- Die Zeiten zählen bei „Anzahl im Ruhemodus“ mit. Unter Einstellungen → Hinweise wählst du die Geräte oder schaltest die Zeiten in der Liste ganz aus. Hast du das Element „Günstige Zeitfenster“ eingefügt, stehen sie nur dort.
- Behoben: Das Stichwort „müll“ für die Abfuhr passte auch auf den Nachnamen Müller. Ein Geburtstag erschien dann mit „rausstellen“.

## 0.81.1

- **Mehr Platz am Tablet:** Auf den Seiten Kameras, Kalender, Wetter, Alarmanlage und in den Listen steht der Titel jetzt oben in der Leiste neben „Start“. Die zweite Zeile mit dem doppelten Knopf „Start“ ist weg, der Platz gehört den Karten.
- Angaben wie „3 Kameras · 2 ausgeblendet“ und Knöpfe wie „Alle ausschalten“ stehen ebenfalls oben. Auch Räume und eigene Ansichten zeigen dort ihren Namen.
- Mit eingeschaltetem Hauptmenü und am Smartphone bleibt der Titel in einer eigenen Zeile, weil oben kein Platz ist.

## 0.81.0

- Neu: **Günstige Zeitfenster im Ruhemodus.** Der Ruhemodus kann jetzt zeigen, wann Waschmaschine, Spülmaschine und Auto am günstigsten laufen, auf Wunsch mit dem farbigen Preisband darüber. Du fügst das Element unter Einstellungen → Dieses Gerät → „Ruhemodus gestalten“ über „+ Karte“ hinzu und ordnest es wie gewohnt an.
- Unter Einstellungen → Hinweise wählst du, welche Geräte dort stehen und ob das Preisband zu sehen ist. Ist das Auto voll genug, erscheint es nicht.

## 0.80.0

- Neu: **Die Kameraseite lässt sich bearbeiten.** Langes Drücken, dann „Bearbeiten“: Kameras verschieben, größer oder kleiner ziehen und mit dem Kreuz ausblenden. Über „+ Karte“ kommen sie zurück. Oben steht, wie viele ausgeblendet sind.
- **Bearbeiten klappt zuverlässiger.** Der erste Tipp auf „Bearbeiten“ ging auf Android-Tablets oft verloren, das ist behoben. Der Knopf erscheint jetzt auch nach langem Drücken auf Diagramme und Karten, verträgt einen wackelnden Finger und bleibt 10 Sekunden stehen.
- **Knöpfe reagieren sofort.** Schalter und Lichter springen gleich beim Tippen um, und der echte Stand kommt schneller zurück. Langsame Tipps zählen jetzt auch, und Schalter haben eine größere Trefferfläche.
- **Alarmanlage übersichtlicher.** Oben steht einfach „Aus“, „An“ oder „An für die Nacht“, darunter ein großer Knopf zum Ein- und Ausschalten und was bei Alarm passiert. Die Einstellungen sind nach Fragen sortiert: Was passiert bei Alarm, was gilt nachts, wie viel Zeit habe ich, und die PIN. Was gerade nichts bewirkt, ist ausgeblendet.
- Das Badge auf der Startseite heißt jetzt „Alarm aus“ oder „Alarm an“ statt „Anwesend“ oder „Abwesend“.

## 0.79.1

- Die Raum-Badges in zwei Reihen kommen mit weniger Rand aus. Die Karte „Räume“ lässt sich unter Bearbeiten jetzt flacher ziehen, ohne dass die Badges merklich kleiner werden. Den gewonnenen Platz bekommen die anderen Karten.

## 0.79.0

- **Schneller beim Öffnen:** Der Browser speichert die Dateien der Oberfläche jetzt, bis ein Update kommt. Vorher fragte er bei jedem Laden für jede der rund 50 Dateien einzeln nach. Nach einem Update holt er automatisch alles neu.
- **Schneller nach einem Neustart:** Räume, Personen und Termine erscheinen, sobald Home Assistant verbunden ist. Vorher waren bis zu 15 Sekunden lang Beispieldaten zu sehen.
- **Ruhemodus schont das Tablet:** Die Animationen der verdeckten Seite halten an, solange der Ruhemodus läuft.

## 0.78.1

- Behoben: In zwei Reihen passen die Raum-Badges jetzt ohne Wischen auf den Bildschirm. Sind es viele, werden Abstände und Schrift gerade so weit kleiner, bis alle Platz haben.
- Behoben: Das Badge der Alarmanlage steht in der Reihe, in die du es unter Bearbeiten gelegt hast. Vorher rutschte es immer in die erste.

## 0.78.0

- Neu: **Räume in zwei Reihen.** Unter Einstellungen → Dieses Gerät → „Räume auf der Startseite“ wählst du, ob die Raum-Badges in einer Zeile zum Wischen oder in zwei Reihen stehen. Die Wahl gilt nur für dieses Gerät.
- In zwei Reihen füllen die Badges die ganze Breite und teilen sich die Höhe der Karte „Räume“. Passen sie nicht alle hinein, lassen sich beide Reihen zusammen wischen.
- Hast du die Badges selbst in genau zwei Zeilen angeordnet, bleibt diese Aufteilung erhalten. Auf den Raumseiten bleibt es bei einer Zeile.

## 0.77.2

- Zurückgenommen: Das Dashboard startet in Chrome nicht mehr bei jeder Berührung das Vollbild des Browsers. Chrome zeigte dabei jedes Mal einen großen Hinweis an, der sich nicht abschalten lässt.
- Die Leiste mit Uhrzeit und Akku ist in Chrome dadurch wieder zu sehen. Die Kopfzeile und die Seitenleiste von Home Assistant bleiben ausgeblendet.

## 0.77.1

- Behoben: Im Vollbild blieb auf manchen Tablets oben ein leerer, heller Streifen stehen, zum Beispiel bei Lenovo. Das Dashboard nutzt den Platz jetzt mit.
- Gibt das Tablet den Streifen nicht frei, bekommt er die Hintergrundfarbe des Dashboards und fällt nicht mehr auf. Im Ruhemodus ist er schwarz.

## 0.77.0

- **Vollbild auch in Chrome.** Läuft das Dashboard im Browser, verschwindet jetzt auch die Leiste mit Uhrzeit und Akku. Dafür genügt eine Berührung irgendwo auf dem Dashboard. Nach dem Neuladen der Seite ist wieder eine Berührung nötig, das verlangt der Browser.
- Wischst du vom oberen Rand nach unten, erscheint die Leiste kurz. Ganz aus geht das Vollbild unter Einstellungen → Dieses Gerät → Vollbild.

## 0.76.0

- Neu: **Vollbild.** Die App blendet auf Touch-Tablets die Kopfzeile „Better Energy Dashboard“ und die Seitenleiste von Home Assistant aus. Über das Menüsymbol oben links öffnest du die Seitenleiste weiterhin.
- Ein- und ausschalten kannst du es unter Einstellungen → Dieses Gerät → Vollbild. Handy und PC bleiben unverändert, solange du es dort nicht einschaltest.
- Die Leiste mit Uhrzeit und Akku gehört zum Tablet. Sie verschwindet über den Vollbildmodus in den Einstellungen der Home-Assistant-App.

## 0.75.0

- **Mehr Platz auf der Startseite.** Das Hauptmenü oben entfällt, die Karten bekommen den Platz dazu. Die Seiten öffnest du jetzt über den **Energiefluss**: Wärmepumpe, Auto und Batterie führen zu ihrer Seite, Solar, Netz und Haus zur Seite Energie.
- Einstellungen und der Pfeil zurück zu Home Assistant stehen rechts und links neben den Räumen. Auf allen anderen Seiten bringt dich „Start“ oben links zurück.
- Ist eine Verbindung gestört, steht das neben dem Zahnrad.
- Den Verlauf der Messwerte öffnest du weiterhin mit einem Tipp in den Energiefluss auf der Seite Energie.
- Behoben: Im Energiefluss hat ein großes Batteriesymbol den Wert daneben abgeschnitten.
- Wer das Menü behalten will, schaltet es unter Einstellungen → Dieses Gerät → Hauptmenü oben wieder ein. Es bleibt auch, wenn auf der Startseite der Energiefluss oder die Räume ausgeblendet sind.

## 0.74.0

- Neu: **Echte Daten vom Auto.** Ist das Auto über Tibber oder den Hersteller mit Home Assistant verbunden, zeigt die App Akkustand, Reichweite und Ladestatus aus dem Fahrzeug. Damit rechnen auch Ladevorschau, Zeitfenster, Hinweise und Ruhemodus.
- Lädt das Auto nicht an der eigenen Wallbox, steht dort „Lädt unterwegs“.
- Ist im Auto selbst ein niedrigeres Ladeziel eingestellt als in der App, siehst du das auf der Seite Auto und als Hinweis.

## 0.73.0

- Neu: **Hinweise im Ruhemodus.** Unter „Ruhemodus gestalten“ gibt es dafür ein neues Element, zum Beispiel anstelle des nächsten Termins. Wie viele Hinweise es höchstens zeigt, stellst du unter Einstellungen → Hinweise ein. Warnungen stehen oben.
- Neu: **Symbole im Ruhemodus.** Vor jedem Wert steht jetzt ein Symbol, zum Beispiel ein Auto, ein Haus oder ein Solarmodul. Es sind dieselben wie im Energiefluss.
- Das Batteriesymbol zeigt den Füllstand. Bis 30 % werden Symbol und Zahl gelb, bis 15 % rot. Beim Laden erscheint ein Blitz.

## 0.72.0

- Neu: **Automatische Hinweise einstellen.** Unter Einstellungen → Hinweise stehen jetzt alle Hinweise, die die App von selbst zeigt. Jeden kannst du ein- und ausschalten. Bei offenen Fenstern, schwachen Batterien und teurem Strom wählst du auch, ab wann er kommt.
- Neu: **Angelwetter.** Der Hinweis zeigt die nächste gute Zeit innerhalb von zwei Tagen. Langsam fallender Luftdruck gilt als gut, gleichbleibender als ordentlich. Starker Regen, Gewitter, Sturm und Dunkelheit scheiden aus.
- Neu: **Motorradwetter.** Der Hinweis zeigt, wann es sonnig, trocken und warm genug ist. Die Mindesttemperatur stellst du ein, voreingestellt sind 10 °C. Weiter als zwei Tage voraus nennt er nur den Tag.

## 0.71.0

- Neu: **Luftdruck in der Wettervorhersage.** Auf der Wetterseite gibt es eine eigene Karte mit dem aktuellen Wert, dem Verlauf der letzten 24 Stunden und der Vorhersage für die nächsten zwei Tage. Dazu steht, ob der Druck steigt, fällt oder gleich bleibt.
- Die Wetterkarte auf der Startseite zeigt Luftdruck und Tendenz rechts oben. Ist sie schmal, steht beides unter dem Wetter anstelle des Satzes zum Regen.
- Der Verlauf kommt von einem Luftdrucksensor in Home Assistant, den die App selbst findet. Ohne Sensor siehst du nur die Vorhersage.

## 0.70.0

- Neu: **Wettervorhersage aus mehreren Quellen.** Die App nimmt alle Wetterdienste aus Home Assistant und mischt daraus eine Vorhersage für die nächsten 48 Stunden und 7 Tage. Du findest sie über „Wetter“ in der Raumleiste. Für die Startseite gibt es eine kleine Karte unter Bearbeiten → „+ Karte“.
- **Die Vorhersage lernt dazu.** Jede Stunde vergleicht die App, welcher Dienst die Temperatur an deinem Außensensor richtig vorhergesagt hat. Wer besser liegt, zählt mehr, und wer immer zu warm oder zu kalt liegt, wird korrigiert. Nach etwa zwei Tagen siehst du die Abweichung jeder Quelle und die der Mischung.
- Bei Regen und Wind zählen alle Quellen gleich, weil dafür kein Messwert vom Haus vorliegt.
- Wenn du willst, kommen drei Wettermodelle von Open-Meteo dazu. Der Schalter ist zunächst aus, weil dafür der ungefähre Standort an diesen Dienst geht.

## 0.69.0

- Die Startseite zeigt die Standorte jetzt auf **einer gemeinsamen Karte** statt auf einer Karte je Person. Der Ausschnitt passt sich an, sodass immer alle zu sehen sind. Sind mehrere am selben Ort, stehen ihre Punkte nebeneinander.
- Ein Tipp darauf öffnet die große Karte mit allen Personen. Oben wählst du eine einzelne Person oder wieder „Alle“.
- Eine eigene Anordnung bleibt erhalten: Die neue Karte steht an der Stelle der ersten. Den Platz der anderen beiden bekommen die Karten direkt darunter oder darüber, wenn sie gleich breit sind.

## 0.68.0

- Neu: **Zurück zur Startseite.** Wird das Display eine Weile nicht berührt, wechselt es von allein auf die Startseite. Am Tablet sind 2 Minuten voreingestellt, an Handy und PC ist es aus. Einstellen kannst du das unter Einstellungen → Dieses Gerät, für jedes Gerät getrennt.
- Ein offenes Kamerabild, das Anordnen von Karten und eine noch nicht gespeicherte Darstellung der Preisdiagramme werden dabei nicht unterbrochen.

## 0.67.0

- **„Setzen“ gibt es nicht mehr.** Wenn du bei Batterie, Wärmepumpe, Warmwasser oder Alarmanlage einen Wert mit − oder + änderst, wird er etwa eine Sekunde nach dem letzten Tippen von allein übernommen. Damit überlappt dort auch nichts mehr.
- Ging etwas schief, steht oben eine Meldung und der alte Wert ist wieder zu sehen.
- Nur wenn du die Grenze des Hausanschlusses erhöhst, fragt die App weiterhin nach, weil ein zu hoher Wert ihn überlasten kann.

## 0.66.1

- Behoben: In „Auto“ unter „Weitere Einstellungen“ haben sich bei eigener Anordnung die Knöpfe oben und die Schalter darunter überlappt. Die Auswahl steht jetzt in der Titelzeile.
- Behoben: Lange Beschriftungen und Werte in den Kacheln brechen dort nicht mehr um.

## 0.66.0

- Neu: **Ein Satz zur Lage.** In der Steuerung von Batterie, Auto, Warmwasser und Heizung steht jetzt, was gerade passiert und warum, zum Beispiel: „Die Batterie hebt ihre Ladung auf: Strom kostet jetzt 28 ct, ab 17:00 Uhr im Schnitt 35 ct.“
- Neu: **Hilfe zum Antippen.** Neben den Einstellungen von Batterie, Auto, Wärmepumpe, Warmwasser und Alarmanlage ist ein kleines „?“. Es erklärt in ein bis drei Sätzen, was die Einstellung bewirkt, und nennt meist einen üblichen Wert.
- „Mit Sonne laden ab“ zeigt bei 0 jetzt „0 kW“ statt „aus“. Die Automatik lädt dann nämlich schon beim kleinsten Überschuss.

## 0.65.0

- **Die Steuerung ist einfacher geworden.** Bei Batterie, Auto und Wärmepumpe siehst du zuerst nur noch das Wichtigste. Alles andere steht unverändert hinter „Weitere Einstellungen“; die App merkt sich je Gerät, welche Ansicht du zuletzt offen hattest.
- **Batterie:** Du wählst zwischen „Automatisch“, „Jetzt laden“ und „Nicht entladen“. Daneben stehen die nächsten Schritte der Batterie. „Jetzt laden“ fragt vorher nach und nennt den aktuellen Strompreis; danach geht es von allein automatisch weiter.
- **Auto:** Du wählst zwischen „Automatisch“, „Sofort laden“ und „Nicht laden“ und stellst Ladeziel und Abfahrt ein. Ist die Automatik ausgeschaltet, steht das dort mit einem Knopf zum Einschalten.
- **Wärmepumpe:** Warmwasser-Temperatur, „Jetzt einmal aufheizen“, Heizung an oder aus und die Lautstärke außen stehen auf einer Seite.
- Jede Einstellung gibt es nur noch an einer Stelle: Die Wallbox steht unter „Auto“, und der Reiter „WW-Modi“ ist in „Warmwasser“ aufgegangen.
- Viele Bezeichnungen sind verständlicher, zum Beispiel „Günstig laden, teuer nutzen“ statt „Arbitrage“ und „Eigenverbrauch“ statt „Self Use“. „Heizstab erlaubt“ ist jetzt an, wenn er heizen darf.
- Am Handy ist die Seite „Layout“ in den Einstellungen nicht mehr abgeschnitten, und die Regler für Warmwasser haben mehr Platz.
- Für „Jetzt laden“, „Nicht entladen“ und „Nicht laden“ braucht Home Assistant die Helfer `input_select.lastmanagement_batterie_modus` und `input_boolean.lastmanagement_wallbox_pause` sowie Automationen, die sie auswerten. Ohne sie fehlen nur diese Auswahlmöglichkeiten.

## 0.64.0

- Neu: **Solarprognose mit Wetter und Schnee**. Die App rechnet den Ertrag für heute und morgen aus der stündlichen Wettervorhersage. Wie viel deine Anlage zu welcher Tageszeit je Einstrahlung bringt, lernt sie aus den letzten Wochen.
- Fällt bei Frost Schnee, geht die Prognose fast auf null, bis es genug getaut hat. Ob wirklich Schnee liegt, prüft die App am Ertrag: Liefern die Module trotzdem Strom, gelten sie wieder als frei. Liegt Schnee oder ist welcher zu erwarten, steht das unter Energie → Planen in den Hinweisen und auf der Startseite.
- Die neue Prognose gilt überall in der App, auch für den Batterie-Fahrplan und die günstigen Zeitfenster. Ein- und ausschalten kannst du sie unter Energie → Planen, unten in der Karte „Hinweise“.
- Nötig sind drei Wettersensoren mit stündlicher Vorhersage im Attribut `data`, zum Beispiel von der Integration „Deutscher Wetterdienst“. Du trägst sie in der `settings.yaml` unter `entities` ein: `pv_irradiance`, `pv_temperature` und `pv_precipitation`. Ohne sie bleibt die bisherige Prognose.

## 0.63.0

- **Alarmanlage vereinfacht:** Statt drei Reitern gibt es nur noch eine Ansicht. Links steht der Zustand mit dem Schalter „Automatisch“. Ist er aus, erscheint darunter der Schalter „Alarm“ für ein und aus. Rechts stehen alle Türen, Fenster und Melder, oben die, die offen sind oder keine Verbindung haben.
- Zeiten, Nachtmodus, Nachricht, Sirenen, Licht und PIN stellst du einmal unter „Einstellungen“ (Zahnrad) oben rechts ein.
- Neu: **PIN-Steuerung für die Alarmanlage**, ebenfalls unter „Einstellungen“. Beim Einschalten wählst du selbst eine 4-stellige PIN. Ändern und ausschalten geht dort mit der bisherigen PIN.
- Ist sie eingeschaltet, fragt die App die PIN ab, wenn du die Anlage ausschaltest, einen Alarm quittierst oder eine Alarm-Einstellung änderst. Einschalten geht ohne PIN. Für mehrere Einstellungen nacheinander reicht eine Eingabe pro Minute.
- Nach fünf falschen Eingaben musst du warten, zuerst eine Minute, später bis zu fünf Minuten.
- Die PIN gilt nur in dieser App. In Home Assistant selbst und über die Knöpfe in der Nachricht auf dem Handy wird sie nicht abgefragt. Hast du sie vergessen, lösche die Datei `alarm_pin.json` im Konfigurationsordner der App, dann ist die PIN-Steuerung aus.

## 0.62.0

- Neu: **Alarmanlage**. Auf der Startseite steht vorn in der Raumleiste ein Badge mit dem aktuellen Zustand: Anwesend, Wird scharf, Nacht, Abwesend oder Alarm. Bei Alarm blinkt es rot. Ein Tipp öffnet die Ansicht mit drei Reitern:
  - **Anwesend:** wer zu Hause ist und welche Türen, Fenster und Schlösser offen sind.
  - **Abwesend:** alle überwachten Melder mit ihrem Zustand, auch solche ohne Verbindung, und was bei Alarm passiert.
  - **Steuerung:** Schalter für automatisches Scharfschalten nach Anwesenheit, Nachtmodus mit Uhrzeiten, Nachrichten, Sirenen und Licht, dazu die Verzögerungen beim Gehen und Heimkommen und eine Testnachricht.
- In den Reitern Anwesend und Abwesend schaltest du mit einem Tipp zwischen Anwesend, Abwesend und Nacht um. Bei Alarm steht dort „Alarm quittieren“.
- Was überwacht wird, bestimmt in Home Assistant das Label **Alarmanlage**: Neue Melder, Sirenen, Lampen und Kameras mit diesem Label erscheinen von selbst. Melder mit dem zusätzlichen Label **Alarmanlage Außen** schicken nur eine Nachricht.
- Die Logik läuft in Automationen von Home Assistant. Fehlen die Helfer dort, erscheint das Badge nicht. Andere Entitäten trägst du in der `settings.yaml` unter `entities` ein (Schlüssel `alarm_…`).

## 0.61.1

- Behoben: Das Ladeprotokoll fasste mehrere Ladungen zu einer zusammen, wenn der Sitzungszähler der Wallbox sehr kleine Werte meldete oder das Auto gleich nach dem Laden abgesteckt wurde. Summen und Kosten des Monats waren davon nicht betroffen.

## 0.61.0

- Neuer Reiter **Batterie** auf der Seite „Energie“ mit drei Karten:
  - **Batterie-Fahrplan:** zeigt für heute und, sobald die Preise da sind, für morgen, wann die Hausbatterie lädt, hält und entlädt, mit erwartetem Ladestand und Strompreis. Die Vorschau rechnet mit denselben Regeln wie die Automation „Preis-Arbitrage“, dazu mit der PV-Prognose und deinem üblichen Verbrauch. Greift die Automation gerade nicht ein, steht der Grund darüber.
  - **Ersparnis durch die Batterie:** Euro für heute, diesen und den letzten Monat sowie je Tag, getrennt nach Netzstrom und Sonnenstrom. Verluste beim Laden und Entladen sind abgezogen. Die Werte reichen bis zu drei Monate vor den laufenden Monat zurück.
  - **Hausverbrauch:** dein typischer Verbrauch je Stunde und Wochentag aus den letzten vier Wochen, ohne Auto. Mit **Verbrauch lernen** trägt die App alle 15 Minuten den passenden Wert für die Automation ein, statt dass sie mit einer festen Zahl rechnet. Beim Ausschalten kommt der Wert von Hand zurück. Voreingestellt ist aus.
- Neuer Reiter **Ladungen** mit dem Ladeprotokoll des Autos: jede Ladung zu Hause mit Zeit, Kilowattstunden, Kosten, Durchschnittspreis und Sonnenanteil, dazu die Summen des Monats. Ladungen, die älter als neun Tage sind, zeigt die App nur auf die Stunde genau.
- **Kosten je 100 km** erscheinen, sobald unter `entities.car_odometer` ein Kilometerstand eingetragen ist und mindestens 200 km über 14 Tage erfasst sind.
- Einspeisevergütung (8 ct/kWh) und Verlust des Wechselrichters (5 %) für diese Rechnungen stehen in der `settings.yaml` unter `battery_plan`.

## 0.60.0

- Auf der Seite „Auto“ schaltest du jetzt zwischen **Manuell** und **Automatik** um. Manuell lädt wie bisher bis zu deiner Preisgrenze. Die Automatik sucht selbst die günstigsten Viertelstunden bis zur Abfahrt heraus, damit das Auto dann am Ladeziel ist.
- In der Automatik steht an der Stelle der Preisgrenze der **Akkustand**. Trag ihn beim Anstecken ein, danach zählt die Wallbox die geladenen Kilowattstunden mit. Fehlt er, wird mit 30 % gerechnet.
- Fehlen die Preise für morgen noch, wartet die Automatik, solange die Zeit bis zur Abfahrt reicht. Wird es knapp, lädt sie unabhängig vom Preis.
- Die Ladevorschau zeigt den Plan der Automatik. Ladeziel, Abfahrt und Akkugröße liegen dafür jetzt als Helfer in Home Assistant, sofern sie dort angelegt sind.

## 0.59.0

- Die Seite „Energie“ hat einen neuen Reiter **Steuerung** mit drei Karten: **Preis-Arbitrage** (Status, Automation, Batterie halten, Preisspread, Netzladung, Batteriegröße, Min SoC und geschätzter Hausverbrauch), **Batterie (FoxESS)** (Betriebsart, Min SoC am Netz, Zwangsladen und -entladen, Lade- und Entladestrom, Max SoC) und **Lastmanagement** (Hauptschalter, dynamisches Wallbox-Laden, Sofortladen, Netz-Limit und alle Ladeeinstellungen).
- Folgenreiche Änderungen fragen vorher nach, etwa die Betriebsart, das Netz-Limit oder das Ausschalten einer Automation. Mit `system.control_enabled: false` werden die Werte nur angezeigt.
- Die Karten lassen sich wie gewohnt im Layout-Editor anordnen. Abweichende Entitäten trägst du in der `settings.yaml` unter `entities` ein (Schlüssel `ectl_…` und `einfo_…`).

## 0.58.1

- Der Hinweis unter der Ladevorschau nennt das Tibber-Bestpreisfenster nicht mehr, weil es beim Laden nicht mehr zählt. Zusätzlich zur Vorschau kommt nur noch der PV-Überschuss dazu.

## 0.58.0

- Eingestellte Werte zeigen jetzt auf einen Blick, ob sie gerade erreicht sind: grün heißt erreicht, leicht rot heißt noch nicht erreicht. Auf den Seiten Auto und Warmwasser ist zusätzlich die Kachel leicht getönt.
  - **Auto:** Die Preisgrenze ist grün, solange der aktuelle Preis darunter liegt, der PV-Überschuss, sobald genug Sonnenstrom übrig ist, das Ladeziel beim passenden Akkustand und „Fertig bis“, wenn das Ziel laut Vorschau bis zur Abfahrt erreicht wird. Der maximale Strom wird rot, wenn die Wallbox selbst niedriger begrenzt. Die Ein- und Ausschaltzeiten sind rot, solange die Wartezeit läuft.
  - **Wärmepumpe:** Warmwasser-Einstellungen, WW-Modi und Steuerung vergleichen die Temperaturen mit dem Speicher und, während geheizt wird, mit dem Vorlauf.
  - **Räume und Rollos:** Thermostate und Kamin vergleichen mit der Raumtemperatur, die Sonnenautomatik mit der Sonnenhöhe.
- Werte ohne Vergleich bleiben neutral, zum Beispiel Akkugröße, Uhrzeiten des Silentmodus oder ein Akkustand, den das Fahrzeug nicht meldet.

## 0.57.0

- Schnellere Live-Verbindung: Nach dem ersten vollen Stand schickt der Server nur noch die Teile, die sich geändert haben. Bei einem großen Home Assistant waren das bisher rund 70 KB pro Sekunde an jedes Gerät, jetzt meist nur wenige KB. Tablet und Smartphone müssen dadurch viel weniger einlesen.
- Der Server berechnet den Stand pro Durchlauf nur noch einmal statt zweimal.
- Schnelleres Zeichnen der Seiten, gemessen etwa 35 bis 40 Prozent weniger Rechenzeit auf Start- und Energie-Seite: Zahlen-, Uhrzeit- und Datumsformate werden einmal angelegt statt bei jeder Zahl, der Abgleich mit dem bestehenden Seiteninhalt kommt ohne Zwischenkopien aus, und die Karte auf der Startseite misst ihre Größe nur noch, wenn sie sich geändert hat.
- Die Seite erscheint sofort, auch wenn die Schrift aus dem Netz noch lädt.
- Behoben: Unter Einstellungen → Strompreis sprang die Vorschau nach spätestens einer Minute auf den gespeicherten Stand zurück.
- Behoben: Der Browser fragte bei jedem Laden vergeblich nach einem Seitensymbol.

## 0.56.0

- Neuer Hinweis „Wallbox antwortet nicht“: Liefert der Leistungssensor der Wallbox länger als fünf Minuten keinen Wert (unbekannt oder nicht verfügbar), erscheint er in der Karte „Hinweise“, mit Uhrzeit, seit wann. In dieser Lage lädt die Wallbox meist im Failsafe ohne Lastmanagement, und ihre Ladeleistung fehlt im Energiefluss.

## 0.55.0

- Alle Strompreisdiagramme zeigen jetzt den aktuellen Preis als Schild über dem aktuellen Balken: Energie, Startseite, Auto, Warmwasser und Ruhemodus. Das große Diagramm auf der Energie-Seite zeigt ihn zusätzlich oben neben der Überschrift.
- Das Preisdiagramm im Ruhemodus hat Stundenbalken mit dem Preis über jedem Balken und eine Preisachse. Ob Preise über den Balken, an der Achse, beides oder nichts erscheinen und wie viele Stunden es zeigt (4 bis 24), lässt sich einstellen.
- Neuer Reiter Einstellungen → Strompreis mit Vorschau, die jede Änderung sofort zeigt:
  - Farbgebung: drei Stufen nach Drittel des Tages, stufenloser Verlauf, feste Preisgrenzen in ct/kWh oder eine Farbe. Die Farben für günstig, mittel, teuer und den aktuellen Abschnitt sind frei wählbar; „Theme“ nimmt wieder die Farben des Designs.
  - Preise über den Balken, so dicht, wie Platz ist.
  - Ein- und ausschaltbar: aktueller Preis, Linie bei der aktuellen Uhrzeit, Preisachse, Durchschnittslinie, günstigstes Zeitfenster (Länge 1 bis 8 Stunden), teuerste Zeit, blasse Vergangenheit, Preise für morgen, Legende sowie PV-Prognose und Verbrauch im großen Diagramm.
- Die Darstellung der Preisdiagramme ist Teil der Sicherung unter Einstellungen → Layout.

## 0.54.0

- Erinnerungen aus dem Kalender: Steht morgen laut Kalender eine Abfuhr an, erscheint am Vorabend in der Karte „Hinweise“ zum Beispiel „Restabfalltonne rausstellen“. Ganztägige Termine bleiben am Tag selbst bis 10 Uhr stehen. Unter Einstellungen → Hinweise lassen sich eigene Stichwörter anlegen, etwa „Arzt“ 24 Stunden vorher, mit eigenem Text oder ohne. Voreingestellt sind Müll, Abfall, Tonne, Papier, Gelber Sack und Wertstoff, jeweils 8 Stunden vorher.
- Neue Karte „Hochrechnung“ in Energie → Statistik: voraussichtliche Kosten, Netzbezug, PV-Ertrag und Einspeisung für den laufenden Monat und das ganze Jahr. Der Rest des Jahres folgt dem Verlauf des Vorjahres, angepasst an den bisherigen Trend; ohne Vorjahreswerte wird der bisherige Durchschnitt fortgeschrieben.
- Sicherung der Anordnungen: Unter Einstellungen → Layout lädt „Herunterladen“ alle Layouts, die Anordnung innerhalb der Karten, den Energiefluss, eigene Karten, eigene Ansichten und die Kalender-Erinnerungen als Datei herunter. „Datei einspielen“ zeigt zuerst, was darin steckt, und ersetzt die Anordnung erst nach Bestätigung.
- Bei jedem Pull Request prüft jetzt ein automatischer Test im Browser die wichtigsten Seiten auf Tablet und Smartphone, darunter Bearbeiten, eigene Ansichten und die Türklingel. Fehler wie neulich beim Kameras-Badge fallen so vor dem Update auf.
- Eigene Ansichten ohne eigene Smartphone-Anordnung übernehmen auf dem Handy jetzt automatisch die Tablet-Anordnung, statt leer zu bleiben.

## 0.53.0

- Fünf neue Kartentypen für eigene Karten:
  - **Thermostat:** Drehregler mit Soll- und Ist-Temperatur, Knöpfen für wärmer und kälter und Wahl der Betriebsart.
  - **Licht:** jedes Licht mit Schalter und Helligkeitsschieber.
  - **Rollo:** Positionsschieber und Auf, Stopp, Zu.
  - **Medienplayer:** Cover, Titel und Interpret, Zurück, Abspielen/Pause, Weiter, Lautstärke und Stumm.
  - **Wetter:** aktuelles Wetter mit Feuchte und Wind, dazu die Vorhersage für die nächsten Tage oder Stunden.
- Bedingte Karten: Im Karten-Editor legt „Nur zeigen, wenn …“ bis zu fünf Bedingungen fest, etwa „switch.waschmaschine ist on“ oder „sensor.leistung über 100“. Die Karte erscheint nur, wenn alle zutreffen. Im Bearbeitungsmodus bleibt sie blass sichtbar, mit dem Hinweis, ob die Bedingung gerade erfüllt ist.
- „Duplizieren“ im Karten-Editor legt eine Kopie der Karte an und setzt sie auf den nächsten freien Platz der Seite.

## 0.52.0

- Eigene Karten wie in Home Assistant: Im Bearbeitungsmodus öffnet „+ Karte“ jetzt auch „Neue Karte anlegen“. Zur Wahl stehen acht Kartentypen: Entitäten (Liste mit Schaltern), Kacheln, Großer Wert, Anzeige (Halbkreis mit Minimum und Maximum), Verlauf (bis zu sechs Sensoren über 24 Stunden, 7 oder 30 Tage), Schaltflächen, Kamera und Text.
- Entitäten wählst du in einer Suche über alle Entitäten von Home Assistant, nach Name, Bereich oder ID, mit Filter nach Art. Gewählte Entitäten lassen sich sortieren und bekommen auf Wunsch einen eigenen Namen. Entitäten mit dem Label „no_dboard“ bleiben verborgen.
- Eigene Karten lassen sich auf jeder Seite einsetzen, auch auf mehreren. Auf der Karte führt „Bearbeiten“ zurück in den Editor, dort lässt sie sich auch löschen. Schalter und Tasten schalten direkt, ein Tipp auf eine Entität öffnet ihre Details wie überall im Dashboard.
- Eigene Ansichten: In den Einstellungen unter „Layout“ legst du neue Ansichten mit Name und Symbol an. Jede bekommt ein Badge in der Raumleiste und eine eigene Seite, die du mit eigenen Karten füllst. Eine leere Ansicht bietet gleich „Karte hinzufügen“ an.
- Am Smartphone übernimmt „Vom Tablet“ im Bearbeitungsmodus die Tablet-Anordnung der Seite als Ausgangspunkt: Karten untereinander, schmale Karten paarweise nebeneinander. Gespeichert wird mit „Fertig“.

## 0.51.0

- Der Ruhemodus lässt sich gestalten. In den Einstellungen unter „Dieses Gerät“ führt „Ruhemodus gestalten“ zu einer Vorschau. „Anordnen und Elemente wählen“ öffnet dort den gewohnten Bearbeitungsmodus: Elemente verschieben, in der Größe ändern, tauschen und ausblenden. Die Schrift passt sich der Größe an.
- Zur Auswahl stehen Uhrzeit, Datum, Strompreis, Hausverbrauch, Solarleistung, Hausbatterie, Netz (Bezug oder Einspeisung), Kosten heute, Außentemperatur, Auto, nächster Termin und ein Preisband der nächsten zwölf Stunden.
- „+ Karte“ zeigt jetzt auf jeder Seite die ganze Liste der Karten: sichtbare mit Haken, ausgeblendete mit Plus. Ein Tipp blendet ein oder aus.
- Die Anordnung gilt für alle Tablets bzw. alle Smartphones, wie bei den anderen Seiten. Ob und wann der Ruhemodus kommt, bleibt je Gerät einstellbar.

## 0.50.0

- Die Energie-Seite hat jetzt drei Reiter: „Jetzt“ (die bisherige Übersicht), „Planen“ und „Statistik“.
- Unter „Planen“ schlägt die Karte „Günstige Zeitfenster“ vor, wann Waschmaschine, Spülmaschine und das Laden des Autos am günstigsten sind, zum Beispiel „morgen 11:00–13:00 · ca. 0,40 € günstiger als jetzt“. Grundlage sind die Tibber-Preise für heute und morgen und die PV-Prognose. Eigener Sonnenstrom zählt dabei mit der entgangenen Einspeisevergütung. Beim Auto rechnet die Karte mit dem, was bis zum Ladeziel fehlt, und hält „fertig bis“ ein. Ein Preisband zeigt die nächsten Stunden mit den vorgeschlagenen Fenstern.
- Die Karte „Hinweise“ sammelt, was Aufmerksamkeit braucht: Fenster, die seit mehr als zehn Minuten offen sind, während der Raum heizt oder es draußen kalt ist und die Wärmepumpe heizt. Dazu schwache Batterien, Strom, der gleich teuer wird oder gerade teuer ist, und ein Auto, das nicht eingesteckt ist, obwohl bald ein günstiges Ladefenster kommt. Ein Tipp auf einen Hinweis führt zur passenden Seite.
- Unter „Statistik“ stehen Autarkie, Eigenverbrauch, Kosten, Einspeisung, PV-Ertrag und Netzbezug für das laufende Jahr, jeweils verglichen mit dem Vorjahr bis zum gleichen Monat. Ein Diagramm zeigt eine wählbare Kennzahl je Monat gegen das Vorjahr, eine Tabelle alle Monate mit Jahressumme. Die Werte kommen aus der Langzeitstatistik von Home Assistant.
- „Hinweise“ und „Günstige Zeitfenster“ lassen sich auch auf der Startseite einblenden: Bearbeiten, dann „+ Karte“.

## 0.49.0

- Klingelt es an einer Türklingel mit Kamera, öffnet sich auf jedem Display mit offener Seite sofort das Livebild der Klingel, egal welche Seite gerade zu sehen ist. Das Fenster zeigt „Es klingelt“ und versucht, den Ton einzuschalten. Ohne Berührung schließt es sich nach einer Minute wieder. Wer es antippt, behält es offen. Erkannt wird der Besucher-Sensor der Klingel, bei Reolink etwa „Besucher“.
- Neuer Ruhemodus: Nach einigen Minuten ohne Berührung wird das Display schwarz und zeigt nur Uhr, Datum, Strompreis, Hausverbrauch und, solange die Sonne liefert, die Solarleistung. Nachts ist es noch dunkler. Gegen Einbrennen wandert der Inhalt jede Minute ein Stück. Antippen weckt, ohne etwas anderes auszulösen. Klingelt es, wacht das Display von selbst auf.
- Das Tablet geht nicht mehr in den Standby, solange das Dashboard offen ist.
- Waagerechtes Wischen wechselt zwischen Start, Energie, Auto und Wärmepumpe. Raumleiste, Diagramme, Karten und Schieberegler behalten ihr eigenes Wischen.
- In den Einstellungen gibt es den neuen Reiter „Dieses Gerät“. Dort stellst du für jedes Display einzeln ein, nach wie vielen Minuten der Ruhemodus kommt, wann es nachts dunkler wird, ob der Bildschirm wach bleibt, ob das Klingel-Popup kommt und wann es schließt, und ob Wischen die Seite wechselt. Am Tablet sind Ruhemodus und Wachhalten von Anfang an eingeschaltet, am PC nicht.

## 0.48.1

- Am PC lässt sich die Raumleiste jetzt bequem schieben. An Geräten mit Maus oder Touchpad erscheinen am Rand Pfeile, die die Leiste ein gutes Stück weiterschieben. Ziehen mit gedrückter Maustaste schiebt sie ebenfalls, ohne dabei einen Raum zu öffnen. Das Mausrad funktioniert weiterhin. Am Tablet bleibt es beim Wischen, ohne Pfeile.

## 0.48.0

- Die Raumleiste braucht auf dem Tablet nur noch eine Zeile. Wer mehr Räume sehen will, wischt sie seitlich weiter. Ein sanfter Verlauf am Rand zeigt, auf welcher Seite es weitergeht. Die Badges sind dafür etwas größer und leichter zu treffen.
- Auf den Raumseiten rückt der geöffnete Raum in der Leiste automatisch ins Bild. Am Rechner schiebt das Mausrad die Leiste seitlich.
- Eine eigene Anordnung der Raum-Badges bestimmt weiter Reihenfolge und Auswahl, gelesen Zeile für Zeile. Wer die Räume-Karte vorher für zwei Reihen höher gezogen hatte, kann sie jetzt unter „Bearbeiten“ wieder flacher machen.
- Auf dem Smartphone bleibt die Raumleiste wie bisher.

## 0.47.0

- Der Energiefluss wird jetzt direkt auf seiner Karte angeordnet statt in einem eigenen Fenster. Nach „Energiefluss“ liegen über den Kästen Rahmen zum Verschieben und Größe ändern. Die Punkte an den Kanten legen fest, wo eine Leitung anschließt. Ein Tipp auf eine Leitung zeigt oben die Werkzeuge, um sie selbst zu führen, Knickpunkte zu setzen oder zu entfernen.
- Ausgeblendete Kästen kommen über „+ Element“ zurück, „Standard“ lädt die ursprüngliche Anordnung.
- Rückgängig, Abbrechen und Fertig gelten jetzt auch für den Energiefluss. Der eigene Speichern-Knopf entfällt, alles wird zusammen mit „Fertig“ gespeichert.

## 0.46.0

- Auch der Inhalt einer Karte wird jetzt direkt auf der Seite angeordnet. Im Bearbeitungsmodus haben die Karten auf dem Tablet unten den Knopf „Inhalt“. Damit lassen sich ihre Elemente auf der Karte selbst verschieben, in der Größe ändern, tauschen, ausblenden und über „+ Element“ zurückholen, zum Beispiel Titel, Diagramm und Infozeile beim Strompreis oder die Raum-Badges. „Karten“ führt zurück zur Seite.
- Beim Energiefluss öffnet „Energiefluss“ den Editor für Kästen und Leitungen als Fenster über der Seite.
- Rückgängig, Wiederholen, Abbrechen und Fertig gelten für Karten und Inhalte gemeinsam. Gespeichert wird alles mit einem Tipp auf „Fertig“.
- Der alte Layout-Editor in den Einstellungen ist entfernt. Der Reiter „Layout“ erklärt jetzt kurz, wie man direkt auf den Seiten anordnet. Bisher gespeicherte Anordnungen bleiben unverändert erhalten.

## 0.45.0

- Jede Seite lässt sich jetzt direkt dort bearbeiten, wo man gerade ist. Lange auf die Seite drücken, dann erscheint oben rechts „Bearbeiten“. Im Bearbeitungsmodus bleibt die Seite mit echten Daten sichtbar: Karten verschieben, an Rand oder Ecke die Größe ändern, über einer anderen Karte kurz halten tauscht beide Plätze, das Kreuz blendet eine Karte aus.
- Über „+ Karte“ kommen ausgeblendete Karten zurück, „Standard“ lädt die ursprüngliche Anordnung. Rückgängig und Wiederholen merken sich jeden Schritt. Gespeichert wird erst mit „Fertig“, „Abbrechen“ verwirft alles nach einer Rückfrage.
- Bearbeitet wird die Anordnung des Geräts, auf dem man gerade ist: am Tablet die Tablet-Anordnung, am Smartphone die Smartphone-Anordnung. Am Smartphone verschiebt man eine Karte an ihrem Namen, damit die Seite weiter scrollt.
- Mit der Tastatur: Pfeiltasten verschieben die ausgewählte Karte, mit Umschalt ändern sie die Größe, Entf blendet aus, Strg+Z macht rückgängig, Esc bricht ab.
- Der bisherige Layout-Editor in den Einstellungen bleibt vorerst erhalten.

## 0.44.0

- Kameras zeigen jetzt echtes, flüssiges Video per WebRTC, so wie Home Assistant selbst. Dafür nutzt die App das in Home Assistant eingebaute go2rtc, ein eigenes Add-on ist nicht nötig. Das Video kommt direkt von Home Assistant aufs Gerät und ist meist nach ein bis zwei Sekunden da; bis dahin steht ein aktuelles Standbild.
- Kann eine Kamera kein WebRTC oder steht nach acht Sekunden noch kein Bild, zeigt die Karte wie bisher ein Livebild aus Einzelbildern.
- Im Kamera-Popup schaltet ein neuer Knopf den Ton ein und aus. Auf den Karten bleibt das Video stumm.

## 0.43.2

- Kamerabilder erscheinen sofort. Jede Kamera zeigt gleich beim Öffnen ein aktuelles Standbild, bis das Livebild läuft. Das Livebild holt die App jetzt als Folge von Einzelbildern aus Home Assistant. Bisher versuchte Home Assistant es über den RTSP-Strom, was bei Reolink rund 30 Sekunden dauerte oder ganz scheiterte.
- Schlägt ein einzelnes Standbild fehl, bleibt das letzte gute Bild stehen statt einer leeren Fläche.

## 0.43.1

- Der Badge „Kameras“ lässt sich in der Anordnung der Raumkarte auf der Startseite speichern. Bisher kam die Meldung „unbekanntes oder doppeltes Element“, weil die Prüfung beim Speichern den neuen Badge nicht kannte.

## 0.43.0

- **Kameras:** Neben „Energie“ gibt es den Badge „Kameras“, sobald Home Assistant mindestens eine Kamera kennt. Er führt zu einer Seite mit einer Karte je Kamera. Jede Karte zeigt das Livebild, den Raum und „Erkannt“, wenn die Kamera gerade Bewegung oder eine Person meldet. Neue Kameras erscheinen von selbst. Hat eine Kamera mehrere Streams, zeigt die Karte den kleineren und das Popup den größeren; Standbild-Kameras werden übersprungen.
- Ein Tipp auf die Karte öffnet das Popup mit großem Livebild und allen Funktionen des Kamera-Geräts: Erkennung (Bewegung, Person, Fahrzeug …), Steuerung (Licht, Sirene mit Rückfrage), Aktionen (Tasten), Einstellungen (Schalter, Auswahlen, Werte) und Diagnose. Kameras mit Schwenken und Neigen bekommen ein Steuerkreuz im Bild: gedrückt halten bewegt, loslassen stoppt; dazu Zoom. Oben lassen sich HD/SD umschalten, ein Standbild speichern und über das Zahnrad Labels setzen. Ein Tipp auf den Namen einer Funktion öffnet deren eigenes Popup mit Verlauf und Aktivität.
- Das Livebild läuft über die App, nicht direkt über Home Assistant. Kommt kein Livebild an, zeigt die Karte alle zwei Sekunden ein Standbild. Höchstens acht Livebilder laufen gleichzeitig.

## 0.42.0

- **Thermostat-Ansicht:** Das Popup von Thermostaten, etwa den Wall Displays, zeigt jetzt einen runden Bogen wie in Home Assistant. In der Mitte stehen groß die Solltemperatur, darüber ob gerade geheizt wird, darunter Raumtemperatur und Luftfeuchte. Den Sollwert stellt man durch Ziehen am Bogen, mit den Tasten − und + oder mit den Pfeiltasten. Ein Punkt auf dem Bogen zeigt die aktuelle Raumtemperatur. Der Bogen leuchtet orange, solange geheizt wird, und wird grau, wenn das Thermostat aus ist. Darunter liegen große Tasten für die Betriebsart (Aus, Heizen, Automatik …).

## 0.41.0

- **Popup für jede Entität:** Jede Entität im Dashboard öffnet beim Antippen ein Fenster wie der Dialog in Home Assistant, auch solche, die später dazukommen. Lichter mit Helligkeit oder Farbe, Rollläden und Sensoren behalten ihre eigenen Popups. Alle anderen bekommen ein gemeinsames Fenster mit dem Zustand und seit wann er gilt, der passenden Bedienung je Art und dem Zahnrad für die Labels. Darunter stehen „Verlauf anzeigen“ (mit Zeitraumwahl), die Aktivität der letzten 24 Stunden mit dem Auslöser und die Attribute zum Aufklappen.
- Bedienung je Art: Schalter und einfache Lichter (Ein/Aus), Automationen (aktivieren, Ausführen mit Rückfrage), Skripte, Szenen, Tasten, Schlösser (Abschließen, Aufschließen, Öffnen), Ventile, Auswahlen, Zahlen (Schieber und ±), Thermostate (Solltemperatur, Betriebsart, Voreinstellung), Mediaplayer (Ein/Aus, Wiedergabe, Lautstärke, Stumm, Quelle), Ventilatoren und Saugroboter.
- Geöffnet wird das Fenster über einfache Lichter, Automationen, Schlösser in der Sicherheitsliste und alle Geräte in der Gerätekarte (Tipp auf den Namen). Erlaubt sind nur Entitäten, die das Dashboard zeigt, und je Art nur passende Aktionen mit geprüften Werten.

## 0.40.0

- **Labels im Popup setzen:** Die Popups von Rollläden, Lichtern und Sensoren haben oben rechts ein Zahnrad wie in Home Assistant. Es öffnet die Einstellungen der Entität mit allen Labels, die in Home Assistant angelegt sind. Ein Tipp auf ein Label setzt es oder nimmt es weg, gespeichert wird direkt in Home Assistant. Labels, die am Gerät hängen, sind als „vom Gerät“ markiert. Bei `no-dboard` erscheint ein Hinweis, dass die Entität damit im Dashboard ausgeblendet wird. Neue Labels erscheinen nach spätestens einer Minute, neue Entitäten mit Popup bekommen das Zahnrad automatisch.

## 0.39.0

- **Kaminsteuerung im Popup:** Die Kamin-Karte im Wohnzimmer zeigt weiter Ein/Aus, Heizstufe, Solltemperatur, Raum-, Rauchgas- und Leistungswerte sowie die Pellets. Die Kaminsteuerung (Zeitfenster, Einschalten unter, Ausschalten über) steht dort nur noch als eine Zeile mit Zusammenfassung, zum Beispiel „An · 05:00–21:30 Uhr · 22,0–23,5 °C“. Ein Tipp darauf öffnet ein Fenster mit allen Einstellungen. Geschlossen wird es mit ✕, Escape oder einem Tipp daneben.
- Im Standardlayout ist die Kamin-Karte dadurch kürzer, die Automationen stehen auf dem Tablet darunter. Wer die Wohnzimmer-Seite im Layout-Editor angeordnet hat, kann die Kamin-Karte dort verkleinern; das gespeicherte Layout bleibt unverändert.

## 0.38.0

- **Automationen auf den Raumseiten:** Jede Raumseite zeigt die Automationen, die in Home Assistant diesem Raum zugeordnet sind. Weist man eine Automation in Home Assistant einem anderen Raum zu, wandert sie mit. Je Automation steht da, wann sie zuletzt ausgelöst hat oder ob sie gerade läuft. Mit dem Schalter wird sie aktiviert oder deaktiviert. Die Taste ▶ führt ihre Aktionen sofort aus, wie „Ausführen“ in Home Assistant. Damit das nicht versehentlich passiert, fragt der erste Tipp „Sicher?“, erst ein zweiter Tipp innerhalb von vier Sekunden führt aus. Automationen mit dem Label `no-dboard` und solche ohne Raum erscheinen nicht.
- In Räumen mit Standardlayout erscheint die Karte von selbst unter Rollos oder Lichtern. Wer die Anordnung eines Raums im Layout-Editor gespeichert hat, fügt sie dort über „Hinzufügen“ ein; das gespeicherte Layout bleibt unverändert.

## 0.37.1

- **Raumleiste wieder oben:** Die Leiste links aus 0.37.0 ist zurückgenommen. Die Raum-Badges stehen auf der Raumseite wieder über den Karten, die Kaminwerte haben wieder ihre vorherige Größe.

## 0.37.0

- **Räume als Leiste links:** Auf dem Tablet stehen die Raum-Badges auf der Raumseite jetzt untereinander in einer schmalen Leiste am linken Rand statt in zwei Zeilen über den Karten. Der aktuelle Raum ist hervorgehoben, „Energie“ steht abgesetzt ganz unten. Die Karten bekommen dadurch die volle Höhe. Bei sehr vielen Räumen lässt sich die Leiste scrollen. Auf dem Smartphone bleibt die Leiste oben.
- Die Kaminwerte (Raum, Rauchgas, Leistung) sind etwas kompakter, damit Zahl und Einheit auch neben der Leiste in einer Zeile bleiben.

## 0.36.1

- **Vollbildkarte repariert:** Wer eine Personenkarte auf der Startseite zum zweiten Mal öffnete, sah statt der Karte die Raumleiste der Startseite oben am Rand, die Karte blieb leer. Beim Zurückwechseln wurde das Element der Karte versehentlich zur Raumleiste umgebaut und beim nächsten Öffnen wieder eingehängt. Jetzt bleibt die Karte unangetastet und erscheint jedes Mal, auch nach Wechseln über Räume und andere Seiten. Dasselbe galt für die kleinen Karten auf der Startseite.
- Auf der Vollbildkarte bleiben keine Pins mehr stehen, die zu keiner Person gehören. Sie stammten aus den Beispieldaten, die beim Start kurz angezeigt werden.

## 0.36.0

- **Neutrale Standardwerte:** Die Vorgaben für die Tibber-Entitäten heißen jetzt allgemein `sensor.power_zuhause`, `sensor.accumulated_cost_zuhause` usw. Die eigenen Entitäten stehen in der privaten `settings.yaml`; 0.35.1 hat sie dort eingetragen. Wer direkt von einer älteren Version kommt, trägt sie unter `entities` selbst ein.
- Das Festschreiben aus 0.35.1 ist wieder entfernt.

## 0.35.1

- **Vorbereitung für neutrale Standardwerte:** Beim Start trägt die App fünf Tibber-Entitäten (Netzbezug, Einspeisung, Bezug und Einspeisung heute, Kosten heute) in die eigene `settings.yaml` ein, falls sie dort noch fehlen, und zwar mit dem bisher gültigen Wert. Vorhandene Einträge bleiben unverändert. Im Protokoll der App steht danach entweder „In settings.yaml festgeschrieben: …“ oder „alle Einträge stehen schon in settings.yaml“. Diese Version muss einmal gelaufen sein, bevor 0.36.0 installiert wird.

## 0.35.0

- **Statistik-Popup für Sensoren:** Ein Tipp auf einen Sensorwert öffnet seinen Verlauf. Der Zeitraum lässt sich zwischen 24 Stunden, 7 Tagen, 30 Tagen und einem Jahr umschalten, die letzte Wahl bleibt gespeichert. Messwerte wie Temperaturen erscheinen als Linie mit einem Band von Minimum bis Maximum, darunter Minimum und Maximum mit Zeitpunkt, Durchschnitt und Veränderung. Zählerstände wie kWh oder Kosten erscheinen als Balken je Stunde, Tag oder Monat mit Summe und Durchschnitt. Fenster, Türen und andere Ein/Aus-Sensoren bekommen eine Zeitleiste mit Gesamtdauer und den letzten Wechseln. Wer den Finger aufs Diagramm legt, sieht den Wert zu diesem Zeitpunkt.
- Das Popup steckt hinter Temperatur und Luftfeuchte auf den Raumseiten (mit allen Sensoren des Raums), den Kaminwerten, Batterien und Fensterkontakten in den Listen, den Spritpreisen, den Kennzahlen und dem Energiefluss auf der Energie-Seite, den Live-Werten der Wärmepumpe und den Werten beim Auto.

## 0.34.0

- **Popup für Lichter, Dimmer und LED-Streifen:** Ein Tipp auf ein Licht, das mehr als Ein/Aus kann (Lichter-Seite und Raumseiten), öffnet ein Fenster wie in Home Assistant. Es zeigt einen großen Helligkeitsschieber und eine Ein/Aus-Taste. Je nach Licht kommen die Farbtemperatur, die Farbe (Schnellfarben, Farbton, Sättigung) und eine Auswahl der Effekte dazu, etwa bei WLED. Der Schieber färbt sich in der aktuellen Lichtfarbe. Gedimmte Lichter zeigen ihre Helligkeit jetzt auch in der Liste. Lichter, die nur ein- und ausgeschaltet werden können, behalten ihren Schalter ohne Popup.

## 0.33.0

- **Popup für jeden Rollladen:** Ein Tipp auf einen Rollladen (Rollos-Seite und Raumseiten) öffnet ein Fenster wie in Home Assistant: Stand in Prozent, großer Schieber für die Position, Öffnen, Stopp, Schließen und Schnellwerte 0, 25, 75 und 100 %. Bei Gruppen wie „Alle Rollläden“ stehen darunter die einzelnen Rollos mit ihrem Stand.

## 0.32.0

- **Zirkulationspumpe steuern:** Unter Wärmepumpe → Steuerung → Warmwasser lassen sich der Zirkulationsmodus (aus, 1x3 bis 6x3 Minuten, kontinuierlich) wählen und die Pumpe ein- und ausschalten.

## 0.31.1

- **Batterie im Energiefluss mit sichtbarem Füllstand:** Das Batteriesymbol füllt sich jetzt passend zum Ladestand und ist größer. Vier Segmente helfen beim Ablesen, beim Laden erscheint ein Blitz. Die Farbe zeigt den Stand: grün über 30 %, gelb bis 30 %, rot ab 15 % abwärts, grau ohne Wert. Das gilt für alle Energiefluss-Ansichten (Energie-Seite, Startseite, eigene Anordnungen).

## 0.31.0

- **Strompreis-Balken nach Preisstufe eingefärbt:** In allen Preisdiagrammen (Energie-Seite, Startseite, Ladevorschau beim Auto, Warmwasservorschau) sind die Balken jetzt grün (günstiges Drittel), gelb (mittleres Drittel) und rot (teures Drittel). Die Stufen beziehen sich auf die gerade gezeigten Preise, bei „heute und morgen“ auf beide Tage zusammen. Das günstigste Vier-Stunden-Fenster und die Preisspitze sind kräftiger gezeichnet, der aktuelle Zeitpunkt bleibt in der Akzentfarbe. In den Vorschauen bedeutet kräftig „es wird geladen/geheizt“ und blass „nicht“. Unter dem Diagramm steht eine kleine Legende. Die Farben sind als `--p-lo`, `--p-mid` und `--p-hi` hinterlegt, im hellen Design etwas dunkler.

## 0.30.1

- **Rollos- und Lichterliste lesbar:** Die Namen in den Listen waren abgeschnitten („R…“). Die Kacheln sind jetzt breiter (zwei nebeneinander nur, wenn sie wirklich Platz haben), Namen dürfen auf zwei Zeilen umbrechen, und die Pfeiltasten überdecken den Text nicht mehr. Bei den Rollos steht der Raum vorn und der Name des Rollos darunter, weil viele Rollos in Home Assistant gleich heißen. Auch die Gruppen oben (zum Beispiel „Alle Rollläden“) werden nicht mehr abgeschnitten.

## 0.30.0

- **Rollos: Wochentage und Uhrzeit je Tag:** In der Sonnenautomatik wählst du jetzt die Wochentage, an denen automatisch geöffnet und, getrennt davon, an denen geschlossen wird (Mo bis So antippen, der heutige Tag ist umrandet). Beim Öffnen steht unter jedem Tag seine eigene früheste Uhrzeit („nicht vor“), zum Beispiel unter der Woche 06:30 und am Wochenende 09:00. Leer bedeutet keine Grenze. Tage ohne eigene Zeit nutzen die bisherige allgemeine Zeit. Die Meldung in der Karte sagt, wenn Öffnen oder Schließen heute ausgeschaltet ist. Nach Mitternacht zählt für das Schließen noch der Vorabend. Neue Einstellungen `sun_blinds.open_days`, `close_days` und `open_times` in `settings.yaml`.

## 0.29.1

- **Ausnahmen der Rollos mit Raumnamen:** In der Ausnahmenliste der Sonnenautomatik steht jetzt zuerst der Raum und dahinter der Name des Rollos (zum Beispiel „Bastelraum · Tür“). Vorher zeigte die Liste nur den Namen, und viele Rollos heißen in Home Assistant gleich, etwa „Rollladen“. Die Liste ist nach Raum sortiert.

## 0.29.0

- **Garagentor-Ansicht:** Die Raumseite der Garage hat jetzt eine Karte „Garagentor“ mit einem animierten Tor. Die Tor-Segmente fahren beim Öffnen und Schließen sichtbar nach oben und unten, eine Warnlampe blinkt während der Fahrt, dahinter leuchtet es warm, sobald das Tor offen ist. Darunter stehen die Tasten Öffnen, Schließen und Stopp, dazu „Lüften“ und „Halb öffnen“, wenn das Gerät sie hat (zum Beispiel Hörmann-Bridge). Öffnen, Lüften und Halb öffnen verlangen einen zweiten Tipp innerhalb von 5 Sekunden, Schließen und Stopp gehen sofort. Es werden nur Tore (Geräteklasse Garage oder Tor) und ihre eigenen Tasten bedient.
- Die Karte steht im Layout-Editor wie die anderen Raumkarten (verschieben, Größe, „Anordnen ▸“ für Name, Bild und Tasten) und ist in jedem Raum mit Tor verfügbar. Die Laufzeit der Animation ist geschätzt, wenn Home Assistant keine Zwischenposition meldet.

## 0.28.0

- **Rollos: Ausnahmen getrennt für Öffnen und Schließen:** In der Ausnahmenliste der Sonnenautomatik hat jedes Rollo jetzt zwei Schalter, einen für „Öffnen“ und einen für „Schließen“. So kann ein Rollo zum Beispiel abends mitschließen, morgens aber geschlossen bleiben. Bisherige Ausnahmen gelten weiter für beide Richtungen, bis du einen Schalter änderst. Neue Einstellungen `sun_blinds.exclude_open` und `sun_blinds.exclude_close`.

## 0.27.0

- **Rollos: Öffnen und Schließen getrennt:** Die Sonnenautomatik hat jetzt zwei eigene Schalter, „Öffnen automatisch“ und „Schließen automatisch“, mit je eigenen Einstellungen. Du kannst zum Beispiel nur abends automatisch schließen und morgens von Hand öffnen. Der gemeinsame Schalter oben ist weg. Wer die Automatik bisher an hatte, behält sie für beides, bis er einen der Schalter ändert. Neue Einstellungen `sun_blinds.open_enabled` und `sun_blinds.close_enabled` in `settings.yaml`.

## 0.26.0

- **Raum-Badges mit weniger Rand und größer:** Bei eigener Anordnung der Raum-Badges ist der Rand um die Karte „Räume“ deutlich kleiner geworden (Badges reichen bis fast an die Kartenränder und an die Ränder der Seite). Dadurch passen höhere Badges in die Karte. Schrift und Symbol sind größer. Die Höhe stellst du im Layout-Editor ein (Anordnen ▸ bei „Räume“) oder über eine höhere Karte „Räume“ im Start-Layout.

## 0.25.1

- **Entfernte Badges im Layout-Editor:** Hatte eine gespeicherte Anordnung der Raum-Badges noch Einträge für Heizung, Tavascan oder ausgeblendete Räume, tauchten sie im Editor weiter auf. Solche Einträge werden jetzt ignoriert und beim nächsten Speichern entfernt. Der Rest der Anordnung bleibt erhalten.

## 0.25.0

- **Räume umbenennen und ausblenden:** Neu in `settings.yaml` unter `home.rooms` (je Raum `name` und `hidden`). Voreingestellt: „Wohnzimmer“ heißt jetzt „Wohnen“, „Kinderzimmer“ „Kind“, „Schlafzimmer“ „Schlafen“ und „Bastelraum“ „Basteln“. Der Raum „unklar“ ist ausgeblendet, samt Badge, Raumseite und Eintrag im Layout-Editor. Die Slugs bleiben gleich, gespeicherte Layouts und Links gelten weiter.
- Die Badges „Heizung“ und „Tavascan“ sind aus der Raumleiste entfernt. Die Seiten Auto und Wärmepumpe bleiben über das Hauptmenü erreichbar.

## 0.24.0

- **Raum-Badges frei anordnen:** Die Badges im Abschnitt „Räume“ der Startseite (alle Räume plus Energie, Heizung und Tavascan) haben im Layout-Editor jetzt den Knopf „Anordnen ▸“. Jedes Badge lässt sich frei verschieben, in der Größe ändern, mit einem anderen tauschen oder ausblenden. Neue Räume tauchen im Editor automatisch auf. Ohne eigene Anordnung bleibt die Leiste wie bisher, auf dem Smartphone und über den Reitern der Raumseiten ebenfalls. Gespeicherte Anordnungen bleiben beim Update erhalten.

## 0.23.0

- **Elemente der Raumkarten anordnen:** Im Layout-Editor hat jede Karte einer Raumseite (Klima, Lichter, Rollos, Geräte, Kamin) jetzt den Knopf „Anordnen ▸“, wie bei den anderen Seiten. Die Elemente (zum Beispiel Titel, Temperatur, Luftfeuchte, Fernseher, Schalter, Heizstufe, Kaminsteuerung) lassen sich frei verschieben, vergrößern, tauschen und ausblenden. Jeder Raum hat dafür seine eigene Anordnung. Auf dem Smartphone bleibt die Karte wie bisher.
- Gespeicherte Anordnungen bleiben beim Update erhalten. Im Editor entspricht die Größe der Raumkarten jetzt genau der echten Seite (Reiterleiste mit eingerechnet).

## 0.22.2

- **Raumtemperatur und Luftfeuchte für alle Räume:** Technische Temperaturen zählen nicht mehr zur Raumluft (Prozessor, Funkmodul, Server, Gateway, Ofen, Wechselrichter …) und auch keine Diagnose-Entitäten. Das betraf zum Beispiel Büro, HWR und ControlRoom, wo Gerätetemperaturen in den Durchschnitt flossen. Räume ohne Sensor zeigen weiter „–“.
- **Fernseher nur einmal:** Taucht ein Fernseher in Home Assistant mehrfach auf (Music-Assistant-Spiegel, Cast, zweite Integration), zeigt die Geräte-Karte nur den echten Fernseher (device_class tv) des Raums. Lautsprecher mit anderem Namen, etwa ein Echo, bleiben erhalten.

## 0.22.1

- **Raumtemperatur im Wohnzimmer:** Dort zählt jetzt nur der Sensor `sensor.wohnzimmer_blu_ht_temperature` statt des Durchschnitts aller Temperatursensoren im Raum (Aduro-Schacht- und Rauchgastemperatur flossen bisher mit ein). Liefert der Sensor keinen Wert, wird wie bisher gemittelt. Für weitere Räume lässt sich ein fester Sensor in `settings.yaml` unter `home.room_temp` eintragen (Raum-Name in Kleinbuchstaben, z. B. `kueche: sensor.kueche_temperatur`); ein leerer Eintrag schaltet den festen Sensor ab.

## 0.22.0

- **Geräte auf den Raumseiten:** Jeder Raum bekommt eine Karte „Geräte“ mit allem, was sich in Home Assistant im Raum steuern lässt. Fernseher und Lautsprecher: Ein/Aus, Quelle, Lautstärke, Stumm, Wiedergabe und Titelwechsel (nur was das Gerät kann). Dazu Schalter, Ventilatoren, Auswahlfelder, Zahlenwerte, Thermostate, Szenen und Skripte. Nicht erreichbare Geräte sowie Konfigurations- und Diagnose-Entitäten (Neustart, Firmware …) und der Kamin (hat seine eigene Karte) werden ausgeblendet; Geräte mit dem Label `no-dboard` bleiben versteckt.
- Sicherheit: Der Server führt nur Aktionen aus, die zu einem angezeigten Gerät passen (zum Beispiel nur eine Quelle aus der Quellenliste, Zahlen nur in den Grenzen aus Home Assistant). Beliebige Dienstaufrufe gibt es weiterhin nicht.
- Layout: Neue Karte „Geräte“ im Layout-Editor jedes Raums, die Standardlayouts berücksichtigen sie. Wurde ein Raum schon angepasst gespeichert, muss die Karte einmalig aus „Ausgeblendet“ hinzugefügt werden.

## 0.21.0

- **Sonnenautomatik für die Rollos:** Neue Karte „Sonnenautomatik“ auf der Rollos-Seite. Alle Rollläden werden anhand der Sonnenhöhe automatisch geöffnet (morgens ab einer einstellbaren Höhe, optional nicht vor einer Uhrzeit) und geschlossen (abends unter einer einstellbaren Höhe). Mit Live-Sonnenstand, Anzeige der Schwellen, letzter Auslösung, Ausnahmen pro Rollo und Knöpfen „Jetzt alle öffnen/schließen“. Die Automatik ist standardmäßig aus, löst nur beim Überschreiten der Schwelle einmal aus und steuert nur Rollos aus der Rollo-Liste (keine Gruppen).
- Neuer Knopf „Alle öffnen“ in der Rollos-Liste.
- Layout: Die neue Karte heißt im Editor „Sonnenautomatik“. Wurde die Seite „Liste · Rollos“ bereits angepasst gespeichert, muss die Karte einmalig aus „Ausgeblendet“ hinzugefügt werden.

## 0.20.2

- **Jeder Raum im Layout-Editor:** Unter „Räume“ gibt es für jeden Raum eine eigene Seite (Wohnzimmer, Küche, …), die einzeln angeordnet, vergrößert, getauscht und ausgeblendet werden kann, für Tablet und Smartphone. Neue Räume aus Home Assistant erscheinen dort automatisch. Räume ohne Kamin haben ein eigenes Standardlayout ohne Lücke. Gespeicherte Layouts bleiben beim Update erhalten.

## 0.20.1

- **Raumseite:** Kaminlicht steht jetzt bei den Lichtern. Die Kaminsteuerung ist in die Kamin-Karte gewandert (spart Platz), die Kamin-Karte liegt ganz rechts. Die Layout-Karte „Kaminsteuerung“ entfällt, die Raumseite hat jetzt vier Karten.

## 0.20.0

- **Raumseite Wohnzimmer:** Neue Ansicht mit Klima (Temperatur, Luftfeuchte, Fenster, Lichter), Lichter (auch das Kaminlicht) und Rollos des Raums zum Schalten und der **Kamin-Karte** (Pelletofen) ganz rechts mit Ein/Aus, Heizstufe, Solltemperatur, Raum-, Rauchgas- und Leistungswerten und Pelletstand.
- **Kaminsteuerung** unten in der Kamin-Karte: Automatik an/aus, Zeitfenster (Start/Ende), Einschalten unter und Ausschalten über Temperatur, mit 24-Stunden-Leiste und Temperaturleiste. Schreibt in deine vorhandenen Helfer, die Automation bleibt wie sie ist.
- Die Raumseite ist im Layout-Editor änderbar (Seite „Raum“, Tablet und Smartphone). Die Kamin-Karte erscheint nur im Raum des Kamins.
- Sicherheit: Schalten nur für die eingestellten Kamin-Entitäten, Zahlen nur innerhalb der Grenzen aus Home Assistant, Einschalttemperatur muss unter der Ausschalttemperatur liegen.
- Einstellung `home.fireplace` in settings.yaml (optional): Standard sind die Entitäten des Aduro H3 und der Kaminsteuerung (`room`, `name`, `power`, `state`, `level`, `target`, `temp`, `sensor`, `pellets`, `smoke`, `power_kw`, `auto`, `start`, `end`, `temp_on`, `temp_off`). Leer gelassene Einträge blenden den Teil aus.

## 0.19.3

- **Unteransichten im Layout-Editor:** Die Seiten Lichter, Rollos, Sicherheit, Batterien und Kalender lassen sich jetzt wie alle anderen Seiten im Layout-Editor (Tablet und Smartphone) anordnen, vergrößern, tauschen und ausblenden. Bisher festes Layout, jetzt Standard wie vorher. Die Kopfzeile mit Zurück-Button bleibt fest. Bereits gespeicherte Layouts bleiben beim Update unverändert.

## 0.19.2

- **Rollo-Gruppen auf der Rollos-Seite:** Cover-Gruppen wie „Alle Rollläden“ (auch ohne Raum) erscheinen oben als eigene Zeile mit Öffnen und Schließen. Gruppen zählen nicht doppelt in der Kachel „Rollos offen“ und nicht in „Alle schließen“.

## 0.19.1

- **Layout-Editor:** Die Beschriftung der Karten steht jetzt oben (mit Abstand zum ✕), der Button „Elemente anordnen“ bleibt unten und überdeckt sie nicht mehr.

## 0.19.0

- **Ein einheitliches, viermal feineres Raster überall:** Karten auf allen Seiten (Tablet und Smartphone) lassen sich in Schritten von einem Viertel der früheren Zelle verschieben und in der Größe ändern. Die Elemente innerhalb einer Karte und das Energiefluss-Diagramm nutzen jetzt ebenfalls ein feines 48 x 48 Raster. Deine bisher gespeicherten Layouts werden beim Start automatisch umgerechnet und sehen danach genauso aus wie vorher; die alte Datei bleibt in der Sicherung `settings.backup-<Version>.yaml` erhalten.
- **Tauschen statt Tetris:** Zieht man eine Karte oder ein Element ruhig über eine andere und hält kurz, tauschen beide ihre Plätze (Position und Größe). Beim Loslassen über einer markierten Karte geschieht es sofort. Passt etwas nicht, gleitet es an der Kante entlang statt hängenzubleiben.
- **Größe ändern von der rechten Kante, der unteren Kante oder der Ecke.** Der Editor zeigt die Seite maßstabsgetreu, auch die Fläche der Elemente in einer Karte entspricht genau dem, was später angezeigt wird.
- **„Elemente anordnen“ jetzt auch für die Karten der Startseite:** Personen, Status, Uhr und Spritpreise, Vertretungsplan, Termine und Strompreis.
- Deine Einstellungen bleiben bei Updates erhalten.

## 0.18.2

- **Haus-Ring moderner:** Der Ring um den Hausverbrauch ist jetzt deutlich dünner, mit kleinen Lücken zwischen den Anteilen (PV, Batterie, Netz) und etwas Luft zum Innenkreis. Gilt für Start- und Energie-Seite.

## 0.18.1

- **Flussdiagramm der Startseite hat jetzt ein eigenes Layout:** Der Editor (Einstellungen → Layout → Start → „Elemente anordnen“) zeigt die echte Größe der Karte auf der Startseite und speichert getrennt (`display.flow_start`). Die Anordnung der Energie-Seite bleibt unberührt. Solange du für die Startseite nichts gespeichert hast, gilt wie bisher die Anordnung der Energie-Seite. Deine gespeicherten Einstellungen bleiben bei Updates erhalten.

## 0.18.0

- **Termine auf der Startseite aus deinen HA-Kalendern:** Die Karte zeigt die nächsten Termine (Heute, Morgen, Wochentag, Uhrzeit oder ganztägig). Welche Kalender, steht in `settings.yaml` unter `home.calendars` (bis zu 8). Gleiche Termine in mehreren Kalendern erscheinen einmal.
- **Kalenderseite:** Ein Tipp auf die Termine-Karte öffnet eine Monatsansicht mit farbigen Terminen je Kalender. Ein Tipp auf einen Tag zeigt rechts dessen Termine, auf dem Handy darunter. Vor und zurück bis zum laufenden Monat und etwa zwei Monate voraus.

## 0.17.2

- **Karten laden wieder:** OpenStreetMap sperrte die Kacheln im Browser hinter dem HA-Ingress („Access blocked“), CARTO verlangt einen Schlüssel. Der Server holt die Kacheln jetzt selbst (mit erkennbarem User-Agent, zwischengespeichert) und reicht sie weiter. In dunklen Themes sind sie abgedunkelt. Eigener Kartenanbieter weiter über `home.map_tiles`.
- **Spritpreise:** Diesel und Super kommen aus deinen Sensoren, Einstellung unter `home.fuel` (`diesel`, `super`, `place`).
- **Personen:** Auf der Startseite steht nur der Vorname, damit nichts abgeschnitten wird.
- Der Ortsname bei einer Person steht nicht mehr doppelt da.

## 0.17.1

- Version für den Kartenfix aus 0.17.0 (damit HA das Update erkennt). Der Fix selbst steht unter 0.17.2.

## 0.17.0

- **Raumstrategie mit echten Daten:** Die Startseite zeigt jetzt deine Bereiche aus Home Assistant als Raum-Badges (Temperatur und Licht-an-Anzeige), dazu echte Lichter, Rollos, Fenster/Türen/Schlösser/Tore und Batterien. Eine Entität gehört zum Bereich der Entität, sonst zu dem ihres Geräts.
- **Label `no-dboard` blendet aus:** Entitäten oder Geräte mit diesem Label erscheinen nirgends und lassen sich auch nicht schalten. Versteckte und deaktivierte Entitäten ebenso.
- **Lichter und Rollos schalten** auf den Listenseiten, auch „Alle ausschalten“ und „Alle schließen“. Der Server führt nur Lichter und Rollos aus, die gerade in der Liste stehen (keine beliebigen Dienste), und beachtet den Schalter `system.control_enabled`.
- **Personen:** Kürzel und Farbe je Person in `settings.yaml` unter `home.persons`, die Schwelle für „Batterie schwach“ unter `home.battery_low` (Standard 20 %).
- **Vertretungsplan aus deinem Schul-Scraper:** Die Karte liest den Sensor mit dem Attribut `vertretungen` (Stunde, Fach, Raum, Info). Der Tag steht als Heute, Morgen oder Datum dran. Der Änderungs-Hinweis (`binary_sensor` Änderung offen) zeigt „Neu · quittieren“, ein Tipp startet genau das eingestellte Quittier-Skript. Einstellung unter `home.school`.
- Noch ohne echte Daten: Meldungen der Schule, Spritpreise, Termine (folgt).

## 0.16.0

- **Neue Startseite (Vorschau mit Beispieldaten):** Räume als Badges oben, Personen, Uhr mit Spritpreisen, Status-Kacheln, Vertretungsplan mit Meldungen, Energiefluss, Strompreis, Termine und drei Personenkarten. Die Seite ist komplett über den Layout-Editor anpassbar.
- **Listenseiten:** Ein Klick auf Lichter, Rollos, unsicher oder Batterien schwach öffnet die Liste. Lichter und Rollos lassen sich dort schalten (in der Vorschau nur zum Ausprobieren).
- **Vollbildkarte:** Ein Klick auf eine Personenkarte öffnet die Karte zum Zoomen und Verschieben (Leaflet lokal, Kacheln von OpenStreetMap ohne Schlüssel, in dunklen Themes abgedunkelt). Eigener Kartenanbieter über `home.map_tiles`.
- **Menü:** „Übersicht“ heißt jetzt „Energie“, die Startseite ist neu dazugekommen. Verbindungsstatus oben als Punkte.
- **Eigene Einstellungen bleiben bei Updates erhalten:** Passt nach einem Update ein gespeicherter Teil nicht mehr, gilt nur dafür wieder der Standard, nicht für die ganze Datei. Bei jeder neuen Version entsteht eine Kopie `settings.backup-<Version>.yaml`.
- Energiefluss-Knoten mit schmaler Breite kürzen Beschriftungen nicht mehr ab.

## 0.15.3

- **Preisgrenze (Auto) lässt sich in 1-ct-Schritten ändern** statt in 0,5 ct.

## 0.15.2

- **Editor „Elemente anordnen“ zeigt jetzt das echte Bild:** Bei Auto > Ladeeinstellungen sind die Kacheln im Start-Layout nicht mehr über die ganze Kartenhöhe gestreckt, sondern lassen unten wie in der Karte selbst Platz frei.

## 0.15.1

- **Elemente anordnen jetzt auch für die übrigen Karten (Tablet).** Zusätzlich verfügbar: Übersicht (Kennzahlen, Energiefluss, Strompreis), Auto > Ladevorschau, Wärmepumpe > Statistik (Kacheln, Tagesverbrauch, Stromverteilung), Warmwasser (Speicher, Einstellungen, Vorschau), WW-Modi (Status und alle Modus-Karten) und Steuerung (alle Gruppen). Ohne eigene Anordnung bleibt alles wie bisher, Smartphone unverändert. Der Layout-Editor selbst ist nicht anordnbar.

## 0.15.0

- **Elemente innerhalb von Karten frei anordnen (Tablet).** Im Layout-Editor hat eine Karte mit „Elemente anordnen ▸" ein eigenes 24 × 24 Raster, in dem sich ihre Bestandteile ziehen, in der Größe ändern, ausblenden und wieder einblenden lassen. Ohne eigene Anordnung bleibt alles wie bisher, „Auf Standard zurücksetzen" geht je Karte. Auf dem Smartphone ändert sich nichts. Verfügbar für: Auto > Fahrzeug, Auto > Ladeeinstellungen, WP Live > Status, WP Live > Letzte 24 Stunden und Einstellungen > Design.
- **Einstellungen-Seite (Themes) ist jetzt wie die anderen Seiten im Layout-Editor anordnbar** (Seite „Einstellungen · Themes").

## 0.14.2

- **Energiefluss-Editor: jede Leitung ist direkt antippbar.** Eine Leitung antippen wählt sie aus (gestrichelt hervorgehoben), danach lässt sie sich selbst führen, ändern oder auf automatisch zurücksetzen. Das Antippen des Elements funktioniert weiterhin. Wo mehrere Leitungen dieselbe Strecke teilen, wählt der Tipp die oberste; dann einfach näher am Element tippen oder das Element selbst antippen.

## 0.14.1

- **Autoseite: zurück auf den Stand vor 0.12.0.** Ladevorschau wieder mit einem Diagramm, keine eigenen Ladewerte für morgen mehr und keine automatische Übernahme um Mitternacht. Bereits gespeicherte Werte für morgen werden ignoriert.

## 0.14.0

- **Energiefluss: Leitungen selbst führen.** Im Layout-Editor (Energiefluss > Elemente anordnen) ein Element antippen und „Leitung selbst führen" wählen. Die Eckpunkte der Leitung erscheinen als grüne Punkte, die du ziehen kannst. „+ Punkt" fügt einen weiteren Punkt ein, „Punkt entfernen" löscht den gewählten, „Automatisch" stellt die automatische Führung wieder her. Die Leitung läuft rechtwinklig durch alle Punkte (bis zu 8 pro Leitung).
- **Feineres Raster für den Energiefluss:** 24 × 24 statt 12 × 12 Zellen, Punkte rasten auf halbe Zellen. Bereits gespeicherte Anordnungen werden automatisch umgerechnet und sehen unverändert aus.

## 0.13.1

- **Energiefluss: Leitungen laufen um die Elemente herum.** Sie schneiden kein Element mehr und gehen nicht durch eines hindurch. Die Wege sind rechtwinklig, beginnen und enden senkrecht an einer Kante (bei Bedarf von unten oder oben), haben möglichst wenige Knicke und teilen sich gemeinsame Strecken. Ohne Hindernis sieht es aus wie bisher.
- **Anschlussseite frei wählbar.** Im Layout-Editor (Energiefluss > Elemente anordnen) hat jedes Element, auch das Haus, an allen vier Kanten einen Punkt. Antippen legt fest, an welcher Seite die Leitung andockt, nochmal antippen = automatisch. Ist die gewählte Seite zugebaut, wählt die Automatik.

## 0.13.0

- **Energiefluss passt sich der Karte an.** Statt eines festen Quadrats, das in breiten Karten winzig wurde, sitzen PV, Netz, Haus, Wärmepumpe, Batterie, Auto und Restliches Haus jetzt auf einem Raster und füllen die ganze Karte. Breite, flache Karten bekommen automatisch Quellen links, Haus in der Mitte und Verbraucher rechts, hohe Karten wie bisher Quellen oben und Verbraucher unten.
- **Elemente selbst anordnen:** Einstellungen > Layout > Seite Übersicht, dort in der Karte Energiefluss auf „Elemente anordnen“ tippen. Elemente ziehen und in der Größe ändern, ausblenden und wieder einblenden. Die Leitungen mit dem Lichtstrahl folgen automatisch, die Vorschau zeigt die Live-Werte. Gespeichert in `settings.yaml` unter `display.flow` und serverseitig geprüft, „Auf Standard zurücksetzen“ stellt alles wieder her.
- Auf dem Smartphone bleibt es bei der Liste.

## 0.12.0

- **Autoseite: Ladevorschau für heute und morgen** als zwei Diagramme nebeneinander (auf dem Handy untereinander), jedes mit eigener Preisgrenze und Leistung.
- **Eigene Ladewerte für morgen.** In den Ladeeinstellungen oben zwischen Heute und Morgen umschalten. Für morgen einstellbar: Preisgrenze, Maximalstrom, Sofortladen, Ladeziel und Fertig bis. Nicht geänderte Felder übernehmen den Stand von heute, „Wie heute“ verwirft die Eingaben.
- Um Mitternacht übernimmt die App die Werte für den neuen Tag: Preisgrenze, Maximalstrom und Sofortladen werden in den Home-Assistant-Helfern gesetzt (nur freigegebene Helfer, mit den üblichen Grenzen), Ladeziel und Fertig bis in den App-Einstellungen. Danach ist der Eintrag gelöscht. Die Vorschau rechnet nach Mitternacht mit den Werten von morgen und der Abfahrt am nächsten Morgen.

## 0.11.1

- **Strompreisdiagramm der Übersicht zeigt heute und morgen zusammen** (sobald die Preise für morgen da sind), die Knöpfe Heute/Morgen entfallen. Bestpreis-Fenster je Tag, Verbrauch nur für heute, Antippen funktioniert über beide Tage.

## 0.11.0

- **Layout-Editor** unter Einstellungen > Layout. Für Tablet und Smartphone getrennt, je Seite (Übersicht, Auto und die fünf Wärmepumpen-Reiter): Karten per Ziehen verschieben, mit der Ecke unten rechts in der Größe ändern, mit dem Kreuz ausblenden und über die Schaltflächen wieder einblenden. Speichern gilt sofort für alle Displays, „Auf Standard zurücksetzen“ stellt die Seite wieder her.
- Gespeichert wird in `settings.yaml` unter `display.layout`. Der Server prüft Seiten, Karten, Raster und Überlappungen. Zugriff weiter nur über Ingress.

## 0.10.3

- **Einstellungen auf dem Smartphone.** Die Theme-Auswahl zeigt die Vorschauen in zwei Spalten und scrollt. Damit sind alle Seiten fürs Handy angepasst.

## 0.10.2

- **Wärmepumpe auf dem Smartphone.** Alle fünf Reiter (Live, Statistik, Warmwasser, WW-Modi, Steuerung) sind für das Handy angepasst: Karten stehen untereinander und scrollen, die Reiterleiste lässt sich seitlich wischen, die Rückfrage vor kritischen Änderungen füllt den ganzen Bildschirm.
- Auf dem Tablet sitzen die Karten dieser Seite jetzt auf einem feineren Raster (12 Zeilen). Die Ansicht bleibt ohne Scrollen, die Steuerung und die Warmwasser-Karten sehen fast wie bisher aus.

## 0.10.1

- **Auto auf dem Smartphone.** Fahrzeug, Ladeeinstellungen (Plus und Minus in zwei Spalten) und Ladevorschau stehen untereinander und scrollen. Auf dem Tablet sieht die Seite aus wie bisher, die Karten sitzen jetzt auf dem Raster (Fahrzeug etwas breiter, Ladeeinstellungen etwas schmaler).
- Auf dem Smartphone wachsen Karten mit ihrem Inhalt, wenn die Rasterhöhe nicht reicht.

## 0.10.0

- **Raster-Layout als Grundlage für ein frei einstellbares Layout.** Die Übersicht besteht jetzt aus Karten (4 Kennzahlen, Energiefluss, Preisdiagramm), die auf einem Raster sitzen. Auf dem Tablet sieht sie aus wie bisher. Später kommen weitere Seiten und ein Editor zum Verschieben und Vergrößern der Karten dazu.
- **Smartphone-Ansicht (erster Schritt: Übersicht).** Nur auf einem schmalen Touch-Bildschirm (bis 600 px Breite) schaltet die App um: kompakte Kopfzeile, untere Navigation, Karten untereinander, senkrechtes Scrollen. Der Energiefluss erscheint dort als gut lesbare Liste statt als Diagramm. Tablets und Desktop-Fenster bleiben unverändert. Zum Testen am Computer: im Browser `localStorage.setItem('bed.layout','phone')` und neu laden (`'tablet'` oder Eintrag löschen schaltet zurück).
- Auto, Wärmepumpe und Einstellungen zeigen auf dem Smartphone vorerst einen Hinweis und folgen in den nächsten Schritten.

## 0.9.3

- **Akkustand-Regler wieder entfernt.** Der Schieberegler auf der Seite Auto, die Schätzung mit geladener Energie und die zugehörigen Einstellungen sind raus, die Kachel Reichweite ist zurück. Der Akkustand kommt wieder nur aus dem Home-Assistant-Helfer, die Ladevorschau rechnet ohne Wert mit 30 %. Der Wallbox-Zählerstand behält eine Nachkommastelle.

## 0.9.2

- **Begrenzung der Wallbox wird erkannt**, egal ob sie in der KEBA-App oder in der App eingestellt ist: Fordert die Automation den Höchststrom an (Sofortladen oder Preis unter der Grenze) und die Wallbox gibt weniger frei, merkt sich die App diesen Wert (Datei `wallbox_limit.json`, nach 2 Minuten stabiler Messung, wird bei der nächsten Ladung neu gemessen). Die Ladevorschau rechnet dann mit der echten Leistung (z. B. 7,4 kW statt 11 kW) und die Kachel "Maximaler Strom" zeigt die Begrenzung.

## 0.9.0

- **Einstellungen mit Untermenü:** Oben steht eine Leiste für die Bereiche (jetzt: Themes), weitere folgen.
- **Themes:** Die Seite zeigt alle Themes als Vorschau-Kacheln. Antippen wechselt sofort für alle Ansichten und wird gespeichert (gilt damit auch auf anderen Displays).
- Zwei neue Themes: **Liquid Glass** (Milchglas mit Unschärfe auf farbigem Verlauf, runde Knöpfe, iPhone-Stil) und **Jarvis** (Hologramm-HUD in Cyan mit Raster, Eckklammern, Leuchteffekten und Versalien).
- Bisherige Themes bleiben: Nachtblau, Anthrazit, OLED, Wald, Glut, Hell.

## 0.8.0

- **Übersicht neu aufgebaut:** Energiefluss und Strompreis-Diagramm stehen gleich groß nebeneinander. Das Flussdiagramm hat ein hohes Format bekommen (Quellen oben, Haus in der Mitte, Verbraucher unten) und ist dadurch deutlich größer. Oben stehen die vier Tageswerte.
- Das Preis-Diagramm zeigt jetzt auch die **PV-Prognose** (Fläche) und den **Verbrauch** (Linie, nur heute) auf einer kW-Achse rechts. Chips schalten Preis, PV-Prognose und Verbrauch einzeln ein und aus, Antippen zeigt Preis, Prognose und Verbrauch zur gewählten Viertelstunde.
- Neue Einstellung `entities.pv_forecast_series`: Die Prognose-Kurve kommt aus dem Attribut `watts` von `sensor.solar_forecast_ost_raw` und `sensor.solar_forecast_west_raw` (beide werden addiert).
- Alle Knöpfe (Hauptmenü, Untermenüs der Wärmepumpe, Plus und Minus, Auswahlknöpfe, Diagramm-Chips, Setzen und Abbrechen) sind jetzt plastisch: erhaben wie Tasten, der gewählte Knopf ist eingedrückt und leuchtet in der Akzentfarbe. Funktioniert in allen Farbschemata.
- Entfernt von der Übersicht: Karten Wallbox, Batterie, Wärmepumpe und das Tagesverlauf-Diagramm. Ihre Werte stehen im Flussdiagramm, die Wallbox hat die Seite Auto.

## 0.7.0

- **Warmwasser:** Neuer Wert **Günstigste Stunden**. Die Automatik heizt zusätzlich in den günstigsten so vielen Stunden jedes Tages (`ww_auto.plan_hours`, Standard 0 = aus, deine bisherige Einstellung bleibt unverändert).
- Der Reiter Warmwasser ist wie die Seite Auto aufgebaut: links der Speicher mit Temperatur, rechts Schalter und alle Einstellwerte (neu auch die Umschaltsperre), unten das große Vorschau-Diagramm mit Strompreisen von heute und morgen, geplanten Heizzeiten, Preisgrenze, Jetzt-Markierung und dem geplanten Verlauf der Solltemperatur.

## 0.6.1

- Neuer Button **Zurück** oben links in der App. Er öffnet das Home-Assistant-Dashboard `/dashboard-strategy`. Das Ziel stellst du mit `system.back_url` in `settings.yaml` ein, leer blendet den Button aus. Erlaubt sind nur Pfade im selben Home Assistant (beginnen mit `/`).

## 0.6.0

- Neue Seite **Auto**: Tavascan-Bild mit Akkustand, Reichweite und Zustand der Wallbox (kein Auto, angesteckt, bereit, lädt), alle Ladeeinstellungen der Lastmanagement-Automation zum Verstellen (Lastmanagement, Sofortladen, Preisgrenze, PV-Überschuss, maximaler Strom, Ein-/Ausschaltverzögerung) und eine **Ladevorschau** bis zur Abfahrt mit Preisbalken, Preisgrenze, geplanten Ladezeiträumen und Kosten.
- Ladeziel, Abfahrtszeit (Standard 08:00) und Akkugröße stellst du auf der Seite ein (`car` in `settings.yaml`). Der Strom bleibt auf 6 bis 16 A (11 kW) begrenzt, die Freigabe der Wallbox setzt nur die Automation.
- Ältere Installationen: Stehen in `settings.yaml` noch die früheren Standard-Entitäten der Wallbox (UDP, Tibber-Cloud), gelten automatisch die neuen Modbus-Entitäten. Eigene Werte bleiben.

## 0.5.2

- Die App liest den Schalter „Lastmanagement“ der Wallbox jetzt von der neuen Modbus-Automation `automation.lastmanagement_wallbox_dynamischer_ladestrom_modbus`.

## 0.5.1

- Wallbox (KEBA P30) jetzt über Modbus TCP statt UDP: Standard-Entitäten sind `sensor.keba_modbus_*` (Leistung, Sitzungs- und Gesamtenergie, Maximalstrom) sowie `binary_sensor.keba_modbus_stecker` und `binary_sensor.keba_modbus_ladestatus`. Der Steckerstatus kommt damit lokal von der Wallbox und nicht mehr aus der Tibber-Cloud. Wer eigene Entitäten in `settings.yaml` eingetragen hat, behält diese.

## 0.5.0

- Neuer Reiter **WW-Modi** (Wärmepumpe): Temperaturen für Komfort (Ziel, Ausschalttemp.), ECO (Einschalttemp., Ausschalttemp.), ECO+ (Ziel, Ausschalttemp.), Sonstiges (Maximale Temperatur, Einmalladung, Desinfektion) und Hysterese (Ein-/Ausschaltdifferenz). Oben Komfort-Modus (umschaltbar), aktuelles Ziel des Ladevorgangs, Speichertemperatur und Betriebsart des Reglers.
- Die Wärmepumpe meldet nicht, ob Komfort, ECO oder ECO+ gerade läuft. Die App zeigt deshalb das aktuelle Ziel und sagt dazu, welcher Ausschalttemperatur es entspricht.
- Regler zeigen „Stand hh:mm“, wenn Home Assistant den Wert seit mehr als 3 Stunden nicht aktualisiert hat.
- Neue Regler in der Freigabeliste mit festen Grenzen. Desinfektionstemperatur nie unter 60 °C.
- Beim Speichern von Einstellungen werden nur geänderte Werte in `settings.yaml` geschrieben, damit neue Standardwerte (z. B. weitere freigegebene Regler) nach Updates wirksam bleiben.

## 0.4.0

- Neu: **Warmwasser nach Strompreis** (Reiter Wärmepumpe → Warmwasser). Bei günstigem Strom hebt die App die Solltemperatur auf „Boost“ an und senkt sie danach wieder auf „Normal“. Einstellbar: Preisgrenze in ct, optional PV-Überschuss ab so viel kW Einspeisung, Normal- und Boost-Temperatur. Mit Schalter ein/aus (standardmäßig aus), Mindestdauer von 20 Minuten gegen Hin- und Herschalten, Grenzlinie im Preisdiagramm und Anzeige der günstigen Zeitfenster. Geschaltet wird nur `number.boiler_wwseltemp`; Freigabeliste und Grenzen der Steuerung gelten.
- Beim Ausschalten der Automatik geht die Solltemperatur zurück auf „Normal“.
- Sicherheit: Als HA-App nimmt die Anwendung nur noch Anfragen vom Ingress (Supervisor) und von localhost an. Direkte Zugriffe über das Netz werden mit 403 abgewiesen, auch wenn ein Port freigegeben ist. Wer das braucht, setzt `system.allow_direct_access: true`.
- Die Steuerung ist wieder standardmäßig eingeschaltet (`system.control_enabled`), weil direkter Zugriff gesperrt ist.

## 0.3.0

- Wärmepumpe: neuer Reiter **Steuerung** mit Reglern für Warmwasser (ein/aus, Solltemperatur, reduzierte Temperatur, Komfort-Modus, Einmalladung), Heizen (Heizbetrieb, Vorlauf-Solltemperatur, max. Kompressorleistung), Silentmodus (Modus, Zeiten) und Zusatzheizer (Sperre, Modus, Leistungslimits).
- Sicherheit: Es lässt sich nur schalten, was in `heatpump_controls` freigegeben ist. Temperaturen und Leistung bleiben in festen Grenzen. Rückfrage bei Heizbetrieb aus, Warmwasser aus, Zusatzheizer freigeben und Heizstab-Limit erhöhen. Jede Änderung steht im App-Protokoll.
- Die Steuerung ist standardmäßig ausgeschaltet (nur Anzeige). Einschalten mit `system.control_enabled: true` in `settings.yaml`.
- Der Bereich „Kältekreis und Sensoren“ ist entfernt.

## 0.2.0

- Neue Seite **Wärmepumpe** mit drei Bereichen: Live, Statistik, Warmwasser (bisher nur Anzeige, keine Steuerung).
- Live: technische Zeichnung des Außengeräts mit Lüfter, Vorlauf, Rücklauf, Außen- und Warmwassertemperatur, letzter Fehler, Kältekreis-Sensoren und 24-Stunden-Diagramm mit Details beim Antippen.
- Statistik: Gesamtwerte, Arbeitszahl, Tagesverbrauch der letzten 15 Tage (Heizen, Warmwasser, Zusatzheizer) und Aufteilung des Stroms.
- Warmwasser: Zustand des Speichers und der Strompreisverlauf.
- Eigenes Foto: Eine Datei `waermepumpe.jpg` (oder .png/.webp) im Konfigurationsordner ersetzt die Zeichnung.
- Neue Entity-Zuordnungen für die Buderus-Werte stehen in `settings.yaml`.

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
