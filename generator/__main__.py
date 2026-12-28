"""Befehl, siehe python -m generator --help"""

import argparse
import json
import sys
import time
import tomllib
from pathlib import Path

from generator import bericht
from generator.bibliothek import Bibliothek
from generator.gerichte import MAHLZEITEN, ORDNE_ZU, Unbrauchbar, lies_regeln, plane

try:
    import langfuse_adapter
    from llm_adapter import Fehler, Obergrenze, bearbeite
except ImportError:
    sys.exit("Der llm_adapter fehlt oder ist zu alt. Stell PYTHONPATH=~/GitHub/llm_adapter vor den Befehl und hol in GitHub Desktop den neuesten Stand.")

TESTTAGE = Path(__file__).with_name("testtage.toml")
QUELLE = "kalorien-generator"  # unter diesem Namen stehen die Aufrufe in Langfuse
DENKEN = "low"  # die Mengen rechnet das Programm, langes Überlegen lohnt nicht
HOECHSTENS = 6000  # Token je Antwort samt Überlegen, auf dem MacBook Air rund drei Minuten


def melde(text):
    print(f"  {text}", file=sys.stderr, flush=True)


class Modell:
    """Stellt dem Modell Aufgaben über den llm_adapter, der jeden Aufruf in Langfuse aufzeichnet."""

    def __init__(self, name):
        self.name, self.aufrufe = name, 0

    def __call__(self, anweisung, text, temperatur):
        self.aufrufe += 1
        beginn = time.monotonic()
        try:
            return json.loads(bearbeite(anweisung, text, self.name, temperatur=temperatur, als_json=True, denken=DENKEN, hoechstens=HOECHSTENS, quelle=QUELLE).text)
        except Obergrenze as fehler:
            raise Unbrauchbar(str(fehler)) from None
        except Fehler as fehler:
            if "gültiges JSON" in str(fehler):  # ein neuer Versuch kann helfen, bei allen anderen Fehlern nicht
                raise Unbrauchbar("Die Antwort war kein gültiges JSON.") from None
            raise
        finally:
            melde(f"  {'Zutaten zuordnen' if anweisung == ORDNE_ZU else 'Gericht erfinden'}: {time.monotonic() - beginn:.0f} s")


def ziel_aus(kcal, eiweiss, fett, kohlenhydrate=None):
    rest = (kcal - 4 * eiweiss - 9 * fett) / 4 if kohlenhydrate is None else kohlenhydrate
    if min(kcal, eiweiss, fett, rest) <= 0:
        sys.exit("Das Ziel geht nicht auf: Kalorien, Eiweiß, Kohlenhydrate und Fett müssen größer als 0 sein.")
    return {"kcal": kcal, "eiweiss": eiweiss, "kohlenhydrate": rest, "fett": fett}


def lauf(titel, ziel, mahlzeiten, offen, wuensche, **teile):
    beginn, vorher = time.monotonic(), teile["frage"].aufrufe
    ergebnisse, hinweise = plane(ziel, mahlzeiten, offen, wuensche, melde=melde, **teile)
    return {"titel": titel, "ziel": ziel, "wuensche": wuensche, "ergebnisse": ergebnisse, "hinweise": hinweise,
            "sekunden": time.monotonic() - beginn, "aufrufe": teile["frage"].aufrufe - vorher}


def probelauf(nur, datei, teile):
    faelle = tomllib.loads(TESTTAGE.read_text(encoding="utf-8"))
    alle = [(f, list(MAHLZEITEN), list(MAHLZEITEN)) for f in faelle["tag"]]
    alle += [(f, [f["plane"]], f["offen"]) for f in faelle["mahlzeit"]]
    laeufe = []
    for nr, (fall, mahlzeiten, offen) in enumerate(alle[:nur], 1):
        print(f"{nr} von {len(alle[:nur])}: {fall['name']} …", file=sys.stderr, flush=True)
        ziel = ziel_aus(fall["kcal"], fall["eiweiss"], fall["fett"])
        wuensche = {n: fall.get(n) for n in ("gern", "nicht", "kochzeit_min")}
        laeufe.append(lauf(fall["name"], ziel, mahlzeiten, offen, wuensche, **teile))
        # Nach jedem Fall gespeichert, damit ein Abbruch nichts kostet.
        datei.write_text(bericht.probelauf(laeufe, teile["regeln"]), encoding="utf-8")
    print(f"Fertig. Der Bericht liegt in {datei}")


def main():
    p = argparse.ArgumentParser(prog="generator", description="Plant Gerichte passend zum Tagesziel.")
    p.add_argument("--modell", default="lokal", help="Name aus modelle.toml des llm_adapter")
    befehle = p.add_subparsers(dest="befehl", required=True)
    probe = befehle.add_parser("probelauf", help="plant zehn erfundene Tage und fünf einzelne Mahlzeiten und schreibt einen Bericht")
    probe.add_argument("--nur", type=int, help="nur so viele Fälle, zum Ausprobieren")
    probe.add_argument("--bericht", type=Path, default=Path.home() / "kalorien-probelauf.md")
    ein = befehle.add_parser("plan", help="plant einen Tag oder eine Mahlzeit")
    ein.add_argument("--mahlzeit", choices=["tag", *MAHLZEITEN], default="tag")
    ein.add_argument("--offen", nargs="+", choices=list(MAHLZEITEN), default=list(MAHLZEITEN), help="Mahlzeiten, die sich das Ziel teilen")
    for n, hilfe in (("kcal", "Kalorien, die am Tag noch übrig sind"), ("eiweiss", "Gramm"), ("fett", "Gramm")):
        ein.add_argument(f"--{n}", type=float, required=True, help=hilfe)
    ein.add_argument("--kohlenhydrate", type=float, help="Gramm, sonst der Rest aus Kalorien, Eiweiß und Fett")
    ein.add_argument("--gern", default="")
    ein.add_argument("--nicht", default="", help="No-Gos, mit Komma getrennt")
    ein.add_argument("--kochzeit", type=int, help="höchstens so viele Minuten")
    a = p.parse_args()

    if not langfuse_adapter.eingerichtet():
        print("Hinweis: Langfuse ist nicht eingerichtet, die Aufrufe werden dort nicht zu sehen sein.", file=sys.stderr)
    teile = {"regeln": lies_regeln(), "bibliothek": Bibliothek.lade(), "frage": Modell(a.modell)}
    try:
        if a.befehl == "probelauf":
            return probelauf(a.nur, a.bericht, teile)
        mahlzeiten = a.offen if a.mahlzeit == "tag" else [a.mahlzeit]
        if a.mahlzeit != "tag" and a.mahlzeit not in a.offen:
            sys.exit("Die geplante Mahlzeit muss auch unter --offen stehen.")
        l = lauf("Dein Plan", ziel_aus(a.kcal, a.eiweiss, a.fett, a.kohlenhydrate), mahlzeiten, a.offen,
                 {"gern": a.gern, "nicht": a.nicht, "kochzeit_min": a.kochzeit}, **teile)
        print(bericht.plan(l["titel"], l["ziel"], l["ergebnisse"], l["hinweise"], teile["regeln"]))
    except Fehler as fehler:
        sys.exit(f"Abgebrochen: {fehler}")


if __name__ == "__main__":
    main()
