# Kalorien-App

Kalorien und Makros auf dem Handy tracken, ohne laufende Kosten. Heute lässt sich ein Lebensmittel suchen und auf Gramm umrechnen. Eintragen, Barcode-Scan und Tagesziel folgen in den [Tickets](https://github.com/MarKaw04/kalorien_app/issues).

## Einrichten

1. Die App nutzt Datenbank und Anmeldung der [Kraft-App](https://github.com/MarKaw04/kraft_app). Dort muss alles eingerichtet sein, hier kommt kein SQL dazu.
2. Das Repository öffentlich schalten: „Settings“, „General“, ganz unten „Change visibility“.
3. Unter „Settings“, „Pages“ den Branch `main` veröffentlichen.
4. Die Seite auf dem Handy in Chrome öffnen, mit dem Konto der Kraft-App anmelden und über das Menü zum Startbildschirm hinzufügen.

Laufen beide Apps unter derselben Adresse (`….github.io`), teilen sie sich die Anmeldung. Wer sich in der einen abmeldet, ist es auch in der anderen.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `lebensmittel.js` | sucht und rechnet auf Gramm um |
| `app.js`, `stil.css` | Bildschirm und Bedienung |
| `einstellungen.js` | Adresse und Publishable key von Supabase, beide dürfen bekannt sein |
| `daten/lebensmittel.json` | Grundlebensmittel, je Zeile Code, Name, kcal, Eiweiß, Kohlenhydrate, Fett, Ballaststoffe je 100 g |
| `werkzeug/bls_umwandeln.py` | erzeugt diese Datei aus der Excel-Datei |

## Grundlebensmittel

Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: [10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0). Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de).

Geändert: Übernommen sind Code, Name und fünf Nährwerte, auf höchstens drei Nachkommastellen gerundet. Alle Werte gelten je 100 g essbarem Anteil. „Spuren“ und Werte unter der Nachweisgrenze zählen als 0. Fehlt ein Wert im Original, steht `null` in der Datei und „fehlt“ in der App.

Bei einer neuen Fassung die Excel-Datei von [blsdb.de](https://www.blsdb.de) laden und umwandeln:

```shell
python3 werkzeug/bls_umwandeln.py BLS_4_0_Daten_2025_DE.xlsx daten/lebensmittel.json
```

Heißt ein Lebensmittel dort anders als im Alltag, etwa „Teigwaren“ statt „Nudeln“, hilft die Liste `ANDERS` in `lebensmittel.js`.

## Testen

```shell
npm test
```

Nötig sind Node.js ab Version 22 und Python 3, zu installieren ist nichts.

## Lizenzen

`bibliothek/` enthält supabase-js 2.120.0 (MIT), `schrift/` die Schrift Barlow (SIL Open Font License 1.1).
