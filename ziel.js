// Das Tagesziel: Grundumsatz mal Beruf, plus Sport des Tages, plus Überschuss oder minus Defizit. Reine Rechnung, ohne Datenbank.

export const KCAL_JE_KG = 7700; // so viel Energie steckt in 1 kg Körpergewicht
export const LAUF = 1; // kcal je kg Körpergewicht und Kilometer
export const TEMPO_WARNUNG = 1; // % Körpergewicht je Woche

// Startwerte, jeder lässt sich in der App ändern
export const ARTEN = {
  halten: { name: 'Gewicht halten', werte: { eiweiss_je_kg: 1.8, fett_prozent: 30 } },
  abnehmen: { name: 'Abnehmen', werte: { tempo_prozent: 0.5, eiweiss_je_kg: 2.2, fett_prozent: 30 } },
  aufbau: { name: 'Muskelaufbau', werte: { kcal_plus: 350, eiweiss_je_kg: 1.8, fett_prozent: 30 } },
  wettkampf: { name: 'Wettkampf', werte: { eiweiss_je_kg: 1.8, fett_prozent: 30, fett_prozent_hart: 25 } },
};
export const KRAFT_KCAL = 250;
// Aktivitätsstufen der DGE, ohne Sport
export const BERUFE = [
  [1.4, 'Nur im Sitzen, zum Beispiel Büro'],
  [1.5, 'Meist im Sitzen, mit einigen Wegen'],
  [1.6, 'Sitzen, Stehen und Gehen im Wechsel, zum Beispiel Labor'],
  [1.8, 'Meist im Gehen und Stehen, zum Beispiel Verkauf oder Handwerk'],
  [2, 'Körperlich schwer, zum Beispiel Bau'],
];

export function alter(geburtsdatum, tag) {
  const jahre = tag.slice(0, 4) - geburtsdatum.slice(0, 4);
  return tag.slice(5) < geburtsdatum.slice(5) ? jahre - 1 : jahre;
}
// Formel der DGE, Ergebnis in kcal
export const grundumsatz = (kg, jahre, geschlecht) => (0.047 * kg + (geschlecht === 'männlich' ? 1.009 : 0) - 0.01452 * jahre + 3.21) * 239;

// Schnitt der sieben Tage bis zu diesem Tag, sonst der letzte Wert davor. messungen: [{ datum, gewicht_kg }], neueste zuerst
export function gewicht(messungen, ab) {
  const woche = messungen.filter((m) => m.datum >= ab);
  if (!woche.length) return messungen[0]?.gewicht_kg ?? null;
  return woche.reduce((s, m) => s + m.gewicht_kg, 0) / woche.length;
}

// Sport eines Tages als Liste { name, kcal, hart }. Ein gelaufener Lauf ersetzt den geplanten, vergangene Pläne zählen nicht.
export function sport({ laeufe, einheiten, kraft, aktivitaeten }, { tag, heute, kg, kraftKcal }) {
  const vorbei = tag < heute;
  const gelaufen = laeufe.map((l) => ({ typ: l.typ, km: (l.strecke_gezaehlt_m ?? l.strecke_m ?? 0) / 1000 }));
  const geplant = vorbei || gelaufen.length ? [] : einheiten.filter((e) => e.status === 'geplant').map((e) => ({ typ: e.typ, km: e.strecke_km ?? 0, geplant: true }));
  const training = kraft.filter((k) => k.erledigt || !vorbei);
  return [
    ...[...gelaufen, ...geplant].map((l) => ({ art: 'lauf', ...l, kcal: l.km * kg * LAUF, hart: !/easy|locker|regenerat/i.test(l.typ) })),
    ...training.map((k) => ({ art: 'kraft', name: k.name, geplant: !k.erledigt, kcal: kraftKcal, hart: false })),
    ...aktivitaeten.map((a) => ({ art: 'hand', id: a.id, name: a.name, kcal: a.kcal, hart: false })),
  ];
}

// Das Ziel, das an einem Tag gilt
export const zielAm = (ziele, tag) => ziele.filter((z) => z.ab <= tag).sort((a, b) => b.ab.localeCompare(a.ab))[0] ?? null;

// Was für die Rechnung noch fehlt, als Text
export const fehlend = ({ kg, athlet }) => [
  kg == null && 'dein Gewicht. Trag es in der Kraft-App ein',
  !athlet?.geburtsdatum && 'dein Geburtsdatum. Es gehört in Supabase in die Tabelle athleten',
  !['männlich', 'weiblich'].includes(athlet?.geschlecht) && 'dein Geschlecht (männlich oder weiblich). Es gehört in Supabase in die Tabelle athleten',
].filter(Boolean);

export const defizit = (tempoProzent, kg) => (tempoProzent / 100) * kg * KCAL_JE_KG / 7;
// Nötige kcal am Tag, um bis zum Termin von kg auf zielKg zu kommen. Negativ heißt weniger essen.
export const noetig = (kg, zielKg, tage) => ((zielKg - kg) * KCAL_JE_KG) / tage;
export const alsTempo = (kcalAmTag, kg) => (Math.abs(kcalAmTag) * 7 * 100) / KCAL_JE_KG / kg;

export function tagesziel({ ziel, kg, jahre, geschlecht, einheiten }) {
  const grund = grundumsatz(kg, jahre, geschlecht), beruf = grund * (ziel.beruf - 1);
  const bewegung = einheiten.reduce((s, e) => s + e.kcal, 0);
  const plus = ziel.art === 'abnehmen' ? -defizit(ziel.tempo_prozent, kg) : ziel.art === 'aufbau' ? ziel.kcal_plus : 0;
  const rechnerisch = grund + beruf + bewegung + plus, kcal = Math.max(grund, rechnerisch);
  const hart = ziel.art === 'wettkampf' && einheiten.some((e) => e.hart);
  const eiweiss = ziel.eiweiss_je_kg * kg, fett = (kcal * (hart ? ziel.fett_prozent_hart : ziel.fett_prozent)) / 100 / 9;
  return { kcal, eiweiss, fett, kohlenhydrate: Math.max(0, (kcal - eiweiss * 4 - fett * 9) / 4), grund, beruf, plus, hart, angehoben: rechnerisch < grund };
}
