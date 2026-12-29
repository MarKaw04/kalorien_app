// Summen für Tage und Gerichte. Fehlt irgendwo ein Wert, wird das gemeldet statt als 0 gezählt.
import { NAEHRWERTE } from './lebensmittel.js';

// Summe der bekannten Werte. „fehlt“ nennt je Nährwert die Einträge ohne Angabe.
export function summe(eintraege) {
  const werte = Object.fromEntries(NAEHRWERTE.map((n) => [n, eintraege.reduce((s, e) => s + (e[n] ?? 0), 0)]));
  const fehlt = Object.fromEntries(NAEHRWERTE.map((n) => [n, eintraege.filter((e) => e[n] == null).map((e) => e.name)]));
  return { werte, fehlt };
}

// Ein Gericht je 100 g. Zutaten sind Werte je 100 g mit „gramm“. Das fertige Gewicht zählt, sonst die Summe der Zutaten.
export function je100(zutaten, fertig) {
  const gewicht = fertig || zutaten.reduce((s, z) => s + z.gramm, 0);
  return Object.fromEntries(NAEHRWERTE.map((n) => [n, !gewicht || zutaten.some((z) => z[n] == null)
    ? null : zutaten.reduce((s, z) => s + z[n] * z.gramm, 0) / gewicht]));
}

// Ein Eintrag rechnet mit seinen eigenen Werten weiter, auch wenn sich das Lebensmittel inzwischen geändert hat.
export const jeHundert = (eintrag) => Object.fromEntries(NAEHRWERTE.map((n) => [n, eintrag[n] == null ? null : (eintrag[n] / eintrag.gramm) * 100]));

// Aus den Einträgen einer Mahlzeit die Zutaten eines Gerichts. Gerichte darin zerfallen anteilig in ihre Zutaten,
// „verloren“ nennt, was es nicht mehr gibt. gewicht_g steht nur da, wenn die Mahlzeit anders wog als ihre Zutaten.
export function zutatenAus(eintraege, gerichte, finde) {
  const mengen = new Map(), verloren = [];
  const dazu = (code, gramm) => mengen.set(code, (mengen.get(code) ?? 0) + gramm);
  let gegessen = 0;
  for (const e of eintraege) {
    const gericht = gerichte.find((x) => x.id === e.code);
    if (gericht) {
      const gewicht = gericht.gewicht_g || gericht.zutaten.reduce((s, z) => s + z.gramm, 0);
      for (const z of gericht.zutaten) dazu(z.code, (z.gramm * e.gramm) / gewicht);
    } else if (finde(e.code)) dazu(e.code, e.gramm);
    else { verloren.push(e.name); continue; }
    gegessen += e.gramm;
  }
  const zutaten = [...mengen].map(([code, gramm]) => ({ code, gramm: Math.max(0.1, Math.round(gramm * 10) / 10) }));
  const roh = zutaten.reduce((s, z) => s + z.gramm, 0);
  return { zutaten, gewicht_g: Math.abs(roh - gegessen) > 1 ? Math.round(gegessen * 10) / 10 : null, verloren };
}

// Passen die Kalorien je 100 g nicht zu den Makros, kommt heraus, was die Makros ergeben, sonst null.
export function ausMakros({ kcal, eiweiss, kohlenhydrate, fett, ballaststoffe }) {
  if ([kcal, eiweiss, kohlenhydrate, fett].some((w) => w == null)) return null;
  const erwartet = eiweiss * 4 + kohlenhydrate * 4 + fett * 9 + (ballaststoffe ?? 0) * 2;
  return Math.abs(kcal - erwartet) > Math.max(20, erwartet * 0.2) ? erwartet : null;
}
