"""Wandelt die Excel-Datei des Bundeslebensmittelschlüssels in daten/lebensmittel.json um.

Aufruf: python3 werkzeug/bls_umwandeln.py BLS_4_0_Daten_2025_DE.xlsx daten/lebensmittel.json
"""

import json
import re
import sys
import zipfile
from xml.etree.ElementTree import iterparse

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
# Kürzel in der Kopfzeile, in der Reihenfolge der Ausgabe
NAEHRWERTE = ["ENERCC", "PROT625", "CHO", "FAT", "FIBT"]


def wert(text):
    """Zahl je 100 g. Spuren und Werte unter der Nachweisgrenze zählen als 0, fehlende bleiben None."""
    text = (text or "-").strip()
    if text == "-":
        return None
    if text == "TR" or text.startswith("<LO"):
        return 0
    zahl = float(text)
    return int(zahl) if zahl == int(zahl) else round(zahl, 3)


def spalte(bezug):
    """Aus der Zellenadresse „AB12“ wird die Spaltennummer 27 (A ist 0)."""
    nummer = 0
    for zeichen in re.match(r"[A-Z]+", bezug).group():
        nummer = nummer * 26 + ord(zeichen) - 64
    return nummer - 1


def zeilen(datei):
    """Liefert jede Zeile des ersten Blatts als Wörterbuch Spaltennummer -> Text."""
    with zipfile.ZipFile(datei) as archiv:
        texte = []
        if "xl/sharedStrings.xml" in archiv.namelist():
            with archiv.open("xl/sharedStrings.xml") as strom:
                for _, element in iterparse(strom):
                    if element.tag == NS + "si":
                        texte.append("".join(t.text or "" for t in element.iter(NS + "t")))
                        element.clear()
        with archiv.open("xl/worksheets/sheet1.xml") as strom:
            for _, element in iterparse(strom):
                if element.tag != NS + "row":
                    continue
                zeile = {}
                for zelle in element.iter(NS + "c"):
                    if zelle.get("t") == "inlineStr":
                        inhalt = "".join(t.text or "" for t in zelle.iter(NS + "t"))
                    else:
                        inhalt = zelle.findtext(NS + "v")
                        if inhalt is not None and zelle.get("t") == "s":
                            inhalt = texte[int(inhalt)]
                    zeile[spalte(zelle.get("r"))] = inhalt
                yield zeile
                element.clear()


def lebensmittel(datei):
    """Liste aus [Code, Name, kcal, Eiweiß, Kohlenhydrate, Fett, Ballaststoffe]."""
    alle = zeilen(datei)
    kopf = next(alle)
    spalten = []
    for kuerzel in NAEHRWERTE:
        treffer = [nr for nr, name in kopf.items() if re.match(rf"{kuerzel} .*/100g\]", name or "")]
        if len(treffer) != 1:
            raise ValueError(f"Spalte {kuerzel} ist nicht eindeutig: {treffer}")
        spalten += treffer
    return [
        [zeile[0], " ".join(zeile[1].split()), *(wert(zeile.get(nr)) for nr in spalten)]
        for zeile in alle
        if zeile.get(0)
    ]


if __name__ == "__main__":
    ergebnis = lebensmittel(sys.argv[1])
    with open(sys.argv[2], "w", encoding="utf-8") as ziel:
        ziel.write("[\n" + ",\n".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) for e in ergebnis) + "\n]\n")
    print(f"{len(ergebnis)} Lebensmittel geschrieben")
