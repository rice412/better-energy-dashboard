// Hilfe zum Antippen: ein kleines „?“ neben der Einstellung öffnet eine Erklärung in ein bis zwei Sätzen.
// Schlüssel: Rolle (Energie, Alarm), Entity-ID (Wärmepumpe) oder „wb-/car-/ww-“ plus Name der Kachel.
import { esc } from './util.js';

// [Erklärung, üblicher Wert]. Der übliche Wert fehlt, wo es keinen gibt.
export const HELP = {
  // Wetter
  'wx-quellen': ['Die Vorhersage mischt mehrere Wetterdienste. Wer an deinem Außensensor öfter richtig lag, bekommt mehr Gewicht. Die Abweichung sagt, um wie viel Grad eine Quelle einen Tag vorher im Schnitt danebenlag. Bei Regen und Wind zählen alle gleich.', null],
  'wx-druck': ['Der Luftdruck auf Meereshöhe. Die durchgezogene Linie ist der Verlauf bis jetzt, die gestrichelte die Vorhersage. Wichtiger als der Wert ist, ob er steigt oder fällt: Unter 1 hPa in 3 Stunden gilt er als gleichbleibend, ab 3 hPa ändert er sich stark.', null],
  'wx-online': ['Nimmt drei weitere Wettermodelle aus dem Internet dazu: ICON, ECMWF und Météo-France, über den Dienst Open-Meteo. Dafür geht der ungefähre Standort deines Zuhauses dorthin, auf etwa einen Kilometer gerundet.', 'an, wenn dich das nicht stört'],
  'wx-sensor': ['An diesem Sensor prüft die App, welche Quelle recht hatte. Er sollte im Schatten hängen, sonst lernt sie eine zu hohe Temperatur.', 'ein Sensor draußen im Schatten'],
  // Hinweise
  'hn-wallbox': ['Ohne Verbindung wirkt das Lastmanagement nicht, und die Ladeleistung fehlt im Energiefluss.', 'an'],
  'hn-window': ['Meldet ein offenes Fenster, wenn der Raum gerade heizt oder es draußen unter 15 °C hat und die Wärmepumpe heizt.', 'nach 10 Minuten'],
  'hn-battery': ['Meldet Geräte, deren Batterie bald leer ist. Die Grenze gilt überall in der App, wo schwache Batterien gezählt werden.', '20 %'],
  'hn-price': ['Als teuer gilt das obere Drittel der Preise des Tages. Der Hinweis kommt so lange vorher und bleibt, bis es wieder günstiger wird.', '2 Stunden vorher'],
  'hn-snow': ['Die App schätzt aus dem Wetter, ob Schnee auf den Modulen liegt oder kommt. Dann liefern sie kaum Strom.', 'an'],
  'hn-car': ['Kommt, wenn im Auto selbst ein niedrigeres Ladeziel eingestellt ist als in der App, denn dort hört es dann auf. Und wenn in den nächsten 12 Stunden günstiger Strom ansteht, das Auto Ladung braucht und nicht an der Wallbox hängt.', 'an'],
  'hn-fishing': ['Eine Faustregel unter Anglern: Langsam fallender Luftdruck ist gut, gleichbleibender ordentlich, steigender oder stark fallender schlecht. Wissenschaftlich belegt ist das nicht. Gezeigt werden nur Zeiten bei Tageslicht ohne kräftigen Regen, Gewitter und Böen über 60 km/h.', null],
  'hn-riding': ['Zeigt mindestens 2 Stunden bei Tageslicht mit Sonne, ohne Regen, auch nicht in der Stunde davor, und mit Böen bis 55 km/h. Nach zwei Tagen zählt die gröbere Tagesvorhersage. Ob die Straße glatt oder noch nass ist, weiß die App nicht.', 'ab 10 °C'],
  'hn-idle': ['So viele Hinweise zeigt der Ruhemodus höchstens, auch die Erinnerungen aus dem Kalender. Warnungen stehen oben. Das Element „Hinweise“ fügst du unter Dieses Gerät → Ruhemodus gestalten hinzu. Ist es zu klein, passen weniger hinein.', '3'],
  'hn-fenster': ['Zeigt im Ruhemodus, wann Waschmaschine, Spülmaschine und Auto am günstigsten laufen, wie unter Energie → Planen. Die Zeiten stehen als Zeilen in der Liste „Hinweise“ und zählen bei „Anzahl im Ruhemodus“ mit. Mit Preisband bekommst du sie als eigenes Element „Günstige Zeitfenster“: unter Ruhemodus gestalten über „+ Karte“ hinzufügen, dann stehen sie nur dort.', 'alles an'],
  // Batterie
  modus: ['„Automatisch“ lädt die Batterie, wenn Strom billig ist oder die Sonne scheint, und nutzt sie, wenn Strom teuer ist. „Jetzt laden“ und „Nicht entladen“ sind für Ausnahmen gedacht, zum Beispiel vor einem angekündigten Stromausfall.', 'Automatisch'],
  arbitrage: ['Schaltet das Laden und Entladen nach Strompreis ein oder aus. Ausgeschaltet bleibt die Batterie in der Betriebsart, in der sie gerade ist.', 'an'],
  halten: ['Ist der Strom gerade billig, bleibt die Ladung für die teuren Stunden in der Batterie. Ausgeschaltet versorgt sie das Haus sofort, auch bei niedrigem Preis.', 'an'],
  min_spread: ['So viel teurer muss der Strom später werden, damit sich das Laden aus dem Netz lohnt. Beim Laden und Entladen geht etwas Strom verloren, deshalb sollte der Wert nicht zu klein sein.', '10 bis 20 ct'],
  ziel_soc: ['So voll wird die Batterie mit Netzstrom geladen. Den Rest kann die Sonne füllen.', '80 bis 90 %, im Sommer weniger'],
  ladeleistung: ['Mit dieser Leistung lädt die Batterie aus dem Netz. Mehr geht schneller, der Wert darf aber nicht über dem liegen, was deine Batterie verträgt.', 'laut Datenblatt der Batterie'],
  akku_kwh: ['Wie viel Strom in die Batterie passt. Die Automatik rechnet damit, wie lange der Vorrat reicht.', 'nutzbare Größe laut Datenblatt'],
  min_soc_normal: ['Unter diesen Stand wird die Batterie nicht entladen. Der Rest bleibt als Reserve und schont sie.', '10 bis 20 %'],
  verbrauch: ['Was dein Haus im Schnitt verbraucht, ohne das Auto. Daraus ergibt sich, für wie viele teure Stunden die Ladung reicht. Unter Energie → Batterie kann die App den Wert selbst lernen.', '0,5 bis 1,5 kW'],
  work_mode: ['Die Betriebsart des Wechselrichters. Die Automatik stellt sie passend ein, von Hand ist das nur für Sonderfälle nötig.', 'Eigenverbrauch'],
  min_soc_grid: ['Bis zu diesem Stand darf die Batterie gerade entladen werden. Die Automatik hebt den Wert an, wenn sie Ladung aufhebt, deshalb ändert er sich von allein.', 'der Automatik überlassen'],
  force_charge: ['Leistung in der Betriebsart „Laden erzwingen“. Die Automatik stellt sie beim Laden aus dem Netz selbst ein.', 'der Automatik überlassen'],
  force_discharge: ['Leistung in der Betriebsart „Entladen erzwingen“. In den anderen Betriebsarten hat der Wert keine Wirkung.', null],
  max_charge_current: ['So viel Strom darf höchstens in die Batterie fließen. Ein zu hoher Wert belastet sie, ein niedriger macht das Laden langsamer.', 'laut Datenblatt der Batterie'],
  max_discharge_current: ['So viel Strom darf die Batterie höchstens abgeben. Braucht das Haus mehr, kommt der Rest aus dem Netz.', 'laut Datenblatt der Batterie'],
  max_soc: ['Voller wird die Batterie nie geladen, auch nicht mit Sonne. Etwas unter 100 % schont sie.', '95 bis 100 %'],
  aktiv: ['Der Hauptschalter. Ausgeschaltet werden weder die Batterie noch das Auto gesteuert.', 'an'],
  netz_limit: ['So viel Leistung dürfen Auto und Haus zusammen höchstens aus dem Netz ziehen. Wird es mehr, lädt das Auto langsamer. Den richtigen Wert kennt dein Elektriker.', 'nach der Absicherung deines Hauses'],

  // Auto
  'auto-wahl': ['„Automatisch“ lädt, wenn Strom günstig ist oder die Sonne reicht. „Sofort laden“ lädt immer mit voller Leistung, „Nicht laden“ gar nicht. Beides gilt, bis du wieder umstellst.', 'Automatisch'],
  wallbox_auto: ['Lässt Home Assistant die Wallbox ein- und ausschalten und den Ladestrom einstellen. Ausgeschaltet haben die anderen Einstellungen hier keine Wirkung.', 'an'],
  'wb-automatik': ['„Günstigste Stunden“ sucht bis zur Abfahrt die billigsten Zeiten heraus, die zum Laden reichen. „Preisgrenze“ lädt immer dann, wenn der Strom höchstens so viel kostet, egal wann du losfährst.', 'Günstigste Stunden'],
  'wb-max_preis': ['Kostet der Strom höchstens so viel, lädt das Auto mit voller Leistung. Liegt der Preis länger darüber, wird es bis zur Abfahrt vielleicht nicht voll.', null],
  'wb-min_pv': ['So viel Sonnenstrom muss übrig sein, damit das Auto damit lädt. Die Wallbox braucht mindestens etwa 4 kW, bei weniger kommt der Rest aus dem Netz.', 'etwa 4 kW'],
  'wb-max_strom': ['Mehr Strom zieht die Wallbox nicht. 16 A sind bei drei Phasen etwa 11 kW. Weniger lädt langsamer und entlastet den Hausanschluss.', '16 A'],
  'wb-ein': ['So lange muss die Sonne genug liefern, bevor das Laden beginnt. Das verhindert ständiges Ein- und Ausschalten bei Wolken.', '2 bis 5 min'],
  'wb-aus': ['So lange darf zu wenig Sonne da sein, bevor das Laden stoppt. In dieser Zeit kommt der fehlende Strom aus dem Netz.', '5 bis 10 min'],
  'car-target_soc': ['Bis zu diesem Stand plant die Automatik das Laden. Für den Alltag schont ein Wert unter 100 % den Akku.', '80 %, vor langen Fahrten 100 %'],
  'car-ready_by': ['Bis zu dieser Uhrzeit soll das Auto geladen sein. Die Automatik sucht bis dahin die günstigsten Stunden.', 'kurz bevor du losfährst'],
  'car-battery_kwh': ['Wie viel Strom in den Akku des Autos passt. Daraus ergibt sich, wie lange das Laden dauert.', 'nutzbare Größe laut Hersteller'],
  'car-soc': ['Meldet das Auto seinen Stand selbst, wird er übernommen. Sonst trag hier beim Anstecken ein, wie voll der Akku ist. Beim Laden zählt die App von dort aus weiter. Ohne Angabe rechnet sie mit 30 %.', 'was das Auto anzeigt'],

  // Wärmepumpe
  'switch.boiler_wwactivated': ['Schaltet das Warmwasser ganz ein oder aus. Ausgeschaltet kühlt der Speicher langsam ab.', 'an'],
  'number.boiler_wwseltemp': ['So warm soll das Wasser im Speicher werden. Jedes Grad mehr kostet Strom, weil die Wärmepumpe dann schlechter arbeitet.', '48 bis 52 °C'],
  'switch.boiler_wwonetime': ['Heizt den Speicher einmal auf, zum Beispiel wenn mehrere hintereinander duschen. Danach geht es normal weiter.', 'aus'],
  'select.boiler_wwcircmode': ['So oft je Stunde läuft warmes Wasser durch die Leitung, damit es am Hahn schneller warm ist. Mehr ist bequemer, kostet aber Wärme.', '2 bis 3 mal 3 Minuten'],
  'switch.boiler_wwcirc': ['Schaltet die Pumpe für die Warmwasserleitung direkt. Normalerweise läuft sie nach der Einstellung „Zirkulation“.', 'aus'],
  'switch.boiler_heatingactivated': ['Schaltet die Heizung fürs Haus ein oder aus. Warmwasser gibt es weiterhin.', 'im Winter an, im Sommer aus'],
  'number.boiler_selflowtemp': ['So warm schickt die Wärmepumpe das Wasser in die Heizung. Meist passt der Heizungsregler den Wert selbst an die Außentemperatur an.', 'dem Regler überlassen'],
  'number.boiler_hpmaxpower': ['Begrenzt, wie stark der Kompressor arbeiten darf. Bei großer Kälte reicht eine niedrige Grenze vielleicht nicht zum Heizen.', '100 %'],
  'select.boiler_silentmode': ['Im leisen Betrieb läuft das Gerät draußen langsamer und leiser, hat dafür aber weniger Leistung.', 'automatisch, also nur nachts'],
  'number.boiler_silentfrom': ['Ab dieser Uhrzeit läuft das Gerät leise, wenn „automatisch“ gewählt ist.', '22:00 Uhr'],
  'number.boiler_silentto': ['Bis zu dieser Uhrzeit läuft das Gerät leise, wenn „automatisch“ gewählt ist.', '06:00 Uhr'],
  'select.boiler_hppumpmode': ['Bei „automatisch“ läuft die Pumpe nur, wenn sie gebraucht wird. „Durchgehend“ braucht etwas mehr Strom.', 'automatisch'],
  'switch.boiler_auxheateroff': ['Der Heizstab hilft, wenn der Kompressor nicht reicht. Er braucht viel mehr Strom für dieselbe Wärme. Ausgeschaltet kann es bei starkem Frost zu kühl werden.', null],
  'select.boiler_auxheatrmode': ['„Eco“ setzt den Heizstab sparsamer ein, „Komfort“ schaltet ihn eher dazu. Das zählt nur, wenn der Heizstab erlaubt ist.', 'Eco'],
  'select.boiler_maxheatheat': ['So viel Leistung darf der Heizstab beim Heizen des Hauses höchstens haben.', 'so niedrig, wie es warm genug bleibt'],
  'select.boiler_maxheatcomp': ['So viel Leistung darf der Heizstab haben, während auch der Kompressor läuft.', 'so niedrig, wie es warm genug bleibt'],
  'select.boiler_wwmaxheat': ['So viel Leistung darf der Heizstab beim Warmwasser höchstens haben.', 'so niedrig, wie das Wasser warm genug wird'],
  'select.boiler_wwcomfort1': ['Legt fest, welche Temperaturen für das Warmwasser gelten. „Eco“ heizt später nach und spart Strom, der Komfort-Modus hält das Wasser wärmer.', 'Eco, wenn das Wasser reicht'],
  'number.boiler_wwcomfoff': ['Im Komfort-Modus hört das Aufheizen spätestens hier auf. Höhere Werte kosten deutlich mehr Strom.', null],
  'number.boiler_wwseltemplow': ['Fällt der Speicher im ECO-Modus unter diesen Wert, wird nachgeheizt.', '42 bis 47 °C'],
  'number.boiler_wwecooff': ['Im ECO-Modus hört das Aufheizen hier auf.', null],
  'number.boiler_wwtempecoplus': ['So warm soll das Wasser im sparsamsten Modus ECO+ sein.', '40 bis 45 °C'],
  'number.boiler_wwecoplusoff': ['Im Modus ECO+ hört das Aufheizen hier auf.', null],
  'number.boiler_wwmaxtemp': ['Wärmer darf das Warmwasser nie werden. Ab etwa 60 °C kannst du dich am Hahn verbrühen.', '60 bis 65 °C'],
  'number.boiler_wwseltempsingle': ['So warm wird das Wasser, wenn du es einmal aufheizen lässt.', '55 bis 60 °C'],
  'number.boiler_wwdisinfectiontemp': ['Bis hierhin wird der Speicher erhitzt, um Keime wie Legionellen abzutöten. Stell den Wert nicht unter 60 °C.', '60 bis 65 °C'],
  'number.boiler_wwhyston': ['So weit darf die Temperatur unter das Ziel fallen, bis nachgeheizt wird. Ein größerer Abstand bedeutet seltener, aber länger heizen.', '−2 bis −5 °C'],
  'number.boiler_wwhystoff': ['Verschiebt den Punkt, an dem das Nachheizen aufhört, gegenüber dem Ziel.', '0 °C'],

  // Warmwasser nach Strompreis
  'ww-enabled': ['Heizt das Wasser wärmer, wenn Strom günstig ist, und hält es sonst etwas kühler. Ausgeschaltet gilt immer dieselbe Temperatur.', null],
  'ww-plan_hours': ['So viele Stunden am Tag wird in den günstigsten Zeiten wärmer geheizt, egal wie hoch der Preis ist. Bei „aus“ zählt nur die Preisgrenze.', '2 bis 3 h'],
  'ww-limit_ct': ['Kostet der Strom höchstens so viel, wird das Wasser wärmer geheizt.', null],
  'ww-pv_surplus_w': ['Fließt so viel Sonnenstrom ins Netz, heizt die Wärmepumpe damit lieber Wasser. Bei „aus“ zählt nur der Preis.', '1,5 bis 2,5 kW'],
  'ww-base_temp': ['So warm ist das Wasser, wenn der Strom nicht günstig ist.', '45 bis 48 °C'],
  'ww-boost_temp': ['So warm wird das Wasser bei günstigem Strom oder viel Sonne.', '52 bis 56 °C'],
  'ww-hold_min': ['So lange bleibt die App mindestens bei einer Temperatur, damit die Wärmepumpe nicht ständig an- und ausgeht.', '20 bis 30 min'],

  // Alarmanlage
  'al-automatik': ['Schaltet die Alarmanlage ein, wenn alle weg sind, und aus, wenn jemand heimkommt. Ausgeschaltet bedienst du sie von Hand.', null],
  'al-ausgang': ['So viel Zeit hast du nach dem Einschalten, um das Haus zu verlassen.', 'wenige Minuten'],
  'al-eingang': ['So viel Zeit hast du beim Heimkommen, um die Anlage auszuschalten, bevor es Alarm gibt.', '30 bis 60 Sekunden'],
  'al-nachtmodus': ['Überwacht nachts Türen, Fenster und Tore, obwohl jemand zu Hause ist. Bewegung im Haus löst dabei nichts aus.', null],
  'al-nacht_beginn': ['Ab dieser Uhrzeit ist die Anlage nachts an.', 'wenn alle im Bett sind'],
  'al-nacht_ende': ['Bis zu dieser Uhrzeit ist die Anlage nachts an. Wer vorher ein Fenster öffnet, löst Alarm aus.', 'bevor der Erste aufsteht'],
  'al-nachrichten': ['Bei Alarm kommt eine Nachricht aufs Handy, mit Bild, wenn eine Kamera dazugehört.', 'an'],
  'al-sirenen': ['Bei Alarm heulen alle Sirenen, die zur Alarmanlage gehören, auch draußen.', 'an, sobald alles zuverlässig läuft'],
  'al-sirenendauer': ['Nach dieser Zeit gehen die Sirenen von allein wieder aus.', 'höchstens 3 Minuten'],
  'al-licht': ['Bei Alarm geht das Licht an. Danach ist alles wieder wie vorher.', 'an'],
};

/** Kleiner Knopf „?“. Ohne Text zu diesem Schlüssel erscheint nichts. */
export const helpBtn = (key, name) => (HELP[key] ? `<button type="button" class="hlp" data-act="hilfe:${esc(key)}" data-title="${esc(name)}" aria-label="Hilfe: ${esc(name)}">?</button>` : '');

/** Beschriftung mit „?“ dahinter. Das letzte Wort bleibt beim Knopf, sonst rutscht er allein in die nächste Zeile. */
export function helpLabel(key, name) {
  const b = helpBtn(key, name);
  if (!b) return esc(name);
  const i = name.lastIndexOf(' ') + 1;
  return `${esc(name.slice(0, i))}<span style="white-space:nowrap">${esc(name.slice(i))}${b}</span>`;
}

/** Offene Erklärung, liegt über der ganzen Seite. */
export function helpHtml(U) {
  const t = U.help && HELP[U.help.key];
  if (!t) return '';
  return `<div class="cv-back" data-act="hilfe:bg"><div role="dialog" aria-modal="true" aria-label="${esc(U.help.title)}" class="card hlp-d"><b>${esc(U.help.title)}</b><p>${esc(t[0])}</p>${t[1] ? `<div class="hlp-u"><span class="k">Üblich</span><span>${esc(t[1])}</span></div>` : ''}<button type="button" class="nav3d" data-act="hilfe:zu">Verstanden</button></div></div>`;
}

/** Tipp auf „?“, „Verstanden“ oder den dunklen Rand. */
export function helpAction(U, key, el, target) {
  if (key === 'bg' && target !== el) return;
  U.help = key === 'bg' || key === 'zu' ? null : { key, title: el.dataset.title || '' };
}
