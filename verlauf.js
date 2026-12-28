// Der Gewichtsverlauf: was das Ziel erwarten lässt und was gemessen wurde. Rechnung und Grafik, ohne Datenbank.
// Gerechnet wird mit durchgezählten Tagen (n), das macht Abstände einfach.
import { mitTempo, zielAm } from './ziel.js';

const DAVOR = 14, DANACH = 28, OHNE_ZIEL = 28; // Tage vor dem Ziel, in die Zukunft und zurück, wenn es kein Ziel gibt
const WOCHE = 7;

export const nummer = (tag) => Date.parse(tag) / 864e5;
export const tagVon = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const rund = (kg) => Math.round(kg * 10) / 10;

// Der gezeigte Zeitraum
function rahmen(ziele, heute) {
  const ziel = zielAm(ziele, heute);
  return { ziel, von: ziel ? nummer(ziel.ab) - DAVOR : nummer(heute) - OHNE_ZIEL, bis: nummer(heute) + (ziele.length ? DANACH : 0) };
}
// Ab diesem Tag braucht die Rechnung Messungen: eine Woche vor dem ersten Ziel, von dem noch etwas zu sehen ist
export function messungenAb(ziele, heute) {
  const { von } = rahmen(ziele, heute), erstes = zielAm(ziele, tagVon(von));
  return tagVon((erstes ? nummer(erstes.ab) : von) - WOCHE);
}

// messungen: [{ datum, gewicht_kg }] in beliebiger Reihenfolge
export function verlauf({ ziele, messungen, heute }) {
  const { ziel, von, bis } = rahmen(ziele, heute), jetzt = nummer(heute);
  const werte = messungen.map((m) => ({ n: nummer(m.datum), kg: m.gewicht_kg })).sort((a, b) => a.n - b.n);
  // Schnitt der sieben Tage bis zu diesem Tag, null ohne Messung
  const schnitt = (n) => {
    const woche = werte.filter((w) => w.n > n - WOCHE && w.n <= n);
    return woche.length ? woche.reduce((s, w) => s + w.kg, 0) / woche.length : null;
  };

  // Je Ziel ein gerades Stück. Kommende Ziele setzen die Linie fort, denn für sie gibt es noch keine Messungen.
  const stuecke = [], folge = [...new Set(ziele.map((z) => z.ab))].sort().map((ab) => zielAm(ziele, ab));
  const wertAuf = (s, n) => s.kg + (n - s.von) * s.jeTag;
  folge.forEach((z, i) => {
    const ab = nummer(z.ab), ende = Math.min(bis, folge[i + 1] ? nummer(folge[i + 1].ab) : bis);
    if (ab >= bis || ende <= von) return;
    const vorher = stuecke.at(-1), erste = werte.find((w) => w.n >= ab && w.n < ende);
    const start = ab > jetzt ? vorher && { n: ab, kg: wertAuf(vorher, ab) }
      : schnitt(ab - 1) != null ? { n: ab, kg: schnitt(ab - 1) } : erste; // ohne Messung davor beginnt die Linie bei der ersten danach
    if (start) stuecke.push({ von: start.n, bis: ende, kg: start.kg, jeTag: mitTempo(z.art) ? (z.kg_je_woche / WOCHE) * (z.art === 'abnehmen' ? -1 : 1) : 0 });
  });
  const erwartet = (n) => { const s = stuecke.findLast((x) => x.von <= n && n <= x.bis); return s ? wertAuf(s, n) : null; };

  const soll = erwartet(jetzt), ist = schnitt(jetzt);
  return {
    von, bis, jetzt, ziel, erwartet, schnitt,
    linien: stuecke.map((s) => { const a = Math.max(von, s.von); return [[a, wertAuf(s, a)], [s.bis, wertAuf(s, s.bis)]]; }),
    werte: werte.filter((w) => w.n >= von),
    letzte: werte.at(-1) ?? null,
    vergleich: soll == null || ist == null ? null : { erwartet: rund(soll), gemessen: rund(ist), abstand: rund(rund(ist) - rund(soll)) },
  };
}

// --- Grafik
const HOEHE = 260, RAND = { links: 40, rechts: 8, oben: 12, unten: 28 };
const xVon = (v, breite) => (n) => RAND.links + ((n - v.von) / (v.bis - v.von)) * (breite - RAND.links - RAND.rechts);
// Welcher Tag liegt an dieser Stelle der Grafik, und wo genau?
export function tagBei(v, x, breite) {
  const n = Math.round(v.von + ((x - RAND.links) / (breite - RAND.links - RAND.rechts)) * (v.bis - v.von));
  const tag = Math.min(v.bis, Math.max(v.von, n));
  return { n: tag, x: xVon(v, breite)(tag) };
}
const komma = (kg) => kg.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const kurz = (n) => new Date(n * 864e5).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function zeichne(v, breite, beschreibung) {
  const mittel = v.werte.map((w) => [w.n, v.schnitt(w.n)]);
  const alle = [...v.werte.map((w) => w.kg), ...mittel.map(([, kg]) => kg), ...v.linien.flat().map(([, kg]) => kg)];
  const tief = Math.min(...alle) - 0.2, hoch = Math.max(...alle) + 0.2;
  const schritt = [0.5, 1, 2, 5, 10].find((s) => (hoch - tief) / s <= 5) ?? 20;
  const unten = Math.floor(tief / schritt) * schritt, oben = Math.ceil(hoch / schritt) * schritt;
  const x = xVon(v, breite), boden = HOEHE - RAND.unten, y = (kg) => RAND.oben + ((oben - kg) / (oben - unten)) * (boden - RAND.oben);
  const pfad = (punkte) => punkte.map(([n, kg], i) => `${i ? 'L' : 'M'}${x(n).toFixed(1)} ${y(kg).toFixed(1)}`).join('');

  const hoehen = Array.from({ length: Math.round((oben - unten) / schritt) + 1 }, (_, i) => unten + i * schritt);
  const jeTag = x(v.von + 1) - x(v.von), wochen = [1, 2, 4, 8, 13, 26].find((w) => w * WOCHE * jeTag >= 80) ?? 52;
  const tage = [];
  for (let n = v.jetzt - Math.floor((v.jetzt - v.von) / (wochen * WOCHE)) * wochen * WOCHE; n <= v.bis; n += wochen * WOCHE) tage.push(n);
  // Nach mehr als einer Woche ohne Messung bricht die Linie ab, statt die Lücke zu überbrücken.
  const zuege = mittel.reduce((liste, p, i) => { if (i && p[0] - mittel[i - 1][0] <= WOCHE) liste.at(-1).push(p); else liste.push([p]); return liste; }, []);
  const ende = v.linien.at(-1), faellt = ende && ende[1][1] < ende[0][1];

  return `<svg id="grafik" viewBox="0 0 ${breite} ${HOEHE}" role="img" aria-label="${beschreibung}">
    ${hoehen.map((kg) => `<path class="gitter" d="M${RAND.links} ${y(kg)}H${breite - RAND.rechts}"/><text x="${RAND.links - 8}" y="${y(kg) + 4}" text-anchor="end">${komma(kg)}</text>`).join('')}
    <path class="jetzt" d="M${x(v.jetzt)} ${RAND.oben}V${boden}"/>
    ${tage.map((n) => `<text x="${x(n)}" y="${HOEHE - 6}" text-anchor="${x(n) > breite - 24 ? 'end' : 'middle'}"${n === v.jetzt ? ' class="heute"' : ''}>${n === v.jetzt ? 'Heute' : kurz(n)}</text>`).join('')}
    ${v.linien.map((l) => `<path class="erwartet" d="${pfad(l)}"/>`).join('')}
    ${v.werte.map((w) => `<circle cx="${x(w.n).toFixed(1)}" cy="${y(w.kg).toFixed(1)}" r="${jeTag < 5 ? 2.5 : 4}"/>`).join('')}
    ${zuege.map((z) => `<path class="schnitt" d="${pfad(z)}"/>`).join('')}
    ${ende ? `<text class="ende" x="${x(ende[1][0])}" y="${y(ende[1][1]) + (faellt ? 18 : -8)}" text-anchor="end">Erwartet ${komma(ende[1][1])} kg</text>` : ''}
    <path id="strich" d="" data-oben="${RAND.oben}" data-unten="${boden}"/></svg>`;
}
