"""Rechnet die Grammzahlen aus, mit denen ein Gericht sein Ziel trifft."""

from generator.bibliothek import MAKROS

NAMEN = {"kcal": "Kalorien", "eiweiss": "Eiweiß", "kohlenhydrate": "Kohlenhydrate", "fett": "Fett"}
WERTE = (*MAKROS, "ballaststoffe")
TREUE = 0.02  # so stark zieht jede Zutat zur Menge des Modells zurück, solange das Ziel getroffen wird
RUNDEN = 400


def summe(zutaten):
    """zutaten: [(Lebensmittel, Gramm)]. Ein fehlender Ballaststoffwert bleibt fehlend und wird nie zu 0."""
    ergebnis = {}
    for n in WERTE:
        einzeln = [getattr(l, n) for l, _ in zutaten]
        ergebnis[n] = None if None in einzeln else sum(w * g / 100 for w, (_, g) in zip(einzeln, zutaten))
    return ergebnis


def gemuese(zutaten, regeln):
    return sum(g for l, g in zutaten if l.code.startswith(tuple(regeln["gemuese_codes"])))


def passe_an(zutaten, ziel, regeln, gemuese_noetig=0):
    """Verschiebt die Mengen des Modells in den erlaubten Grenzen, bis die Nährwerte dem Ziel möglichst nahe kommen.

    Kleinste Fehlerquadrate, gelöst Zutat für Zutat: Jede bekommt der Reihe nach die Menge, die gerade am besten passt.
    """
    klein, gross = regeln["mengen"]["kleinster_faktor"], regeln["mengen"]["groesster_faktor"]
    vorhanden = gemuese(zutaten, regeln)
    noetig = min(gross, gemuese_noetig / vorhanden) if vorhanden else klein
    grenzen = [
        (g * (max(klein, noetig) if gemuese([(l, g)], regeln) else klein), g * gross) for l, g in zutaten
    ]
    hoechstens = regeln["gemuese_hoechstens"]
    grenzen = [(min(a, hoechstens), min(b, hoechstens)) if gemuese([z], regeln) else (a, b) for z, (a, b) in zip(zutaten, grenzen)]
    # Abweichungen zählen gemessen an der erlaubten Genauigkeit.
    spielraum = {n: ziel[n] * regeln["genauigkeit"][n] / 100 for n in MAKROS}
    mengen = [min(max(g, a), b) for (_, g), (a, b) in zip(zutaten, grenzen)]
    je_gramm = [{n: getattr(l, n) / 100 / spielraum[n] for n in MAKROS} for l, _ in zutaten]
    fehlt = {n: ziel[n] / spielraum[n] - sum(j[n] * m for j, m in zip(je_gramm, mengen)) for n in MAKROS}
    for _ in range(RUNDEN):
        for i, (_, wunsch) in enumerate(zutaten):
            zug = TREUE / wunsch**2
            oben = sum(je_gramm[i][n] * (fehlt[n] + je_gramm[i][n] * mengen[i]) for n in MAKROS) + zug * wunsch
            neu = min(max(oben / (sum(w * w for w in je_gramm[i].values()) + zug), grenzen[i][0]), grenzen[i][1])
            for n in MAKROS:
                fehlt[n] -= je_gramm[i][n] * (neu - mengen[i])
            mengen[i] = neu
    return [(l, _runde(m)) for (l, _), m in zip(zutaten, mengen)]


def _runde(menge):
    """Auf 5 g, kleine Mengen wie Öl auf 1 g. Genauer wiegt in der Küche niemand."""
    return 5 * round(menge / 5) if menge >= 30 else max(1, round(menge))


def abweichungen(werte, ziel, regeln):
    """Was das Ziel verfehlt, als lesbare Sätze. Leer heißt getroffen."""
    texte = []
    for n in MAKROS:
        abstand = werte[n] - ziel[n]
        if abs(abstand) > ziel[n] * regeln["genauigkeit"][n] / 100:
            einheit = "kcal" if n == "kcal" else "g"
            texte.append(f"{NAMEN[n]}: {abs(round(abstand))} {einheit} zu {'viel' if abstand > 0 else 'wenig'}")
    return texte


def teile_auf(rest, mahlzeit, offen, regeln):
    """Der Anteil einer Mahlzeit an dem, was am Tag noch übrig ist, aufgeteilt auf alle offenen Mahlzeiten."""
    anteile = regeln["anteile"]
    anteil = anteile[mahlzeit] / sum(anteile[m] for m in offen)
    return {n: rest[n] * anteil for n in MAKROS}
