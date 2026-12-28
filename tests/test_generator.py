import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from generator import bericht
from generator.bibliothek import Bibliothek, Lebensmittel
from generator.gerichte import Unbrauchbar, lies_regeln, plane
from generator.mengen import abweichungen, gemuese, passe_an, summe, teile_auf
from generator.nogos import NoGos

REGELN, BIB = lies_regeln(), Bibliothek.lade()
ALLE = ["fruehstueck", "mittag", "abend"]
ZIEL = {"kcal": 700, "eiweiss": 55, "kohlenhydrate": 71, "fett": 22}


def gericht(name="Hähnchen mit Reis", **zutaten):
    return {"name": name, "zutaten": [{"name": n, "gramm": g} for n, g in zutaten.items()], "gewuerze": ["Salz"], "zubereitung": ["Braten"]}


GUT = gericht(Hähnchenbrust=150, Naturreis=80, Brokkoli=200, Olivenöl=12)


class Modell:
    """Gibt vorgegebene Antworten und merkt sich die Fragen. Zuordnungen beantwortet es getrennt."""

    def __init__(self, *antworten, wahl=None):
        self.antworten, self.wahl, self.fragen, self.zuordnungen = list(antworten), wahl or {}, [], []

    def __call__(self, anweisung, text, temperatur):
        if anweisung.startswith("Zu jeder Zutat"):
            self.zuordnungen.append(text)
            return self.gib(self.wahl)
        self.fragen.append(text)
        return self.gib(self.antworten.pop(0))

    def gib(self, antwort):
        if isinstance(antwort, Exception):
            raise antwort
        return antwort


def abendessen(modell, bibliothek=BIB, ziel=ZIEL, **wuensche):
    ergebnisse, hinweise = plane(ziel, ["abend"], ["abend"], wuensche, regeln=REGELN, bibliothek=bibliothek, frage=modell)
    return ergebnisse[0], hinweise


class Suche(unittest.TestCase):
    def test_eindeutige_namen(self):
        for name, erwartet in {"Brokkoli": "Broccoli roh", "Haferflocken": "Hafer Flocken", "Eier": "Hühnerei roh", "Paprika, rot": "Gemüsepaprika rot, roh", "Naturreis": "Reis unpoliert, roh"}.items():
            self.assertEqual(BIB.eindeutig(name).name, erwartet)

    def test_richtiger_eintrag_ist_dabei(self):
        for name, erwartet in {"zarte Haferflocken": "Hafer Flocken", "Cherrytomaten": "Tomate roh", "Lachsfilet": "Lachs roh", "rote Linsen": "Linse rot reif",
                               "Kidneybohnen, Konserve": "Kidneybohne reif, Konserve, abgetropft", "Reis": "Reis poliert, roh", "Naturjoghurt": "Joghurt mild, mind. 3,5 % Fett"}.items():
            self.assertIn(erwartet, [l.name for l in BIB.suche(name)], name)

    def test_nur_rohe_eintraege_wenn_es_sie_gibt(self):
        self.assertFalse([l.name for l in BIB.suche("Kartoffeln") if "gekocht" in l.name])

    def test_ausdruecklich_gekochtes(self):
        for name, erwartet in {"Linsen, gekocht": "Linse reif, gekocht", "gekochte Kichererbsen": "Kichererbse reif, gekocht", "Vollkornpasta": "Vollkornteigwaren eifrei, roh"}.items():
            self.assertEqual(BIB.suche(name)[0].name, erwartet, name)

    def test_eigene_lebensmittel_zaehlen_mit(self):
        self.assertEqual(Bibliothek.lade([["x1", "Omas Brotaufstrich", 200, 10, 10, 13, None]]).eindeutig("Omas Brotaufstrich").code, "x1")


class Mengen(unittest.TestCase):
    def test_aufteilen_nach_offenen_mahlzeiten(self):
        rest = {"kcal": 1500, "eiweiss": 100, "kohlenhydrate": 150, "fett": 50}
        self.assertEqual(teile_auf(rest, "mittag", ["mittag", "abend"], REGELN)["kcal"], 800)
        self.assertEqual(teile_auf(rest, "abend", ["abend"], REGELN), rest)
        self.assertAlmostEqual(sum(teile_auf(rest, m, ALLE, REGELN)["kcal"] for m in ALLE), 1500)

    def test_trifft_das_ziel_in_den_grenzen(self):
        vorher = [(BIB.eindeutig(z["name"]), z["gramm"]) for z in GUT["zutaten"]]
        nachher = passe_an(vorher, ZIEL, REGELN, 150)
        self.assertEqual(abweichungen(summe(nachher), ZIEL, REGELN), [])
        self.assertGreaterEqual(gemuese(nachher, REGELN), 150)
        for (_, a), (_, b) in zip(vorher, nachher):
            self.assertTrue(a * 0.5 - 2.5 <= b <= a * 2 + 2.5)

    def test_hoechstens_300_g_von_einem_gemuese(self):
        # Ohne die Grenze kamen für dieses Abendessen 400 g Brokkoli heraus.
        ziel = {"kcal": 665, "eiweiss": 56, "kohlenhydrate": 63, "fett": 21}
        vorher = [(BIB.suche(n)[0], g) for n, g in {"Lachsfilet": 120, "Vollkornpasta": 55, "Brokkoli": 200, "Olivenöl": 5}.items()]
        self.assertEqual(passe_an(vorher, ziel, REGELN, 150)[2][1], 300)
        self.assertEqual(passe_an([(vorher[2][0], 900)], ziel, REGELN, 150)[0][1], 300)

    def test_abweichung_sagt_was_fehlt(self):
        werte = {**ZIEL, "eiweiss": 35, "fett": 40}
        self.assertEqual(abweichungen(werte, ZIEL, REGELN), ["Eiweiß: 20 g zu wenig", "Fett: 18 g zu viel"])

    def test_fehlender_ballaststoffwert_wird_nicht_zu_null(self):
        self.assertIsNone(summe([(Lebensmittel("x", "X", 1, 1, 1, 1, None), 100)])["ballaststoffe"])


class Verbote(unittest.TestCase):
    def treffer(self, nogo, zutat):
        return NoGos(nogo, REGELN, BIB).treffer(zutat, BIB.eindeutig(zutat))

    def test_gruppe_trifft_einzelne_lebensmittel(self):
        for nogo, zutat in [("Fisch", "Lachs"), ("keine Pilze", "Champignon"), ("Milchprodukte", "Hirtenkäse"), ("Nüsse", "Mandelmus"), ("Eier", "Ei"), ("Fleisch", "Hähnchenbrust")]:
            self.assertTrue(self.treffer(nogo, zutat), (nogo, zutat))

    def test_kein_falscher_alarm(self):
        for nogo, zutat in [("Ei", "Naturreis"), ("Oliven", "Olivenöl"), ("Milch", "Kokosmilch"), ("Nüsse", "Muskatnuss"), ("Tomaten", "Brokkoli"), ("", "Lachs")]:
            self.assertIsNone(self.treffer(nogo, zutat), (nogo, zutat))

    def test_mehrere_und_einzelne(self):
        self.assertEqual(self.treffer("Fisch, Rosenkohl und Tomaten", "Cherrytomaten"), "Tomaten")

    def test_unbekanntes_wird_gemeldet(self):
        self.assertEqual(NoGos("Fisch, Glibberzeug", REGELN, BIB).unbekannt, ["Glibberzeug"])


class Ablauf(unittest.TestCase):
    def test_fertiges_gericht(self):
        modell = Modell(GUT)
        e, hinweise = abendessen(modell)
        self.assertEqual((e["stand"], e["fehlversuche"], hinweise), ("fertig", [], []))
        self.assertEqual(abweichungen(e["werte"], ZIEL, REGELN), [])
        self.assertEqual(modell.zuordnungen, [])  # alles eindeutig, das spart einen Aufruf

    def test_das_modell_waehlt_unter_mehreren_eintraegen(self):
        antwort = gericht(Putenbrustfilet=150, Naturreis=80, Brokkoli=200, Olivenöl=12)
        modell = Modell(antwort, wahl={"putenbrustfilet ": "2"})
        e, _ = abendessen(modell)
        self.assertEqual(e["zutaten"][0]["eintrag"], "Pute Brust, ohne Haut, tiefgefroren")
        self.assertNotIn("Naturreis", modell.zuordnungen[0])

    def test_zutat_fehlt_in_der_bibliothek(self):
        keine = "das Modell hat keinen Eintrag ausgewählt"
        for wahl, grund in (({"Putenbrustfilet": 0}, "steht nicht in der Bibliothek"), ({"Putenbrustfilet": 99}, keine), ({}, keine), ("Unsinn", keine)):
            e, _ = abendessen(Modell(gericht(Putenbrustfilet=150, Naturreis=80), wahl=wahl))
            self.assertEqual((e["stand"], e["offen"][0]["name"], e["offen"][0]["grund"]), ("offen", "Putenbrustfilet", grund))
            self.assertIn("Pute Brust, ohne Haut, roh", e["offen"][0]["aehnlich"])

    def test_werte_fehlen(self):
        e, _ = abendessen(Modell(gericht(Omas_Aufstrich=50, Naturreis=80)), Bibliothek.lade([["x1", "Omas Aufstrich", 200, None, 10, 13, None]]))
        self.assertEqual((e["stand"], e["offen"][0]["grund"]), ("offen", "Werte fehlen: Eiweiß"))

    def test_nogo_verwirft_das_gericht(self):
        modell = Modell(gericht("Lachs mit Reis", Lachs=150, Naturreis=80, Brokkoli=200), GUT)
        e, _ = abendessen(modell, nicht="Fisch")
        self.assertEqual((e["stand"], e["name"], len(e["fehlversuche"])), ("fertig", "Hähnchen mit Reis", 1))
        self.assertIn("No-Go „Fisch“", modell.fragen[1])
        self.assertIn("ein anderes Gericht", modell.fragen[1])

    def test_nogo_in_den_gewuerzen(self):
        e, _ = abendessen(Modell({**GUT, "gewuerze": ["Knoblauch"]}, GUT), nicht="Knoblauch")
        self.assertEqual(len(e["fehlversuche"]), 1)

    def test_verfehltes_ziel_wird_nachgebessert(self):
        modell = Modell(gericht(Naturreis=80, Brokkoli=200, Olivenöl=12), GUT)
        e, _ = abendessen(modell)
        self.assertEqual(e["stand"], "fertig")
        self.assertRegex(modell.fragen[1], r"Bisheriger Vorschlag: .*Naturreis \d+ g.*Problem: .*Eiweiß: \d+ g zu wenig")

    def test_nach_drei_versuchen_ist_schluss(self):
        modell = Modell({"name": "Nichts"}, gericht(), gericht(Brokkoli=100), GUT)
        e, _ = abendessen(modell)
        self.assertEqual((e["stand"], len(e["fehlversuche"]), len(modell.antworten)), ("gescheitert", 3, 1))

    def test_abgebrochene_antwort_ist_nur_ein_fehlversuch(self):
        abbruch = Unbrauchbar("Die Antwort war nach 6000 Token nicht fertig.")
        for modell in (Modell(abbruch, GUT), Modell(gericht(Putenbrustfilet=150), GUT, wahl=abbruch)):
            e, _ = abendessen(modell)
            self.assertEqual((e["stand"], e["fehlversuche"]), ("fertig", [str(abbruch)]))

    def test_meldet_jeden_versuch(self):
        meldungen = []
        plane(ZIEL, ["abend"], ["abend"], {}, regeln=REGELN, bibliothek=BIB, frage=Modell({"name": "Nichts"}, GUT), melde=meldungen.append)
        self.assertEqual(meldungen, ["Abendessen, Versuch 1", "Nicht brauchbar: Die Antwort hatte nicht die verlangte Form.", "Abendessen, Versuch 2"])

    def test_ganzer_tag_gleicht_aus_und_ein_fehlschlag_nimmt_den_anderen_nichts_weg(self):
        tag = {n: w * 100 / 35 for n, w in ZIEL.items()}
        kaputt = [{"name": "Nichts"}] * 3
        modell = Modell(*kaputt, GUT, {**GUT, "name": "Noch eins"})
        ergebnisse, _ = plane(tag, ALLE, ALLE, {}, regeln=REGELN, bibliothek=BIB, frage=modell)
        self.assertEqual([e["stand"] for e in ergebnisse], ["gescheitert", "fertig", "fertig"])
        self.assertAlmostEqual(ergebnisse[1]["ziel"]["kcal"], 800)
        self.assertAlmostEqual(ergebnisse[2]["ziel"]["kcal"], 2000 - 500 - ergebnisse[1]["werte"]["kcal"])
        self.assertIn("Heute gibt es schon: Hähnchen mit Reis", modell.fragen[-1])


class Bericht(unittest.TestCase):
    def test_zaehlt_tage_und_nennt_offene_zutaten(self):
        fertig, _ = abendessen(Modell(GUT))
        offen, _ = abendessen(Modell(gericht(Putenbrustfilet=150), wahl={"Putenbrustfilet": 0}))
        zwei = {n: 2 * w for n, w in ZIEL.items()}
        lauf = {"titel": "Test", "wuensche": {"nicht": "Fisch"}, "hinweise": [], "sekunden": 90, "aufrufe": 3}
        text = bericht.probelauf([{**lauf, "ziel": zwei, "ergebnisse": [fertig, fertig]}, {**lauf, "ziel": zwei, "ergebnisse": [fertig, offen]}], REGELN)
        self.assertIn("| Tage, die das Ziel treffen | 1 von 2 |", text)
        self.assertIn("Putenbrustfilet (steht nicht in der Bibliothek)", text)
        self.assertIn("1,5 Minuten", text)
