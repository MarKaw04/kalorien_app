// Bibliothek der Grundlebensmittel: suchen und auf Gramm umrechnen. Alle Werte gelten je 100 g essbarem Anteil.

export const NAEHRWERTE = ['kcal', 'eiweiss', 'kohlenhydrate', 'fett', 'ballaststoffe'];

// Kleinbuchstaben, ohne Umlautpunkte und Bindestriche. Ein Komma bleibt nur in Zahlen wie 1,5 stehen.
const schlicht = (text) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss')
  .replace(/(?<=\p{L})-(?=\p{L})/gu, '').replace(/(\d)\.(?=\d)/g, '$1,').replace(/,(?!\d)|(?<!\d),|[^\p{L}\d,]+/gu, ' ').trim();

// Aus den Zeilen der Datei [Code, Name, kcal, Eiweiß, Kohlenhydrate, Fett, Ballaststoffe]
export const bibliothek = (zeilen) => zeilen.map(([code, name, ...werte]) => ({
  code, name, ...Object.fromEntries(NAEHRWERTE.map((n, i) => [n, werte[i]])),
  woerter: schlicht(name).split(/\s+/),
  // Das Lebensmittel selbst, ohne Zusätze: „Laugengebäck“ aus „Laugengebäck mit Käse“
  kern: schlicht(name.split(/[(,]| (?:mit|für|aus|in) /)[0]).split(/\s+/),
}));

// Alltagswörter, für die der Bundeslebensmittelschlüssel ein anderes Wort benutzt
const ANDERS = {
  brokkoli: 'broccoli', ei: 'huhnerei', eier: 'huhnerei', eiweiss: 'eiklar',
  huttenkase: 'korniger frischkase', magerquark: 'speisequark magerstufe', naturreis: 'reis unpoliert',
  mohre: 'karotte', mohren: 'karotte', walnusse: 'walnuss', haselnusse: 'haselnuss', erdnusse: 'erdnuss',
  butter: 'sussrahmbutter', ol: 'olivenol', nudeln: 'teigwaren', paprika: 'gemusepaprika', pasta: 'teigwaren', rinderhack: 'rind hackfleisch',
  rinderhackfleisch: 'rind hackfleisch', spaghetti: 'teigwaren', toast: 'weizentoastbrot', toastbrot: 'weizentoastbrot',
  vollkornnudeln: 'vollkorneierteigwaren', weissbrot: 'weizenbrot', zwiebel: 'speisezwiebel', zwiebeln: 'speisezwiebel',
};
// „Kartoffeln“ findet auch „Kartoffel“.
const einzahl = (wort) => (wort.length > 4 ? wort.replace(/(?<=[el])n$|(?<=[^s])s$/, '') : wort);

// Kleiner ist besser. null heißt kein Treffer. Leerzeichen zählen nicht: „Haferflocken“ findet „Hafer Flocken“.
function rang({ woerter, kern, code }, gesucht) {
  const amStueck = gesucht.join(''), alles = woerter.join('');
  if (!gesucht.every((g) => alles.includes(g))) return null;
  let stufe;
  if (alles === amStueck) stufe = 0;
  else if (woerter.some((_, i) => woerter.slice(0, i + 1).join('') === amStueck)) stufe = 1;
  else if (kern.includes(gesucht[0]) && gesucht.every((g) => woerter.includes(g))) stufe = 2;
  // Vollkornbrot ist ein Brot, eine Brotfrucht nicht: Das Ende eines Wortes zählt mehr als der Anfang.
  else if (kern.some((w) => w.endsWith(gesucht[0])) && gesucht[0].length > 3 && gesucht.every((g) => woerter.some((w) => w.endsWith(g)))) stufe = 3;
  else if (alles.startsWith(amStueck)) stufe = 4;
  else if (gesucht.every((g) => woerter.some((w) => w.startsWith(g)))) stufe = 5;
  else stufe = 6;
  // Codes mit X und Y sind zubereitete Gerichte. Einzelne Lebensmittel gehen vor.
  return stufe + (/^[XY]/.test(code) ? 2.5 : 0);
}

export function suche(liste, text) {
  const gesucht = schlicht(text).split(/\s+/).filter(Boolean);
  if (!gesucht.length) return [];
  const fassungen = [gesucht, gesucht.map(einzahl), gesucht.flatMap((g) => ANDERS[g]?.split(' ') ?? einzahl(g))];
  const bester = (l) => fassungen.map((f) => rang(l, f)).reduce((a, b) => (a == null ? b : b == null ? a : Math.min(a, b)));
  return liste.map((l) => [bester(l), l]).filter(([r]) => r != null)
    .sort(([r, a], [s, b]) => r - s || a.name.length - b.name.length || a.name.localeCompare(b.name, 'de'))
    .map(([, l]) => l);
}

// Liest „80“, „80,5“ oder „80.5“. null, wenn es keine Zahl von mehr als 0 bis 5000 ist.
export function gramm(text) {
  if (!/^\d+([.,]\d+)?$/.test(text.trim())) return null;
  const zahl = +text.trim().replace(',', '.');
  return zahl > 0 && zahl <= 5000 ? zahl : null;
}

// Fehlt ein Wert, bleibt er null und wird nicht zu 0.
export const fuerGramm = (l, menge) =>
  Object.fromEntries(NAEHRWERTE.map((n) => [n, l[n] == null ? null : (l[n] * menge) / 100]));

export const nurWerte = (l) => Object.fromEntries(NAEHRWERTE.map((n) => [n, l[n]]));

// Liest ein Feld, das leer bleiben darf: null heißt keine Angabe, undefined heißt ungültig.
export function wert(text, hoechstens) {
  if (!text.trim()) return null;
  if (/^0+([.,]0+)?$/.test(text.trim())) return 0;
  const zahl = gramm(text);
  return zahl == null || zahl > hoechstens ? undefined : zahl;
}
