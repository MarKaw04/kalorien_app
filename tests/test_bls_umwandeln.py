import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "werkzeug"))
from bls_umwandeln import lebensmittel, spalte, wert

KOPF = ["BLS Code", "Lebensmittelbezeichnung", "ENERCJ Energie [kJ/100g]", "ENERCC Energie [kcal/100g]",
        "ENERCC Datenherkunft", "PROT625 Protein [g/100g]", "FAT Fett [g/100g]", "CHO Kohlenhydrate [g/100g]",
        "FIBT Ballaststoffe [g/100g]"]


def excel(ordner, zeilen):
    """Kleinste Excel-Datei: Texte liegen in sharedStrings, leere Zellen fehlen wie im Original."""
    texte, blatt = [], ""
    for nr, zeile in enumerate(zeilen, 1):
        blatt += f'<row r="{nr}">'
        for i, inhalt in enumerate(zeile):
            if inhalt is None:
                continue
            ort = f"{chr(65 + i)}{nr}"
            if isinstance(inhalt, str):
                blatt += f'<c r="{ort}" t="s"><v>{len(texte)}</v></c>'
                texte.append(f"<si><t>{inhalt.replace('<', '&lt;')}</t></si>")
            else:
                blatt += f'<c r="{ort}"><v>{inhalt}</v></c>'
        blatt += "</row>"
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
    datei = Path(ordner) / "test.xlsx"
    with zipfile.ZipFile(datei, "w") as archiv:
        archiv.writestr("xl/sharedStrings.xml", f"<sst {ns}>{''.join(texte)}</sst>")
        archiv.writestr("xl/worksheets/sheet1.xml", f"<worksheet {ns}><sheetData>{blatt}</sheetData></worksheet>")
    return datei


class Umwandeln(unittest.TestCase):
    def test_wert(self):
        self.assertEqual([wert(t) for t in ("13.22", "348", "TR", "<LOD", "<LOD or <LOQ", "-", None)],
                         [13.22, 348, 0, 0, 0, None, None])
        with self.assertRaises(ValueError):
            wert("unbekannt")

    def test_spalte(self):
        self.assertEqual([spalte(b) for b in ("A1", "Z9", "AA10", "AB12")], [0, 25, 26, 27])

    def test_reihenfolge_und_fehlende_werte(self):
        with tempfile.TemporaryDirectory() as ordner:
            datei = excel(ordner, [KOPF, ["A1", "Test  Brot", 999, 250, "x", 8.5, "TR", 50.1234, "-"],
                                   ["A2", "Ohne Zelle", 1, 2, "x", 3, None, 4, 5]])
            self.assertEqual(lebensmittel(datei), [["A1", "Test Brot", 250, 8.5, 50.123, 0, None],
                                                   ["A2", "Ohne Zelle", 2, 3, 4, None, 5]])

    def test_fehlende_spalte_ist_ein_fehler(self):
        with tempfile.TemporaryDirectory() as ordner, self.assertRaises(ValueError):
            lebensmittel(excel(ordner, [KOPF[:6]]))


if __name__ == "__main__":
    unittest.main()
