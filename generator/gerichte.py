"""Der Ablauf: Das Modell erfindet ein Gericht, das Programm ordnet zu, rechnet, prüft und lässt nachbessern."""

import tomllib
from pathlib import Path

from generator.bibliothek import schlicht
from generator.mengen import NAMEN, abweichungen, gemuese, passe_an, summe, teile_auf
from generator.nogos import NoGos

REGELN = Path(__file__).with_name("regeln.toml")
NACHBESSERUNGEN = 2
FEHLT = "steht nicht in der Bibliothek"
MAHLZEITEN = {"fruehstueck": "Frühstück", "mittag": "Mittagessen", "abend": "Abendessen"}

ERFINDE = """Denk dir ein Gericht für eine Person aus. Der Text nennt die Mahlzeit, ihr Ziel und die Wünsche.
{regeln}
- Triff das Ziel ungefähr. Die genauen Mengen rechnet danach ein Programm aus.
- Ein No-Go darf nirgends vorkommen, auch nicht als Teil einer anderen Zutat.
- Liste jede Zutat mit Kalorien einzeln auf, auch das Öl zum Braten. Nenn einfache Grundzutaten ohne Marken, zum Beispiel "Hähnchenbrustfilet", "Naturreis" oder "Kidneybohnen, Konserve".
- Gramm gelten für die rohe, ungekochte Zutat, bei Konserven abgetropft.
- Salz, Pfeffer, Kräuter und andere Gewürze stehen nur unter "gewuerze", Wasser nur in der Zubereitung.
- Schreib in die Zubereitung keine Mengen, denn sie ändern sich noch.
- Steht im Text "Bisheriger Vorschlag", dann behebe genau das, was dort als Problem steht.
Antworte auf Deutsch als JSON:
{{"name": "Name des Gerichts", "zutaten": [{{"name": "Zutat", "gramm": 100}}], "gewuerze": ["Salz"], "zubereitung": ["Schritt 1", "Schritt 2"]}}"""

ORDNE_ZU = """Zu jeder Zutat stehen im Text nummerierte Einträge aus einer Lebensmittelliste. Wähle je Zutat den Eintrag, der dasselbe Lebensmittel meint.
- Nimm die rohe oder trockene Form, außer die Zutat heißt ausdrücklich gekocht oder gebraten. Bei Konserven nimm die abgetropfte Konserve.
- Nennt die Zutat keine Sorte, nimm die übliche.
- Meint kein Eintrag dasselbe Lebensmittel, antworte mit 0. Rate nicht.
Antworte als JSON mit der Zutat und der Nummer, zum Beispiel {"Reis": 2, "Tofu": 0}"""


class Unbrauchbar(Exception):
    """Dieser Vorschlag taugt nicht, ein neuer Versuch lohnt sich. bisher ist das Gericht, das nachgebessert werden soll."""

    def __init__(self, grund, bisher=None):
        super().__init__(grund)
        self.bisher = bisher


def lies_regeln(datei=REGELN):
    with open(datei, "rb") as inhalt:
        return tomllib.load(inhalt)


def plane(rest, mahlzeiten, offen, wuensche, *, regeln, bibliothek, frage, melde=lambda text: None):
    """Plant die mahlzeiten und gibt je Mahlzeit ein Ergebnis zurück, dazu Hinweise.

    rest: was vom Tagesziel noch übrig ist, offen: alle Mahlzeiten, die sich das teilen.
    wuensche: {"gern", "nicht", "kochzeit_min"} wie in der App.
    frage(anweisung, text, temperatur) stellt dem Modell eine Aufgabe und gibt sein JSON zurück.
    melde(text) erfährt, welcher Versuch gerade läuft und warum einer nicht brauchbar war.
    """
    nogos = NoGos(wuensche.get("nicht") or "", regeln, bibliothek)
    hinweise = [f"Das No-Go „{n}“ kennt die Bibliothek nicht. Geprüft wird nur, ob eine Zutat so heißt." for n in nogos.unbekannt]
    rest, offen, ergebnisse = dict(rest), list(offen), []
    for mahlzeit in mahlzeiten:
        ziel = teile_auf(rest, mahlzeit, offen, regeln)
        andere = [e["name"] for e in ergebnisse if e.get("name")]
        e = _plane_mahlzeit(mahlzeit, ziel, wuensche, andere, nogos, regeln, bibliothek, frage, melde)
        ergebnisse.append(e)
        # Was ein Gericht zu viel oder zu wenig hat, gleichen die nächsten aus. Ohne fertige Mengen bleibt sein Anteil frei.
        verbraucht = e["werte"] if e["stand"] == "fertig" else ziel
        rest = {n: rest[n] - verbraucht[n] for n in rest}
        offen.remove(mahlzeit)
    return ergebnisse, hinweise


def _plane_mahlzeit(mahlzeit, ziel, wuensche, andere, nogos, regeln, bibliothek, frage, melde):
    gruende, bisher = [], None
    for versuch in range(1, 2 + NACHBESSERUNGEN):
        melde(f"{MAHLZEITEN[mahlzeit]}, Versuch {versuch}")
        try:
            gericht = _erfinde(mahlzeit, ziel, wuensche, andere, gruende[-1:], bisher, regeln, frage)
            for name in [*(z["name"] for z in gericht["zutaten"]), *gericht["gewuerze"]]:
                _pruefe_nogo(nogos, gericht, name)
            fertig = _rechne(gericht, mahlzeit, ziel, nogos, regeln, bibliothek, frage)
            return {"mahlzeit": mahlzeit, "ziel": ziel, "fehlversuche": gruende, **fertig}
        except Unbrauchbar as problem:
            gruende.append(str(problem))
            melde(f"Nicht brauchbar: {problem}")
            bisher = problem.bisher
    return {"mahlzeit": mahlzeit, "ziel": ziel, "fehlversuche": gruende, "stand": "gescheitert"}


def _erfinde(mahlzeit, ziel, wuensche, andere, problem, bisher, regeln, frage):
    text = [
        f"Mahlzeit: {MAHLZEITEN[mahlzeit]}",
        f"Ziel: {ziel['kcal']:.0f} kcal, {ziel['eiweiss']:.0f} g Eiweiß, {ziel['kohlenhydrate']:.0f} g Kohlenhydrate, {ziel['fett']:.0f} g Fett",
        f"No-Gos: {wuensche.get('nicht') or 'keine'}",
        f"Isst gern: {wuensche.get('gern') or 'keine Angabe'}",
    ]
    if wuensche.get("kochzeit_min"):
        text.append(f"Höchstens {wuensche['kochzeit_min']} Minuten Kochzeit")
    if andere:
        text.append(f"Heute gibt es schon: {'; '.join(andere)}. Nimm etwas anderes mit einer anderen Eiweißquelle.")
    if bisher:
        zutaten = ", ".join(f"{z['name']} {z['gramm']:g} g" for z in bisher["zutaten"])
        text.append(f"Bisheriger Vorschlag: {bisher['name']} aus {zutaten}. Problem: {problem[0]}")
    elif problem:
        text.append(f"Der letzte Vorschlag war unbrauchbar: {problem[0]} Denk dir ein anderes Gericht aus.")
    saetze = "\n".join(f"- {r}" for r in regeln["regeln"])
    return _pruefe_form(frage(ERFINDE.format(regeln=saetze), "\n".join(text), 0.8))


def _pruefe_form(antwort):
    """Das Modell hält sich nicht immer an die Form."""
    try:
        zutaten = [{"name": str(z["name"]).strip(), "gramm": float(z["gramm"])} for z in antwort["zutaten"]]
        gericht = {"name": str(antwort["name"]).strip(), "zutaten": zutaten,
                   "gewuerze": [str(g) for g in antwort.get("gewuerze") or []],
                   "zubereitung": [str(s) for s in antwort.get("zubereitung") or []]}
    except (KeyError, TypeError, ValueError, AttributeError):
        raise Unbrauchbar("Die Antwort hatte nicht die verlangte Form.") from None
    if not gericht["name"] or not zutaten or not all(z["name"] and 0 < z["gramm"] <= 2000 for z in zutaten):
        raise Unbrauchbar("Die Antwort hatte keine brauchbaren Zutaten.")
    return gericht


def _pruefe_nogo(nogos, gericht, name, lebensmittel=None):
    nogo = nogos.treffer(name, lebensmittel)
    if nogo:
        raise Unbrauchbar(f"{gericht['name']} enthält {name}. Das verstößt gegen das No-Go „{nogo}“.")


def _rechne(gericht, mahlzeit, ziel, nogos, regeln, bibliothek, frage):
    zugeordnet = _ordne_zu([z["name"] for z in gericht["zutaten"]], bibliothek, frage)
    offen, zutaten = [], []
    for z in gericht["zutaten"]:
        l, aehnlich, grund = zugeordnet[z["name"]]
        if l is None:
            offen.append({"name": z["name"], "grund": grund, "aehnlich": aehnlich})
            continue
        _pruefe_nogo(nogos, gericht, z["name"], l)
        if l.fehlende():
            offen.append({"name": z["name"], "grund": f"Werte fehlen: {', '.join(NAMEN[n] for n in l.fehlende())}", "aehnlich": [l.name]})
        zutaten.append((l, z["gramm"]))
    kopf = {n: gericht[n] for n in ("name", "gewuerze", "zubereitung")}
    if offen:
        # Die Mengen rechnet das Programm erst, wenn El Marc die offenen Zutaten ergänzt hat.
        return {"stand": "offen", **kopf, "zutaten": gericht["zutaten"], "offen": offen}

    noetig = regeln["gemuese_mindestens"] if mahlzeit != "fruehstueck" else 0
    zutaten = passe_an(zutaten, ziel, regeln, noetig)
    werte = summe(zutaten)
    probleme = abweichungen(werte, ziel, regeln)
    if gemuese(zutaten, regeln) < noetig:
        probleme.append(f"Gemüse: nur {gemuese(zutaten, regeln)} g, nötig sind {noetig} g")
    if probleme:
        # Nachgebessert wird das Gericht mit den besten Mengen, denn darauf beziehen sich die Probleme.
        beste = [{"name": z["name"], "gramm": g} for z, (_, g) in zip(gericht["zutaten"], zutaten)]
        raise Unbrauchbar("; ".join(probleme), bisher={**gericht, "zutaten": beste})
    genau = [{"name": z["name"], "eintrag": l.name, "code": l.code, "gramm": g} for z, (l, g) in zip(gericht["zutaten"], zutaten)]
    return {"stand": "fertig", **kopf, "zutaten": genau, "werte": werte}


def _ordne_zu(namen, bibliothek, frage):
    """Je Zutat der Eintrag, die Namen ähnlicher Einträge und der Grund, falls es keinen Eintrag gibt.

    Bei mehreren möglichen wählt das Modell aus."""
    ergebnis, unklar = {}, {}
    for name in dict.fromkeys(namen):
        genau = bibliothek.eindeutig(name)
        kandidaten = [genau] if genau else bibliothek.suche(name)
        ergebnis[name] = (genau, [l.name for l in kandidaten[:5]], FEHLT)
        if kandidaten and not genau:
            unklar[name] = kandidaten
    if unklar:
        text = "\n\n".join("\n".join([f"Zutat: {name}", *(f"{i}. {l.name}" for i, l in enumerate(liste, 1))]) for name, liste in unklar.items())
        wahl = frage(ORDNE_ZU, text, 0)
        wahl = {schlicht(n): str(nummer) for n, nummer in wahl.items()} if isinstance(wahl, dict) else {}
        for name, liste in unklar.items():
            nummer, aehnlich = wahl.get(schlicht(name), ""), ergebnis[name][1]
            if nummer in map(str, range(1, len(liste) + 1)):
                ergebnis[name] = (liste[int(nummer) - 1], aehnlich, None)
            elif nummer != "0":
                ergebnis[name] = (None, aehnlich, "das Modell hat keinen Eintrag ausgewählt")
    return ergebnis
