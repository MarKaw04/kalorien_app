"""Die Lebensmittel mit ihren Nährwerten: finden, was das Modell mit einer Zutat meint."""

import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

DATEI = Path(__file__).resolve().parent.parent / "daten" / "lebensmittel.json"
MAKROS = ("kcal", "eiweiss", "kohlenhydrate", "fett")
KANDIDATEN = 12  # so viele Einträge bekommt das Modell höchstens zur Auswahl

# Wörter, für die der Bundeslebensmittelschlüssel ein anderes benutzt. Links steht die Einzahl.
ANDERS = {
    "brokkoli": "broccoli", "ei": "huhnerei", "eier": "huhnerei", "eiweiss": "huhnerei eiklar", "huttenkase": "korniger frischkase",
    "magerquark": "speisequark magerstufe", "quark": "speisequark", "naturreis": "reis unpoliert", "vollkornreis": "reis unpoliert",
    "basmatireis": "reis poliert", "jasminreis": "reis poliert", "mohre": "karotte", "hahnchen": "hahnchen brustfilet",
    "hahnchenbrust": "hahnchen brustfilet", "huhnerbrust": "hahnchen brustfilet", "putenbrust": "pute brust", "nudel": "teigwaren",
    "pasta": "teigwaren", "spaghetti": "teigwaren", "penne": "teigwaren", "vollkornnudel": "vollkornteigwaren",
    "vollkornspaghetti": "vollkornteigwaren", "vollkornpenne": "vollkornteigwaren", "vollkornpasta": "vollkornteigwaren", "paprika": "gemusepaprika",
    "rinderhack": "rind hackfleisch", "rinderhackfleisch": "rind hackfleisch", "zwiebel": "speisezwiebel", "ol": "olivenol",
    "butter": "sussrahmbutter", "erdnussbutter": "erdnussmus", "hafermilch": "haferdrink", "sojamilch": "sojadrink",
    "mandelmilch": "mandeldrink", "lauchzwiebel": "fruhlingszwiebel", "toast": "weizentoastbrot", "nusse": "nuss",
    "walnusse": "walnuss", "haselnusse": "haselnuss", "erdnusse": "erdnuss", "putenbrustfilet": "pute brust",
    "rote": "rot", "roter": "rot", "gelbe": "gelb", "grune": "grun", "gruner": "grun", "weisse": "weiss", "schwarze": "schwarz",
    "gekochte": "gekocht", "gekochter": "gekocht", "gekochtes": "gekocht", "passierte": "passiert", "fusilli": "teigwaren",
    "vollkornfusilli": "vollkornteigwaren", "rinderfilet": "rind filet", "rindersteak": "rind steak", "putenschnitzel": "pute brust",
}
# Sagt nichts darüber, um welches Lebensmittel es geht
ZUSATZ = {"konserve", "dose", "glas", "frisch", "frische", "gehackt", "gehackte", "gerieben", "mager", "abgetropft", "fett", "natur"}
# Die Mengen des Modells sind roh gewogen. Zubereitete Einträge kommen nur dran, wenn es keinen rohen gibt
# oder die Zutat selbst so heißt, zum Beispiel „Linsen, gekocht“.
ZUBEREITET = re.compile(r"gekocht|gebraten|gedünstet|geschmort|gebacken|gegrillt|pochiert|frittiert|gegart|gedämpft|gargezogen|gratiniert")


@dataclass(frozen=True)
class Lebensmittel:
    code: str
    name: str
    kcal: float | None
    eiweiss: float | None
    kohlenhydrate: float | None
    fett: float | None
    ballaststoffe: float | None

    def fehlende(self):
        return [n for n in MAKROS if getattr(self, n) is None]


def schlicht(text):
    """Kleinbuchstaben ohne Umlautpunkte, Bindestriche und Satzzeichen."""
    ohne = "".join(z for z in unicodedata.normalize("NFD", text.lower()) if not unicodedata.combining(z))
    return re.sub(r"[^a-z0-9]+", " ", re.sub(r"(?<=[a-z])-(?=[a-z])", "", ohne.replace("ß", "ss"))).strip()


def einzahl(wort):
    """„kartoffeln“ findet auch „Kartoffel“."""
    return re.sub(r"(?<=[el])n$|(?<=[^siu])s$|(?<=kern)e$", "", wort) if len(wort) > 4 else wort


class Bibliothek:
    def __init__(self, zeilen):
        self.alle = [Lebensmittel(*zeile) for zeile in zeilen]
        self._woerter = [schlicht(l.name).split() for l in self.alle]
        # Das Lebensmittel selbst, ohne Zusätze: „Tomate“ aus „Tomate in Öl“
        self._kern = [schlicht(re.split(r"[(,]| (?:mit|für|aus|in) ", l.name)[0]).split() for l in self.alle]

    @classmethod
    def lade(cls, eigene=()):
        """eigene: Zeilen wie in der Datei, [Code, Name, kcal, Eiweiß, Kohlenhydrate, Fett, Ballaststoffe]"""
        return cls([*eigene, *json.loads(DATEI.read_text(encoding="utf-8"))])

    def suche(self, name):
        """Passende Einträge, der beste zuerst."""
        treffer = {}
        for strafe, woerter in enumerate(_fassungen(name)):
            for i in range(len(self.alle)):
                rang = self._rang(i, woerter)
                if rang is not None:
                    treffer[i] = min(treffer.get(i, 99), rang + strafe * 10)
        for i, rang in self._teile(name).items():
            treffer.setdefault(i, 90 + rang)
        einfach = {i: r for i, r in treffer.items() if self.alle[i].code[:1] not in "XY"} or treffer  # X und Y sind Gerichte
        roh = {} if ZUBEREITET.search(name.lower()) else {i: r for i, r in einfach.items() if not ZUBEREITET.search(self.alle[i].name)}
        folge = sorted((roh or einfach).items(), key=lambda t: (t[1], len(self.alle[t[0]].name), self.alle[t[0]].name))
        return [self.alle[i] for i, _ in folge[:KANDIDATEN]]

    def eindeutig(self, name):
        """Der Eintrag, der genau so heißt, höchstens mit dem Zusatz „roh“. Sonst None."""
        gesucht = {"".join(_fassungen(name)[0]), "".join(schlicht(name).split())}
        genau = [l for l, w in zip(self.alle, self._woerter) if "".join(w[:-1] if w[-1:] == ["roh"] else w) in gesucht]
        return genau[0] if len(genau) == 1 else None

    def _rang(self, i, gesucht):
        """Kleiner ist besser, None heißt kein Treffer. Leerzeichen zählen nicht: „Haferflocken“ findet „Hafer Flocken“."""
        woerter, kern, stueck = self._woerter[i], self._kern[i], "".join(gesucht)
        alles = "".join(woerter)
        if not all(g in alles for g in gesucht):
            return None
        if alles.startswith(stueck) and stueck in {"".join(woerter[: n + 1]) for n in range(len(woerter))}:
            rang = 0
        elif gesucht[0] in kern and all(g in woerter for g in gesucht):
            rang = 1
        elif len(gesucht[0]) > 3 and any(w.endswith(gesucht[0]) for w in kern):
            rang = 2
        elif all(any(w.startswith(g) for w in woerter) for g in gesucht):
            rang = 3
        elif len(stueck) > 3:
            rang = 4
        else:
            return None  # „Ei“ steckt auch in „Reis“
        return rang

    def _teile(self, name):
        """Letzter Versuch für zusammengesetzte Wörter: „Cherrytomaten“ endet auf „Tomate“, „Lachsfilet“ beginnt mit „Lachs“."""
        treffer = {}
        for wort in {einzahl(w) for w in schlicht(name).split()} - ZUSATZ:
            for i, kern in enumerate(self._kern):
                for k in kern:
                    if len(k) > 3 and k != "filet" and (wort.endswith(k) or wort.startswith(k)):
                        treffer[i] = min(treffer.get(i, 99), 0 if wort.endswith(k) else 1)
        return treffer


def _fassungen(name):
    """Der Name mit den Wörtern des Schlüssels, dann ohne Zusätze, dann jedes längere Wort für sich."""
    def uebersetzt(text):
        teile = [teil for w in schlicht(text).split() for teil in (ANDERS.get(w) or ANDERS.get(einzahl(w)) or einzahl(w)).split()]
        return sorted(teile, key=lambda t: t == "gekocht")  # „gekochte Linsen“ stehen als „Linse reif, gekocht“ im Schlüssel

    fassungen = [uebersetzt(name), uebersetzt(re.split(r"[,(]", name)[0]), *([w] for w in uebersetzt(name) if len(w) > 3 and w not in ZUSATZ)]
    return [f for i, f in enumerate(fassungen) if f and f not in fassungen[:i]]
