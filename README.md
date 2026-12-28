# Kalorien-App

Kalorien und Makros auf dem Handy tracken, ohne laufende Kosten. Man trägt ein, was man gegessen hat, scannt Barcodes, legt eigene Lebensmittel an und stellt Gerichte zusammen. Das Tagesziel errechnet die App aus Grundumsatz, Beruf, Sport und dem aktuellen Ziel. Was noch kommt, steht in den [Tickets](https://github.com/MarKaw04/kalorien_app/issues).

## Einrichten

1. Die App nutzt Datenbank und Anmeldung der [Kraft-App](https://github.com/MarKaw04/kraft_app). Dort muss alles eingerichtet sein. Dann `datenbank/tabellen.sql` danach `datenbank/ziele.sql` und zuletzt `datenbank/zieltempo.sql` je einmal im SQL Editor von Supabase ausführen.
2. Das Repository öffentlich schalten: „Settings“, „General“, ganz unten „Change visibility“.
3. Unter „Settings“, „Pages“ den Branch `main` veröffentlichen.
4. Die Seite auf dem Handy in Chrome öffnen, mit dem Konto der Kraft-App anmelden und über das Menü zum Startbildschirm hinzufügen.

Feedback aus der App (Sprechblase oben rechts) landet in der Tabelle `kraft_feedback` der Kraft-App, die Stelle beginnt mit „Kalorien-App:“.

Laufen beide Apps unter derselben Adresse (`….github.io`), teilen sie sich die Anmeldung. Wer sich in der einen abmeldet, ist es auch in der anderen.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `lebensmittel.js` | sucht und rechnet auf Gramm um |
| `rechnen.js` | Summen für Tage und Gerichte |
| `barcode.js` | liest Barcodes mit der Kamera und schlägt sie bei Open Food Facts nach |
| `speicher.js` | liest und schreibt in Supabase |
| `ziel.js` | rechnet das Tagesziel aus |
| `verlauf.js` | rechnet und zeichnet den Gewichtsverlauf |
| `datenbank/tabellen.sql` | Tabellen für Einträge, Lebensmittel und Gerichte, mit Zugriffsregeln |
| `datenbank/ziele.sql` | Tabellen für Ziele, Sport und Vorlieben, dazu Lesezugriff auf Läufe, Laufplan und Athletenprofil |
| `datenbank/zieltempo.sql` | ergänzt die Ziele um kg pro Woche und die Dauer des Krafttrainings |
| `app.js`, `stil.css` | Bildschirm und Bedienung |
| `einstellungen.js` | Adresse und Publishable key von Supabase, beide dürfen bekannt sein |
| `daten/lebensmittel.json` | Grundlebensmittel, je Zeile Code, Name, kcal, Eiweiß, Kohlenhydrate, Fett, Ballaststoffe je 100 g |
| `werkzeug/bls_umwandeln.py` | erzeugt diese Datei aus der Excel-Datei |
| `generator/` | plant Gerichte mit einem Sprachmodell auf dem Mac, siehe unten |

## So rechnet die App

- **Einträge** speichern die Nährwerte der gegessenen Menge. Ändert sich ein Lebensmittel später, bleiben alte Tage richtig.
- **Gerichte** teilen die Summe der Zutaten durch das Gewicht nach dem Kochen. 400 g von 1.200 g sind also genau ein Drittel. Ohne dieses Gewicht zählt die Summe der Zutaten.
- **Fehlende Werte** zählen nicht als 0. Die Tagesübersicht sagt, welche Angabe bei welchem Lebensmittel fehlt.

## Das Tagesziel

Grundumsatz × Berufsfaktor + Sport des Tages + Überschuss oder − Defizit

- **Grundumsatz:** Formel der [DGE](https://www.dge.de/fileadmin/dok/gesunde-ernaehrung/faq/DGE-FAQ-Energie-2015.pdf) aus Gewicht (Schnitt der letzten sieben Tage), Alter und Geschlecht. Die letzten beiden kommen aus der Tabelle `athleten`.
- **Sport:** Läufe mit 1 kcal je kg und km. Für heute und kommende Tage zählt der Laufplan, bis der Lauf eingetragen ist. Krafttraining zählt mit 2,5 kcal je kg und Stunde, die Dauer steht beim Ziel. Dazu Aktivitäten von Hand.
- **Ziele:** Halten, Abnehmen (Startwert 0,5 % Körpergewicht je Woche), Muskelaufbau (0,3 kg je Woche) und Wettkampfvorbereitung (an harten und langen Lauftagen mehr Kohlenhydrate). 1 kg entspricht 7.700 kcal. Alle Startwerte lassen sich ändern.
- **Gewichtsverlauf:** Die erwartete Linie beginnt beim Schnitt der sieben Tage vor dem Ziel und folgt dem eingestellten Tempo. Verglichen wird sie mit dem Schnitt der gemessenen Werte über sieben Tage. Das Tagesziel ändert sich dadurch nicht.
- **Grenzen:** nie unter dem Grundumsatz, Warnung ab 1 % Körpergewicht je Woche.
- **Alte Tage:** Ziel und Beruf gelten ab einem Datum. Frühere Tage behalten ihr altes Ziel.

Woher die Startwerte kommen:

- Eiweiß: 1,8 g je kg [im Ausdauersport](https://pmc.ncbi.nlm.nih.gov/articles/PMC12152099/), 2,2 bis 3 g [beim Abnehmen](https://pmc.ncbi.nlm.nih.gov/articles/PMC8471721), 1,6 bis 2,2 g [beim Muskelaufbau](https://pmc.ncbi.nlm.nih.gov/articles/PMC6710320).
- Fett: 30 % ist der [Richtwert der DGE](https://www.dge.de/wissenschaft/referenzwerte/fett-essenzielle-fettsaeuren/). Die 25 % an harten Lauftagen sind eine Annahme.
- Krafttraining: 3,5 MET aus dem [Compendium of Physical Activities](https://pacompendium.com/conditioning-exercise), davon 1 MET für den Ruheverbrauch abgezogen. Sehr schweres Training verbraucht mehr.

Laufformel und Untergrenze sind Annahmen, keine Messwerte.

## Gerichte-Generator (Probelauf)

Ein Sprachmodell auf dem Mac denkt sich Gerichte aus und teilt sie in Zutaten auf. Das Programm sucht die Zutaten in den Grundlebensmitteln, errechnet die Mengen passend zum Ziel und prüft Nährwerte, Gemüse und No-Gos. Passt etwas nicht, bessert das Modell höchstens zweimal nach. Nährwerte stammen immer aus der Bibliothek, nie vom Modell. Noch startet man das Programm von Hand, mit der App ist es nicht verbunden.

### Einrichten auf dem Mac

Nötig ist der eingerichtete [llm_adapter](https://github.com/MarKaw04/llm_adapter) unter `~/GitHub/llm_adapter`, samt Ollama und `uv`. Dieses Repository mit GitHub Desktop nach `~/GitHub/kalorien_app` klonen.

### Probelauf

Zuerst ein einzelner Tag, dann alle zehn Tage und fünf einzelne Mahlzeiten:

```shell
cd ~/GitHub/kalorien_app
PYTHONPATH=~/GitHub/llm_adapter uv run --python 3.13 python -m generator probelauf --nur 1
```
```shell
PYTHONPATH=~/GitHub/llm_adapter caffeinate -i uv run --python 3.13 python -m generator probelauf
```

`caffeinate -i` hält den Mac wach, solange das Programm läuft. Der Bericht liegt danach als `kalorien-probelauf.md` im Benutzerordner. Er wird nach jedem Tag gespeichert.

Das Terminal zeigt jeden Versuch und wie lange das Modell je Schritt gebraucht hat. Ein Schritt dauert höchstens rund drei Minuten: Nach 6.000 Token bricht das Programm die Antwort ab und versucht es neu.

### Eigener Plan

```shell
PYTHONPATH=~/GitHub/llm_adapter uv run --python 3.13 python -m generator plan --kcal 2000 --eiweiss 150 --fett 65 --nicht "Fisch, Pilze"
```

- `--mahlzeit abend` plant nur eine Mahlzeit.
- `--offen mittag abend` nennt die Mahlzeiten, die sich das Ziel noch teilen.
- `--gern` und `--kochzeit` gibt es auch.

### Gut zu wissen

- **Regeln ändern:** Was ein gutes Gericht ist, wie sich der Tag aufteilt und wie genau das Ziel getroffen werden muss, steht in `generator/regeln.toml`.
- **Langfuse:** Jeder Aufruf erscheint dort unter dem Namen `kalorien-generator` mit Eingabe und Ausgabe, wenn die Schlüssel des `llm_adapter` eingerichtet sind.
- **No-Gos schützen nicht sicher vor Allergien.** Das Programm erkennt sie an Namen und Lebensmittelgruppen.

## Grundlebensmittel

Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: [10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0). Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de).

Geändert: Übernommen sind Code, Name und fünf Nährwerte, auf höchstens drei Nachkommastellen gerundet. Alle Werte gelten je 100 g essbarem Anteil. „Spuren“ und Werte unter der Nachweisgrenze zählen als 0. Fehlt ein Wert im Original, steht `null` in der Datei und „fehlt“ in der App.

Bei einer neuen Fassung die Excel-Datei von [blsdb.de](https://www.blsdb.de) laden und umwandeln:

```shell
python3 werkzeug/bls_umwandeln.py BLS_4_0_Daten_2025_DE.xlsx daten/lebensmittel.json
```

Heißt ein Lebensmittel dort anders als im Alltag, etwa „Teigwaren“ statt „Nudeln“, hilft die Liste `ANDERS` in `lebensmittel.js`.

## Barcodes

Scannen geht in Chrome auf Android, auf dem iPhone fehlt die Funktion im Browser. Die Nummer lässt sich immer auch eintippen. Die App sucht zuerst in den eigenen Lebensmitteln, dann bei [Open Food Facts](https://world.openfoodfacts.org) (Lizenz [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), höchstens 15 Abfragen je Minute). Dorthin geht nur der Barcode. Die Werte stammen von Freiwilligen, deshalb zeigt die App sie vor dem Speichern zum Vergleichen.

## Testen

```shell
npm test
```

Nötig sind Node.js ab Version 22 und Python ab 3.11, zu installieren ist nichts.

## Lizenzen

`bibliothek/` enthält supabase-js 2.120.0 (MIT), `schrift/` die Schrift Barlow (SIL Open Font License 1.1).
