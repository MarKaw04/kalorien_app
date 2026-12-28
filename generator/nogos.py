"""Prüft Zutaten gegen die No-Gos. Das schützt nicht sicher vor Allergien."""

import re

from generator.bibliothek import einzahl, schlicht


class NoGos:
    def __init__(self, text, regeln, bibliothek):
        """text: wie in der App eingegeben, zum Beispiel „Fisch, Rosenkohl und Pilze“"""
        self.liste = []  # [(Name, Codes, Wörter, Ausnahmen)]
        self.unbekannt = []  # dazu gibt es weder eine Gruppe noch ein Lebensmittel
        gruppen = {schlicht(n): g for g in regeln["gruppe"] for n in g["namen"]}
        for teil in re.split(r"[,;\n]| und | oder ", text):
            name = re.sub(r"^\s*(?:keine?[nms]?|ohne)\s+", "", teil, flags=re.I).strip(" .")
            wort = schlicht(name)
            if not wort:
                continue
            gruppe = gruppen.get(wort)
            if gruppe:
                self.liste.append((name, tuple(gruppe["codes"]), _schlicht(gruppe["woerter"]), _schlicht(gruppe["ausser"])))
                continue
            woerter = [" ".join(einzahl(w) for w in wort.split())]
            self.liste.append((name, (), woerter, []))
            if not any(_steckt_in(woerter[0], schlicht(l.name)) for l in bibliothek.alle):
                self.unbekannt.append(name)

    def treffer(self, name, lebensmittel=None):
        """Das No-Go, gegen das diese Zutat verstößt, sonst None. name ist der des Modells."""
        for nogo, codes, woerter, ausser in self.liste:
            if lebensmittel and codes and lebensmittel.code.startswith(codes):
                return nogo
            for text in filter(None, [schlicht(name), lebensmittel and schlicht(lebensmittel.name)]):
                if any(_steckt_in(w, text) for w in woerter) and not any(_steckt_in(a, text) for a in ausser):
                    return nogo
        return None


def _schlicht(woerter):
    return [schlicht(w) for w in woerter]


def _steckt_in(wort, text):
    """Kurze Wörter müssen allein stehen, sonst steckte „Ei“ in „Reis“."""
    return wort in text.split() if len(wort) < 4 else wort in text
