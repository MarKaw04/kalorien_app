"""Macht aus den Ergebnissen lesbaren Text."""

from generator.bibliothek import MAKROS
from generator.gerichte import MAHLZEITEN
from generator.mengen import WERTE, abweichungen


def zahl(wert):
    return "fehlt" if wert is None else f"{wert:,.0f}".replace(",", ".")


def naehrwerte(w):
    return f"{zahl(w['kcal'])} kcal, {zahl(w['eiweiss'])} g Eiweiß, {zahl(w['kohlenhydrate'])} g Kohlenhydrate, {zahl(w['fett'])} g Fett"


def tagessumme(ergebnisse):
    """Die Nährwerte aller Mahlzeiten, None, solange eine nicht fertig ist."""
    if any(e["stand"] != "fertig" for e in ergebnisse):
        return None
    return {n: None if any(e["werte"][n] is None for e in ergebnisse) else sum(e["werte"][n] for e in ergebnisse) for n in WERTE}


def mahlzeit(e):
    zeilen = [f"### {MAHLZEITEN[e['mahlzeit']]}: {e.get('name', 'kein Vorschlag')}", "", f"Ziel: {naehrwerte(e['ziel'])}  "]
    if e["stand"] == "gescheitert":
        zeilen += [f"**Hat nach {len(e['fehlversuche'])} Versuchen nicht geklappt.**"]
    else:
        zeilen += [f"Gericht: {naehrwerte(e['werte'])}" if e["stand"] == "fertig" else "**Offen:** Die Mengen sind noch nicht angepasst, weil Angaben fehlen."]
        zeilen += [""] + [f"- {z['gramm']:g} g {z['name']}" + (f" ({z['eintrag']})" if "eintrag" in z else "") for z in e["zutaten"]]
        if e["gewuerze"]:
            zeilen += [f"- Gewürze: {', '.join(e['gewuerze'])}"]
        for o in e.get("offen", []):
            aehnlich = f" Ähnlich: {'; '.join(o['aehnlich'])}" if o["aehnlich"] else ""
            zeilen += ["", f"**{o['name']}**: {o['grund']}.{aehnlich}"]
        zeilen += [""] + [f"{i}. {s}" for i, s in enumerate(e["zubereitung"], 1)]
    if e["fehlversuche"]:
        zeilen += ["", "Fehlversuche:", *(f"- {g}" for g in e["fehlversuche"])]
    return "\n".join(zeilen)


def plan(titel, ziel, ergebnisse, hinweise, regeln):
    teile = [f"## {titel}", *(f"Hinweis: {h}" for h in hinweise), *map(mahlzeit, ergebnisse)]
    if len(ergebnisse) > 1:
        summe = tagessumme(ergebnisse)
        if summe:
            probleme = abweichungen(summe, ziel, regeln)
            teile.append(f"**Ganzer Tag:** {naehrwerte(summe)}  \nZiel: {naehrwerte(ziel)}  \n"
                         f"{'Daneben: ' + '; '.join(probleme) if probleme else 'Getroffen.'} "
                         f"Ballaststoffe: {zahl(summe['ballaststoffe'])}{'' if summe['ballaststoffe'] is None else ' g'}, Richtwert {regeln['ballaststoffe_am_tag']} g")
        else:
            teile.append("**Ganzer Tag:** nicht vollständig")
    return "\n\n".join(teile)


def probelauf(laeufe, regeln):
    """laeufe: [{titel, ziel, wuensche, ergebnisse, hinweise, sekunden, aufrufe}]"""
    tage = [l for l in laeufe if len(l["ergebnisse"]) > 1]
    getroffen = [l for l in tage if (s := tagessumme(l["ergebnisse"])) and not abweichungen(s, l["ziel"], regeln)]
    alle = [e for l in laeufe for e in l["ergebnisse"]]
    stand = {s: sum(e["stand"] == s for e in alle) for s in ("fertig", "offen", "gescheitert")}
    offene = [f"{o['name']} ({o['grund']})" for e in alle for o in e.get("offen", [])]
    minuten = f"{sum(l['sekunden'] for l in tage) / max(1, len(tage)) / 60:.1f}".replace(".", ",")
    kopf = f"""# Probelauf des Gerichte-Generators

| | |
|---|---|
| Tage, die das Ziel treffen | {len(getroffen)} von {len(tage)} |
| Gerichte | {stand['fertig']} fertig, {stand['offen']} mit offener Zutat, {stand['gescheitert']} gescheitert |
| Fehlversuche | {sum(len(e['fehlversuche']) for e in alle)} |
| Dauer je Tag im Schnitt | {minuten} Minuten |
| Dauer insgesamt | {sum(l['sekunden'] for l in laeufe) / 60:.0f} Minuten, {sum(l['aufrufe'] for l in laeufe)} Aufrufe an das Modell |
| Offene Zutaten | {', '.join(offene) or 'keine'} |

Ein Tag ist getroffen, wenn die Kalorien höchstens {regeln['genauigkeit']['kcal']} % und Eiweiß, Kohlenhydrate und Fett höchstens {max(regeln['genauigkeit'][n] for n in MAKROS)} % daneben liegen.

Beim Lesen zählt: Würdest du das essen? Passt der Eintrag in Klammern zur Zutat? Kommt in der Zubereitung etwas vor, das in den Zutaten fehlt?"""
    einzeln = []
    for l in laeufe:
        w = l["wuensche"]
        wunsch = [f"No-Gos: {w['nicht']}" if w.get("nicht") else "", f"gern: {w['gern']}" if w.get("gern") else "", f"höchstens {w['kochzeit_min']} Minuten" if w.get("kochzeit_min") else ""]
        titel = l["titel"] + (f" ({', '.join(filter(None, wunsch))})" if any(wunsch) else "")
        einzeln.append(plan(titel, l["ziel"], l["ergebnisse"], l["hinweise"], regeln))
    return "\n\n".join([kopf, *einzeln]) + "\n"
