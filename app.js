// Bildschirm und Bedienung. Jede Ansicht ist eine Funktion, die HTML liefert. Knöpfe tragen data-tu="Name der Aktion".
import * as L from './lebensmittel.js';
import * as R from './rechnen.js';
import * as S from './speicher.js';
import * as B from './barcode.js';
import * as Z from './ziel.js';
import * as V from './verlauf.js';
import { ADRESSE, SCHLUESSEL } from './einstellungen.js';

const TREFFER = 40; // so viele Treffer stehen höchstens da
const ZULETZT = 10; // so viele Lebensmittel stehen unter „Zuletzt gegessen“
const ZULETZT_ZU = 'kalorien-zuletzt-zu'; // merkt sich auf diesem Gerät, ob die Liste zugeklappt ist
const WARTEZEIT = 15000; // Millisekunden, danach gilt eine Anfrage als gescheitert
const MAHLZEITEN = [['fruehstueck', 'Frühstück'], ['mittag', 'Mittag'], ['abend', 'Abend'], ['snack', 'Snacks']];
const MAKROS = [['eiweiss', 'Eiweiß'], ['kohlenhydrate', 'Kohlenhydrate'], ['fett', 'Fett']];
const FELDER = [['kcal', 'Kalorien', 'kcal', 900], ['eiweiss', 'Eiweiß', 'g', 100], ['kohlenhydrate', 'Kohlenhydrate', 'g', 100], ['fett', 'Fett', 'g', 100], ['ballaststoffe', 'Ballaststoffe', 'g', 100], ['portion_g', 'Eine Portion', 'g', 5000]];

const db = window.supabase.createClient(ADRESSE, SCHLUESSEL, { global: { fetch: (url, o) => fetch(url, { ...o, signal: AbortSignal.timeout(WARTEZEIT) }) } });
let bls = null; // Grundlebensmittel, null solange niemand angemeldet ist
let eigenes = null; // { lebensmittel, gerichte, zuletzt } aus der Datenbank
let einstellungen = null; // { athlet, ziele, vorlieben }
let tagesdaten = null; // Sport und Gewicht des gezeigten Tages, null beim Laden
let eintraege = null; // Einträge des gezeigten Tages, null beim Laden
let offeneMahlzeiten = new Set(); // welche Mahlzeiten des gezeigten Tages aufgeklappt sind
let messungen = null; // für den Gewichtsverlauf, ein Fehler, wenn das Laden scheitert, null beim Laden
let tagFehler = null; // warum der Tag nicht geladen wurde
let ort = null; // was gerade zu sehen und eingetippt ist
let kameraAus = null; // schaltet die Kamera aus, null solange sie aus ist
let laeuft = false; // während gespeichert wird, zählt kein anderer Tipp

// --- Kleine Helfer
const $ = (auswahl) => document.querySelector(auswahl);
const h = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
const zahl = (wert, stellen = 0) => (wert == null ? 'fehlt' : wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }));
const g = (wert) => `${wert.toLocaleString('de-DE', { maximumFractionDigits: 1 })} g`;
const inGramm = (wert) => (wert == null ? 'fehlt' : `${zahl(wert, 1)} g`);
const alsText = (wert) => (wert == null ? '' : String(wert).replace('.', ','));
const klartext = (fehler) => (/fetch|network|timeout|timed out|abort/i.test(`${fehler.name} ${fehler.message}`) ? 'Keine Verbindung. Prüf dein Internet und versuch es noch einmal.' : fehler.message);

// --- Tage als Text wie 2026-12-28, immer nach der Uhr des Handys
const alsTag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const heute = () => alsTag(new Date());
const alsDatum = (tag) => new Date(`${tag}T12:00`);
const plusTage = (tag, n) => { const d = alsDatum(tag); d.setDate(d.getDate() + n); return alsTag(d); };
const tagName = (tag) => ({ [heute()]: 'Heute', [plusTage(heute(), -1)]: 'Gestern', [plusTage(heute(), 1)]: 'Morgen' })[tag] ?? alsDatum(tag).toLocaleDateString('de-DE', { weekday: 'long' });
const tagText = (tag) => alsDatum(tag).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: tag.slice(0, 4) === heute().slice(0, 4) ? undefined : 'numeric' });

// --- Lebensmittel aus drei Quellen, alle mit Werten je 100 g
const suchbar = (id, name, werte) => ({ ...L.bibliothek([[id, name]])[0], ...werte });
const alsLebensmittel = (e) => suchbar(e.id, e.name, { ...L.nurWerte(e), portion: e.portion_g, art: 'lebensmittel' });
const alsGericht = (x) => suchbar(x.id, x.name, { ...R.je100(x.zutaten.map((z) => ({ ...finde(z.code), gramm: z.gramm })), x.gewicht_g), art: 'gericht' });
function finde(code) {
  const l = bls.find((x) => x.code === code);
  if (l) return l;
  const e = eigenes.lebensmittel.find((x) => x.id === code);
  if (e) return alsLebensmittel(e);
  const x = eigenes.gerichte.find((y) => y.id === code);
  return x && alsGericht(x);
}
const ART = { lebensmittel: 'Eigenes Lebensmittel', gericht: 'Gericht' };

// --- Bausteine
const strich = (d) => `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="${d}"/></svg>`;
const ZURUECK = strich('M12 2L5 9l7 7'), VOR = strich('M6 2l7 7-7 7'), KREUZ = strich('M4 4l10 10M14 4L4 14'), HAKEN = strich('M2 9l5 5 9-10');
const BARCODE = '<svg width="24" height="18" viewBox="0 0 24 18" aria-hidden="true"><path d="M2 1v16M7 1v16M11 1v16M17 1v16M22 1v16"/></svg>';
const PFEIL = '<svg class="pfeil" width="12" height="18" viewBox="0 0 12 18" aria-hidden="true"><path d="M2 2l7 7-7 7"/></svg>';
const PUNKTE = '<svg class="voll" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="3" r="2"/><circle cx="9" cy="9" r="2"/><circle cx="9" cy="15" r="2"/></svg>';
const INFOZEICHEN = strich('M9 8v7M9 3v2.5');
const BLASE = strich('M2 3h14v9H9l-4 4v-4H2z');
const FEEDBACK = `<button class="rund" data-tu="feedback" aria-label="Feedback geben" title="Feedback geben">${BLASE}</button>`; // steht in jeder Ansicht oben rechts
const seite = (kopf, inhalt, unten = '') => `<header><div class="w">${kopf}</div></header><main class="w">${inhalt}</main>${unten ? `<div class="unten"><div class="w">${unten}</div></div>` : ''}`;
const kopfZurueck = (titel, text = '') => `<div class="titel"><button class="rund" data-tu="zurueck" aria-label="Zurück">${ZURUECK}</button><div><h1>${titel}</h1>${text ? `<p>${text}</p>` : ''}</div>${FEEDBACK}</div>`;
const rot = (text = '') => `<p class="rot" role="alert">${h(text)}</p>`;
const nichts = (text) => `<p class="nichts">${text}</p>`;
const GRAU = '<div class="grau"></div>';

// Anteile der drei Makros an den Kalorien als Balken, darunter die Zahlen. „fehlt“ nennt je Nährwert die Lebensmittel ohne Angabe.
function makros(werte, fehlt = {}) {
  const anteil = { eiweiss: (werte.eiweiss ?? 0) * 4, kohlenhydrate: (werte.kohlenhydrate ?? 0) * 4, fett: (werte.fett ?? 0) * 9 };
  return `<div class="balken" aria-hidden="true">${MAKROS.map(([n]) => `<i class="${n}" style="flex-grow:${anteil[n]}"></i>`).join('')}</div>
    <dl>${MAKROS.map(([n, name]) => `<div><dt><i class="${n}"></i>${name}</dt><dd>${inGramm(werte[n])}</dd>${fehlt[n]?.length ? '<dd class="s">unvollständig</dd>' : ''}</div>`).join('')}</dl>
    ${lueckenText(fehlt)}`;
}
const lueckenText = (fehlt) => MAKROS.filter(([n]) => fehlt[n]?.length).map(([n, name]) => `<p class="s luecke">Die Angabe zu ${name} fehlt bei ${h([...new Set(fehlt[n])].join(', '))}. Tatsächlich war es also mehr.</p>`).join('');

// --- Tagesziel: { ziel, fehlt, kg, sport, plan }. plan ist null, solange ein Ziel oder eine Angabe fehlt.
function rechnung(ziel = Z.zielAm(einstellungen.ziele, ort.tag)) {
  const bis = ort.tag < heute() ? ort.tag : heute(), { athlet } = einstellungen;
  const kg = Z.gewicht(tagesdaten.messungen, plusTage(bis, -6)), fehlt = Z.fehlend({ kg, athlet });
  if (!ziel || fehlt.length) return { ziel, fehlt, kg, plan: null };
  const sport = Z.sport(tagesdaten, { tag: ort.tag, heute: heute(), kg, kraftMinuten: ziel.kraft_minuten });
  return { ziel, fehlt, kg, sport, plan: Z.tagesziel({ ziel, kg, jahre: Z.alter(athlet.geburtsdatum, ort.tag), geschlecht: athlet.geschlecht, einheiten: sport }) };
}
// Die Zeilen der Aufschlüsselung, jede mit einer Erklärung für den Info-Knopf
function posten({ ziel, kg, sport, plan }) {
  const beruf = Z.BERUFE.find(([faktor]) => faktor === ziel.beruf)?.[1], jahre = Z.alter(einstellungen.athlet.geburtsdatum, ort.tag), bewegung = sport.reduce((s, e) => s + e.kcal, 0);
  const alsPosten = {
    lauf: (e) => ({ name: `Lauf, ${zahl(e.km, 1)} km${e.geplant ? ', geplant' : ''}`, text: `${zahl(e.km, 1)} km mal ${zahl(kg, 1)} kg, je Kilometer und kg etwa 1 kcal. ${e.geplant ? 'Der Lauf steht in deinem Laufplan. Sobald er eingetragen ist, zählt die gelaufene Strecke.' : 'Der Lauf kommt aus deinen eingetragenen Läufen.'}` }),
    kraft: (e) => ({ name: `Krafttraining ${e.name}${e.geplant ? ', geplant' : ''}`, text: `${zahl(ziel.kraft_minuten)} Minuten mal ${zahl(kg, 1)} kg, je Stunde und kg etwa ${zahl(Z.KRAFT, 1)} kcal. Das Training kommt aus der Kraft-App, die Dauer stellst du bei deinem Ziel ein.` }),
    hand: (e) => ({ name: e.name, id: e.id, text: 'Den Wert hast du für diesen Tag selbst eingetragen.' }),
  };
  return [
    { name: 'Grundumsatz', kcal: plan.grund, text: `Das verbraucht dein Körper an einem Tag in völliger Ruhe, zum Beispiel für Herz, Atmung und Wärme. Gerechnet aus ${zahl(kg, 1)} kg, ${jahre} Jahren und deinem Geschlecht.` },
    { name: `Beruf, Faktor ${zahl(ziel.beruf, 1)}`, kcal: plan.beruf, text: `Im Alltag verbrauchst du mehr als in völliger Ruhe. ${beruf ? `Dein Beruf: „${beruf}“. ` : ''}Dafür rechnet man mit dem ${zahl(ziel.beruf, 1)}-Fachen des Grundumsatzes. Hier steht, was dadurch dazukommt. Sport ist noch nicht dabei.` },
    ...sport.map((e) => ({ kcal: e.kcal, ...alsPosten[e.art](e) })),
    ...(plan.plus ? [{ name: Z.ARTEN[ziel.art].name, kcal: plan.plus, text: `Dein Ziel sind ${kgText(ziel.kg_je_woche)} kg pro Woche. 1 kg entspricht etwa ${zahl(Z.KCAL_JE_KG)} kcal, verteilt auf sieben Tage.` }] : []),
    ...(plan.angehoben ? [{ name: 'Angehoben, nie unter dem Grundumsatz', kcal: plan.kcal - plan.grund - plan.beruf - plan.plus - bewegung, text: 'Noch weniger zu essen wäre auf Dauer nicht gesund. Deshalb hebt die App das Tagesziel auf den Grundumsatz an.' }] : []),
  ];
}
const infoKnopf = (n, name) => `<button type="button" class="rund klein" data-tu="info" data-n="${n}" aria-expanded="${ort.info === n}" aria-label="${name}: Erklärung">${INFOZEICHEN}</button>`;
const kgText = (kg) => zahl(kg, Number.isInteger(kg * 10) ? 1 : 2);
const uebrig = (rest, einheit) => (Math.round(rest) >= 0 ? `noch ${zahl(rest)}${einheit}` : `${zahl(-rest)}${einheit} drüber`);
function tagesstand() {
  const { ziel, fehlt, kg, sport, plan } = rechnung();
  if (!plan) return `<div class="summe">${summe(eintraege, ' gegessen')}</div>${fehlt.length && ziel
    ? `<div class="kasten"><b>Für dein Tagesziel fehlt noch etwas</b>${fehlt.map((t) => `<p>Es fehlt ${t}.</p>`).join('')}</div>`
    : `<button class="breit" data-tu="${einstellungen.ziele.length ? 'bearbeiteZiel' : 'start'}">Tagesziel einstellen</button>`}`;
  const { werte, fehlt: luecken } = R.summe(eintraege), faktor = { eiweiss: 4, kohlenhydrate: 4, fett: 9 };
  const energie = MAKROS.reduce((s, [n]) => s + werte[n] * faktor[n], 0) || 1, gesamt = Math.max(plan.kcal, werte.kcal);
  const zeilen = posten({ ziel, kg, sport, plan }), ruhe = !sport.some((e) => e.art !== 'hand');
  return `<div class="summe"><p class="kcal"><strong>${zahl(werte.kcal)}</strong> von ${zahl(plan.kcal)} kcal<span>${uebrig(plan.kcal - werte.kcal, '')}</span></p>
    <div class="balken" aria-hidden="true">${MAKROS.map(([n]) => `<i class="${n}" style="flex-grow:${(werte[n] * faktor[n] / energie) * werte.kcal}"></i>`).join('')}<i class="rest" style="flex-grow:${gesamt - werte.kcal}"></i></div>
    <dl>${MAKROS.map(([n, name]) => `<div><dt><i class="${n}"></i>${name}</dt><dd>${inGramm(werte[n])}</dd><dd class="s">von ${zahl(plan[n])} g</dd><dd class="s">${luecken[n].length ? 'unvollständig' : uebrig(plan[n] - werte[n], ' g')}</dd></div>`).join('')}</dl>${lueckenText(luecken)}</div>
    <section class="weg-zum-ziel"><button class="zeile" data-tu="rechnung" aria-expanded="${!!ort.rechnung}"><span><b>Tagesziel</b><small>So setzt es sich zusammen</small></span><span class="je"><b>${zahl(plan.kcal)}</b> kcal</span>${PFEIL}</button>
    ${ort.rechnung ? `<div class="einzeln">${zeilen.map(({ name, kcal, text, id }, i) => `<div class="posten"><span>${h(name)}</span><b>${kcal < 0 ? '−' : ''}${zahl(Math.abs(kcal))}</b>${infoKnopf(`posten-${i}`, h(name))}${id ? `<button class="rund" data-tu="loescheAktivitaet" data-id="${id}" aria-label="${h(name)} entfernen">${KREUZ}</button>` : ''}</div>${ort.info === `posten-${i}` ? `<p class="kasten info" role="status">${text}</p>` : ''}`).join('')}
      ${ruhe ? `<p class="s">Kein Lauf und kein Krafttraining ${ort.tag < heute() ? 'eingetragen' : 'geplant'}.</p>` : ''}
      <p class="s">Gerechnet mit ${zahl(kg, 1)} kg.${plan.hart ? ' An diesem Tag zählt ein harter Lauf, deshalb mehr Kohlenhydrate und weniger Fett.' : ''}</p>
      <button class="breit" data-tu="aktivitaet">Anderen Sport hinzufügen</button></div>` : ''}</section>`;
}
const summe = (liste, zusatz = '') => { const { werte, fehlt } = R.summe(liste); return `<p class="kcal"><strong>${zahl(werte.kcal)}</strong> kcal${zusatz}</p>${makros(werte, fehlt)}`; };
function ergebnis(l) {
  const menge = L.gramm(ort.menge);
  if (menge == null) return rot('Gib eine Menge zwischen 1 und 5000 Gramm ein, zum Beispiel 80.');
  const werte = L.fuerGramm(l, menge);
  return `<p class="kcal"><strong>${zahl(werte.kcal)}</strong> kcal</p>${makros(werte)}<p class="s">Ballaststoffe ${inGramm(werte.ballaststoffe)}</p>`;
}
const mahlzeitWahl = (gewaehlt, tu) => `<fieldset><legend>Mahlzeit</legend><div class="wahl">${MAHLZEITEN.map(([m, name]) => `<button type="button" data-tu="${tu}" data-m="${m}" aria-pressed="${m === gewaehlt}">${name}</button>`).join('')}</div></fieldset>`;

// Eine Zeile, die sich zum Eingeben der Menge aufklappt
const zeile = ({ id, name, info, kcal, menge, l, formular, knopf, feld = 'Menge in Gramm', punkte = '', einstellungen = '' }) => {
  const offen = ort.offen === id;
  return `<section class="${offen ? 'offen' : ''}"><div class="kopf"><button class="zeile" data-tu="klappe" data-id="${id}" data-menge="${alsText(menge)}" aria-expanded="${offen}">
    <span>${h(name)}${info ? `<small>${info}</small>` : ''}</span><span class="je"><b>${zahl(kcal)}</b> kcal</span>${PFEIL}</button>${offen ? punkte : ''}</div>
    ${offen ? `${einstellungen}<form class="einzeln" id="${formular}"><div class="feldknopf"><label>${feld}<input id="menge" inputmode="decimal" autocomplete="off" value="${h(ort.menge)}"></label><button class="haupt">${knopf}</button></div>
      ${l.portion ? `<button type="button" class="portion" data-tu="portion" data-g="${alsText(l.portion)}">1 Portion, ${g(l.portion)}</button>` : ''}${rot()}<div id="ergebnis">${ergebnis(l)}</div></form>` : ''}</section>`;
};
const zeileEintrag = (e) => zeile({ id: e.id, name: e.name, info: g(e.gramm), kcal: e.kcal, menge: e.gramm, l: R.jeHundert(e), formular: 'aendern', knopf: 'Speichern',
  punkte: `<button class="rund" data-tu="menue" aria-expanded="${ort.menue}" aria-label="Einstellungen zu ${h(e.name)}">${PUNKTE}</button>`,
  einstellungen: ort.menue ? `<div class="einstellungen">${mahlzeitWahl(e.mahlzeit, 'verschiebe')}${rot()}<button class="weg" data-tu="loescheEintrag">Eintrag löschen</button></div>` : '' });
const zeileTreffer = (l, zuletzt) => zeile({ id: l.code, name: l.name, info: [ART[l.art], zuletzt && `zuletzt ${g(zuletzt)}`].filter(Boolean).join(', '), kcal: l.kcal,
  menge: zuletzt || l.portion || 100, l, formular: 'neu', knopf: ort.zweck === 'zutat' ? 'Hinzufügen' : 'Eintragen', feld: l.art === 'gericht' ? 'Deine Portion in Gramm' : 'Menge in Gramm' });

// --- Ansichten
const anmeldung = (text = '') => seite('<h1>Kalorien</h1><p>Melde dich mit dem Konto der Kraft-App an</p>', `<form id="anmeldung">
  <label>E-Mail<input id="a-mail" type="email" autocomplete="username" required></label>
  <label>Passwort<input id="a-passwort" type="password" autocomplete="current-password" required></label>
  ${rot(text)}<button class="haupt breit">Anmelden</button></form>`);
const nichtErreichbar = (fehler) => seite('<h1>Kalorien</h1>', `<div class="leer"><h2>Die App ist gerade nicht erreichbar</h2><p>${h(klartext(fehler))}</p></div>
  <button class="haupt breit" data-tu="neuLaden">Noch einmal versuchen</button>`);

const nichtGeladen = () => `<div class="leer"><h2>Der Tag lässt sich nicht laden</h2><p>${h(klartext(tagFehler))}</p></div><button class="breit" data-tu="ladeTag">Noch einmal versuchen</button>`;
function mahlzeitInhalt([m, name]) {
  const liste = eintraege.filter((e) => e.mahlzeit === m), offen = offeneMahlzeiten.has(m);
  if (!liste.length) return `<div class="nichts mahl"><h2>${name}</h2>Noch nichts eingetragen</div>`;
  return `<section class="mahl" id="mahl-${m}"><div class="kopf"><h2><button class="zeile" data-tu="klappeMahlzeit" data-m="${m}" aria-expanded="${offen}"><span><b>${name}</b><small>${liste.length} ${liste.length === 1 ? 'Eintrag' : 'Einträge'}</small></span>
    <span class="je"><b>${zahl(R.summe(liste).werte.kcal)}</b> kcal</span>${PFEIL}</button></h2><button class="rund" data-tu="mahlzeitMenue" data-m="${m}" aria-expanded="${ort.mahlzeitMenue === m}" aria-label="Weitere Möglichkeiten zu ${name}">${PUNKTE}</button></div>
    ${ort.mahlzeitMenue === m ? `<div class="einstellungen"><button class="breit" data-tu="alsGericht" data-m="${m}">Als Gericht speichern</button></div>` : ''}
    ${ort.gemerkt?.aus === m ? `<p class="s gemerkt" role="status">${HAKEN}„${h(ort.gemerkt.name)}“ steht jetzt unter deinen Gerichten.</p>` : ''}</section>${offen ? `<div class="darin">${liste.map(zeileEintrag).join('')}</div>` : ''}`;
}
const tagInhalt = () => (tagFehler ? nichtGeladen()
  : !eintraege ? GRAU.repeat(5)
    : `${tagesstand()}<div class="mahlzeiten">${MAHLZEITEN.map(mahlzeitInhalt).join('')}</div>`);
const ANSICHTEN = {
  tag: () => seite(`<div class="reihe"><button class="rund" data-tu="tag" data-n="-1" aria-label="Vorheriger Tag">${ZURUECK}</button>
      <label class="datum"><b>${tagName(ort.tag)}</b><small>${tagText(ort.tag)}</small><input type="date" id="datum" value="${ort.tag}" aria-label="Tag wählen"></label>
      <button class="rund" data-tu="tag" data-n="1" aria-label="Nächster Tag">${VOR}</button>
      ${FEEDBACK}
      <div class="menue"><button class="rund" data-tu="hauptmenue" aria-label="Weitere Möglichkeiten" aria-expanded="${ort.hauptmenue}">${PUNKTE}</button>
      ${ort.hauptmenue ? '<div><button data-tu="ziele">Ziel und Beruf</button><button data-tu="gewichtsverlauf">Gewichtsverlauf</button><button data-tu="vorlieben">Vorlieben</button><button data-tu="eigenes">Eigene Lebensmittel und Gerichte</button><button data-tu="abmelden">Abmelden</button></div>' : ''}</div></div>`,
  `${tagInhalt()}<footer>Nährwerte: Max Rubner-Institut (2025), <a href="https://doi.org/10.25826/Data20251217-134202-0">Bundeslebensmittelschlüssel, Version 4.0</a>, Lizenz <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>. Auswahl der Werte und Suche stammen von dieser App. Gescannte Produkte: <a href="https://world.openfoodfacts.org">Open Food Facts</a>, Lizenz <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</footer>`,
  `<button class="haupt breit" data-tu="eintragen" ${eintraege ? '' : 'disabled'}>Essen eintragen</button>`),

  suche() {
    const zutat = ort.zweck === 'zutat', f = ort.formular;
    const stand = zutat ? `${f.zutaten.length} ${f.zutaten.length === 1 ? 'Zutat' : 'Zutaten'}`
      : `${MAHLZEITEN.find(([m]) => m === ort.mahlzeit)[1]}: ${zahl(R.summe(eintraege.filter((e) => e.mahlzeit === ort.mahlzeit)).werte.kcal)} kcal`;
    return seite(kopfZurueck(zutat ? 'Zutat wählen' : 'Essen eintragen', zutat ? h(f.name) : `${tagName(ort.tag)}, ${tagText(ort.tag)}`),
      `${zutat ? '' : mahlzeitWahl(ort.mahlzeit, 'mahlzeit')}<div class="suchzeile"><input id="suche" type="search" enterkeyhint="search" autocomplete="off" placeholder="Zum Beispiel Haferflocken" aria-label="Lebensmittel suchen" value="${h(ort.such)}">
      <button class="scan" data-tu="scannen">${BARCODE}Scannen</button></div>
      <div id="treffer">${treffer()}</div>`,
      `<div class="reihe"><span role="status">${stand}<small>${ort.letzter ? `${HAKEN}${h(ort.letzter)}` : 'Noch nichts hinzugefügt'}</small></span><button data-tu="zurueck">Fertig</button></div>`);
  },

  scannen: () => seite(kopfZurueck('Barcode scannen'), `<div class="kamera"><video id="video" muted playsinline aria-label="Kamerabild"></video></div>
    <p class="s" id="scanText" role="status">Halt den Strichcode ruhig ins Bild.</p>
    <form id="nummer" novalidate><div class="feldknopf"><label>Oder Nummer eintippen<input id="ean" inputmode="numeric" autocomplete="off"></label><button class="haupt">Suchen</button></div>${rot()}</form>
    <footer>Unbekannte Nummern schlägt die App bei <a href="https://world.openfoodfacts.org">Open Food Facts</a> nach, Lizenz <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. Dorthin geht nur der Barcode.</footer>`),

  eigenes() {
    const liste = (art, titel, alle, leer, knopf) => `<h2>${titel}</h2>${alle.map((l) => `<section><button class="zeile" data-tu="bearbeite" data-art="${art}" data-id="${l.code}"><span>${h(l.name)}</span><span class="je"><b>${zahl(l.kcal)}</b> kcal</span>${PFEIL}</button></section>`).join('') || nichts(leer)}
      <button class="breit" data-tu="bearbeite" data-art="${art}">${knopf}</button>`;
    return seite(kopfZurueck('Eigenes', 'Kalorien je 100 g'),
      liste('gericht', 'Gerichte', eigenes.gerichte.map(alsGericht), 'Noch kein Gericht. Stell eins aus mehreren Lebensmitteln zusammen.', 'Gericht zusammenstellen')
      + liste('lebensmittel', 'Lebensmittel', eigenes.lebensmittel.map(alsLebensmittel), 'Noch kein eigenes Lebensmittel. Leg eins mit den Werten von der Packung an.', 'Lebensmittel anlegen'));
  },

  lebensmittel() {
    const f = ort.formular;
    return seite(kopfZurueck(f.neu ? 'Neues Lebensmittel' : 'Lebensmittel ändern'), `${f.herkunft ? `<p class="kasten">${f.herkunft}</p>` : ''}<form id="lebensmittel" novalidate>${namensfeld()}
      <h2>Werte je 100 g</h2><p class="s">Stehen auf der Packung. Was dort fehlt, lässt du leer. Bei Getränken zählen 100 ml als 100 g.</p><div class="zwei">${FELDER.slice(0, 5).map(feld).join('')}</div><p class="s" id="zweifel" role="status">${zweifel()}</p>
      <h2>Portion</h2><p class="s">Auf Wunsch, zum Beispiel ein Riegel oder ein Messlöffel.</p><div class="zwei">${feld(FELDER[5])}</div>
      ${rot()}<button class="haupt breit">Speichern</button></form>${f.neu ? '' : '<div class="fern"><button class="weg" data-tu="loescheEigenes">Lebensmittel löschen</button></div>'}`);
  },

  gericht() {
    const f = ort.formular;
    return seite(kopfZurueck(f.neu ? 'Neues Gericht' : 'Gericht ändern'), `${f.verloren?.length ? `<p class="kasten">${h(f.verloren.join(', '))}: Das gibt es in deinen Lebensmitteln nicht mehr und fehlt deshalb hier.</p>` : ''}<form id="gericht" novalidate>${namensfeld()}
      <h2>Zutaten in Gramm</h2>${f.zutaten.map((z, i) => { const name = h(finde(z.code).name); return `<div class="zutat"><span>${name}</span><input id="z-${i}" data-zutat="${i}" inputmode="decimal" autocomplete="off" aria-label="Gramm ${name}" value="${h(z.menge)}"><button type="button" class="rund" data-tu="zutatWeg" data-i="${i}" aria-label="${name} entfernen">${KREUZ}</button></div>`; }).join('') || nichts('Noch keine Zutat')}
      <button type="button" class="breit" data-tu="zutat">Zutat hinzufügen</button>
      <label class="abstand">Gewicht des fertigen Gerichts (g)<input data-feld="gewicht_g" id="f-gewicht_g" inputmode="decimal" autocomplete="off" value="${h(f.gewicht_g)}"></label><p class="s" id="gewichtText">${gewichtText()}</p>
      <h2>Ganzes Gericht</h2><div class="summe" id="ganz">${ganzes()}</div>
      ${rot()}<button class="haupt breit">Speichern</button></form>${f.neu ? '' : '<div class="fern"><button class="weg" data-tu="loescheEigenes">Gericht löschen</button></div>'}`);
  },
};
Object.assign(ANSICHTEN, {
  start: () => seite(`<div class="titel"><div><h1>Was ist dein Ziel?</h1><p>Daraus rechnet die App aus, wie viel du am Tag essen kannst</p></div>${FEEDBACK}</div>`,
    `${tagFehler ? nichtGeladen() : Object.entries(Z.ARTEN).map(([art, { name, text }]) => `<section><button class="zeile" data-tu="bearbeiteZiel" data-art="${art}" ${tagesdaten ? '' : 'disabled'}><span><b>${name}</b><small>${text}</small></span>${PFEIL}</button></section>`).join('')}
    <button class="breit" data-tu="spaeter">Später einstellen</button>`),

  verlauf: () => seite(kopfZurueck('Gewichts\u00ADverlauf', 'Was dein Ziel erwarten lässt und was du wiegst'), verlaufInhalt()),

  ziele: () => seite(kopfZurueck('Ziel und Beruf', 'Jedes Ziel gilt ab seinem Datum'),
    `${einstellungen.ziele.map((z) => `<section><button class="zeile" data-tu="bearbeiteZiel" data-id="${z.id}"><span>${Z.ARTEN[z.art].name}<small>ab ${volltag(z.ab)}${z === Z.zielAm(einstellungen.ziele, heute()) ? ', gilt gerade' : ''}</small></span>${PFEIL}</button></section>`).join('') || nichts('Noch kein Ziel. Stell eins ein, dann rechnet die App dein Tagesziel aus.')}
    <button class="haupt breit" data-tu="bearbeiteZiel">Neues Ziel einstellen</button>`),

  ziel() {
    const f = ort.formular;
    return seite(kopfZurueck(f.neu ? 'Neues Ziel' : 'Ziel ändern'), `<form id="ziel" novalidate>
      <fieldset><legend>Ziel</legend><div class="wahl zweier">${Object.entries(Z.ARTEN).map(([art, { name }]) => `<button type="button" data-tu="zielArt" data-m="${art}" aria-pressed="${art === f.art}">${name}</button>`).join('')}</div></fieldset><p class="s unter">${Z.ARTEN[f.art].text}</p>
      <label>Gilt ab<input type="date" data-feld="ab" id="f-ab" value="${f.ab}"></label>
      ${Z.mitTempo(f.art) ? `<h2>Tempo</h2>${feld(['kg_je_woche', f.art === 'abnehmen' ? 'So viel will ich pro Woche abnehmen' : 'So viel will ich pro Woche zunehmen', 'kg'])}<div class="s unter" id="tempo" role="status">${tempoText()}</div>` : ''}
      <h2>Verteilung</h2><p class="s">Was Eiweiß und Fett übrig lassen, füllen Kohlenhydrate.</p><div class="zwei">${['eiweiss_je_kg', 'fett_prozent', ...(f.art === 'wettkampf' ? ['fett_prozent_hart'] : [])].map(feldInfo).join('')}</div>${ort.info ? `<div class="kasten info" id="info" role="status">${infoText(ort.info)}</div>` : ''}
      <h2>Beruf und Krafttraining</h2><label>Dein Beruf, ohne Sport<select data-feld="beruf" id="f-beruf"><option value="">Bitte wählen</option>${Z.BERUFE.map(([faktor, name]) => `<option value="${faktor}" ${String(faktor) === f.beruf ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
      ${feld(ZIELFELDER.kraft_minuten)}<p class="s unter" id="kraft" role="status">${kraftText()}</p>
      <div class="kasten info"><b>So zählt dein Sport</b><p>Läufe kommen von selbst aus deinem Laufplan und deinen eingetragenen Läufen, mit 1 kcal je kg und Kilometer.</p>
        <p>Krafttrainings kommen aus der Kraft-App. Wie oft du trainierst, musst du hier nicht angeben.</p><p>Anderen Sport trägst du am jeweiligen Tag ein, unter „Tagesziel“.</p></div>
      <div class="kasten" id="vorschau" role="status">${zielVorschau()}</div>
      ${rot()}<button class="haupt breit">Speichern</button></form>${f.neu ? '' : '<div class="fern"><button class="weg" data-tu="loescheZiel">Ziel löschen</button></div>'}`);
  },

  vorlieben() {
    const f = ort.formular;
    return seite(kopfZurueck('Vorlieben', 'Für die Essensvorschläge, die später kommen'), `<form id="vorlieben" novalidate>
      <label>Das esse ich nicht<textarea data-feld="nicht" id="f-nicht" rows="3">${h(f.nicht)}</textarea></label><p class="s">Zum Beispiel Unverträglichkeiten oder was du nicht magst.</p>
      <label>Das esse ich gern<textarea data-feld="gern" id="f-gern" rows="3">${h(f.gern)}</textarea></label>
      <label>Höchstens so lange kochen (Minuten)<input data-feld="kochzeit_min" id="f-kochzeit_min" inputmode="numeric" autocomplete="off" value="${h(f.kochzeit_min)}"></label>
      ${rot()}<button class="haupt breit">Speichern</button></form>`);
  },

  aktivitaet: () => seite(kopfZurueck('Anderer Sport', `${tagName(ort.tag)}, ${tagText(ort.tag)}`), `<form id="aktivitaet" novalidate><p class="s">Läufe und Krafttrainings zählt die App von selbst.</p>
    ${namensfeld()}${feld(['kcal', 'Verbrauch', 'kcal'])}<p class="s">Den Wert zeigt zum Beispiel deine Uhr nach der Aktivität.</p>${rot()}<button class="haupt breit">Speichern</button></form>`),
});
const volltag = (tag) => alsDatum(tag).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
// Name, Einheit und größter Wert
const ZIELFELDER = {
  kg_je_woche: ['kg_je_woche', 'Tempo pro Woche', 'kg', 2],
  eiweiss_je_kg: ['eiweiss_je_kg', 'Eiweiß', 'g je kg', 5], fett_prozent: ['fett_prozent', 'Fett', '% der kcal', 100],
  fett_prozent_hart: ['fett_prozent_hart', 'Fett bei hartem Lauf', '%', 100], kraft_minuten: ['kraft_minuten', 'So lange dauert mein Krafttraining', 'Minuten', 300],
};
const zielFelder = (art) => [...(Z.mitTempo(art) ? ['kg_je_woche'] : []), ...Object.keys(Z.ARTEN[art].werte), 'kraft_minuten'];
// Das Formular als Ziel. Ungültige Felder sind undefined.
const alsZiel = ({ id, ab, art, beruf, ...f }) => ({ id, ab, art, beruf: beruf ? +beruf : null, kg_je_woche: null, fett_prozent_hart: null,
  ...Object.fromEntries(zielFelder(art).map((n) => [n, L.wert(f[n], ZIELFELDER[n][3]) ?? undefined])) });
// --- Gewichtsverlauf
const derVerlauf = () => V.verlauf({ ziele: einstellungen.ziele, messungen, heute: heute() });
const kilo = (kg) => (kg == null ? '–' : `${zahl(kg, 1)} kg`);
function vergleichText({ vergleich: v, ziel, letzte }) {
  if (!ziel) return 'Für heute gilt noch kein Ziel. Stell eins ein, dann siehst du hier auch, was zu erwarten ist.';
  if (!v) return `Dein letztes Gewicht ist vom ${volltag(V.tagVon(letzte.n))}. Trag ein neues in der Kraft-App ein, dann siehst du hier den Vergleich.`;
  const lage = v.abstand === 0 ? 'Das passt genau.' : `Du liegst ${kilo(Math.abs(v.abstand))} ${v.abstand > 0 ? 'darüber' : 'darunter'}.`;
  return `Erwartet ${kilo(v.erwartet)}, gemessen ${kilo(v.gemessen)}. ${lage}`;
}
const LIES_AB = 'Tipp auf die Grafik, um einen Tag abzulesen.';
function verlaufInhalt() {
  if (messungen instanceof Error) return `<div class="leer"><h2>Das Gewicht lässt sich nicht laden</h2><p>${h(klartext(messungen))}</p></div><button class="breit" data-tu="ladeVerlauf">Noch einmal versuchen</button>`;
  if (!messungen) return GRAU.repeat(5);
  if (!messungen.length) return '<div class="leer"><h2>Noch kein Gewicht</h2><p>Trag es in der Kraft-App ein, dann siehst du hier deinen Verlauf.</p></div>';
  const v = derVerlauf(), text = vergleichText(v), { ziel } = v, wochen = [];
  for (let n = v.jetzt - Math.floor((v.jetzt - v.von) / 7) * 7; n <= v.bis; n += 7) wochen.push(n);
  const richtung = !ziel ? '' : Z.mitTempo(ziel.art) ? `geht es pro Woche ${kgText(ziel.kg_je_woche)} kg ${ziel.art === 'abnehmen' ? 'nach unten' : 'nach oben'}` : 'bleibt es gleich';
  return `<p class="lage">${text}</p>${ziel ? '' : '<button class="breit" data-tu="ziele">Ziel einstellen</button>'}
    <ul class="legende"><li><i class="punkt"></i>Messung</li><li><i class="strich"></i>Schnitt über 7 Tage</li>${v.linien.length ? '<li><i class="strich gestrichelt"></i>Erwartet</li>' : ''}</ul>
    ${V.zeichne(v, Math.min(innerWidth, 600) - 32, `Gewichtsverlauf. ${text}`)}
    <p class="s" id="ablesen" role="status">${LIES_AB}</p>
    <p class="s">Verglichen wird der Schnitt über sieben Tage, denn einzelne Tage schwanken durch Wasser und Essen oft um ein Kilogramm.${ziel ? ` Die erwartete Linie beginnt beim Schnitt der Woche vor deinem Ziel, danach ${richtung}.` : ''}</p>
    <details><summary>Werte als Tabelle</summary><table><thead><tr><th>Woche bis</th>${v.linien.length ? '<th>Erwartet</th>' : ''}<th>Schnitt</th></tr></thead>
      <tbody>${wochen.map((n) => `<tr${n === v.jetzt ? ' class="heute"' : ''}><td>${n === v.jetzt ? 'Heute' : volltag(V.tagVon(n))}</td>${v.linien.length ? `<td>${kilo(v.erwartet(n))}</td>` : ''}<td>${kilo(n > v.jetzt ? null : v.schnitt(n))}</td></tr>`).join('')}</tbody></table></details>`;
}
// Zeigt den Tag unter dem Finger, ohne die Ansicht neu zu bauen
function liesAb(e) {
  const svg = e.target.closest?.('#grafik');
  if (!svg) return;
  const v = derVerlauf(), rahmen = svg.getBoundingClientRect(), breite = svg.viewBox.baseVal.width;
  const { n, x } = V.tagBei(v, ((e.clientX - rahmen.left) / rahmen.width) * breite, breite), { oben, unten } = $('#strich').dataset;
  const teile = [['erwartet', v.erwartet(n)], ['Schnitt', n > v.jetzt ? null : v.schnitt(n)], ['gemessen', v.werte.find((w) => w.n === n)?.kg]].filter(([, kg]) => kg != null);
  $('#strich').setAttribute('d', `M${x} ${oben}V${unten}`);
  $('#ablesen').textContent = `${tagText(V.tagVon(n))}: ${teile.map(([name, kg]) => `${name} ${kilo(kg)}`).join(', ') || 'keine Messung'}`;
}
const jetzigesGewicht = () => Z.gewicht(tagesdaten.messungen, plusTage(heute(), -6));
// Ein Ziel mit den Startwerten seiner Art
const startwerte = (art) => ({ ...Z.ARTEN[art].werte, kg_je_woche: Z.mitTempo(art) ? Z.startTempo(art, jetzigesGewicht()) : null });
function tempoText() {
  const z = alsZiel(ort.formular), kg = jetzigesGewicht(), ab = z.art === 'abnehmen';
  if (!z.kg_je_woche) return '<p>Gib eine Zahl ein, zum Beispiel 0,3.</p>';
  return `<p>${kgText(z.kg_je_woche)} kg pro Woche sind <b>${zahl(Z.amTag(z.kg_je_woche))} kcal ${ab ? 'weniger' : 'mehr'} am Tag</b>, als du verbrauchst.</p>
    ${ab && kg && Z.zuSchnell(z.kg_je_woche, kg) ? `<p class="warnung"><b>Das ist zu schnell.</b> Du würdest auch Muskeln und Leistung verlieren. Bei deinem Gewicht sind höchstens ${zahl(Z.hoechstens(kg), 1)} kg pro Woche sinnvoll.</p>` : ''}`;
}
function kraftText() {
  const { kraft_minuten: minuten } = alsZiel(ort.formular), kg = jetzigesGewicht();
  return `${minuten && kg ? `Verbraucht bei dir etwa ${zahl(Z.kraftKcal(minuten, kg))} kcal. ` : ''}An Tagen mit Krafttraining darfst du so viel mehr essen.`;
}
// Erklärungen hinter den Info-Knöpfen. Quellen stehen in der README.
const WARUM_EIWEISS = {
  halten: 'Für Ausdauersportler werden etwa 1,8 g je kg empfohlen.', wettkampf: 'Für Ausdauersportler werden etwa 1,8 g je kg empfohlen.',
  abnehmen: 'Beim Abnehmen brauchst du mehr davon, damit der Körper Fett abbaut und nicht Muskeln. Empfohlen werden 2,2 bis 3 g je kg.',
  aufbau: 'Für den Muskelaufbau werden 1,6 bis 2,2 g je kg empfohlen. Mehr bringt nach heutigem Wissen nichts.',
};
const INFO = {
  eiweiss_je_kg: (art) => `Aus Eiweiß baut und erhält dein Körper Muskeln. ${WARUM_EIWEISS[art]}`,
  fett_prozent: () => 'So viel Prozent deiner Kalorien kommen aus Fett. Dein Körper braucht es für lebenswichtige Fettsäuren und um manche Vitamine aufzunehmen. 30 % ist der Richtwert der Deutschen Gesellschaft für Ernährung.',
  fett_prozent_hart: () => 'Gilt an Tagen mit hartem oder langem Lauf. Weniger Fett macht Platz für Kohlenhydrate, und die brauchst du beim schnellen Laufen. Die 25 % sind eine Annahme dieser App, keine offizielle Empfehlung.',
};
function infoText(n) {
  const { plan, z } = vorschau(), menge = { eiweiss_je_kg: 'eiweiss', fett_prozent: 'fett' }[n];
  return `<p>${INFO[n](z.art)}</p>${plan && menge ? `<p>Bei dir sind das ${zahl(plan[menge])} g an einem Tag ohne Sport.</p>` : ''}`;
}
const feldInfo = (n) => {
  const [, name, einheit] = ZIELFELDER[n];
  return `<div class="mitinfo"><label for="f-${n}">${name} (${einheit})</label>${infoKnopf(n, name)}
    <input data-feld="${n}" id="f-${n}" inputmode="decimal" autocomplete="off" value="${h(ort.formular[n])}"></div>`;
};
// Das Ziel aus dem Formular und der Plan für einen Tag ohne Sport. plan ist null, solange etwas fehlt.
function vorschau() {
  const z = alsZiel(ort.formular), { fehlt, kg } = rechnung(null), { athlet } = einstellungen;
  const plan = fehlt.length || !z.beruf || Object.values(z).includes(undefined) ? null
    : Z.tagesziel({ ziel: z, kg, jahre: Z.alter(athlet.geburtsdatum, heute()), geschlecht: athlet.geschlecht, einheiten: [] });
  return { z, fehlt, plan };
}
function zielVorschau() {
  const { fehlt, plan: p } = vorschau();
  if (fehlt.length) return `<b>Es fehlt noch etwas</b>${fehlt.map((t) => `<p>Es fehlt ${t}.</p>`).join('')}`;
  if (!p) return '<p>Wähl deinen Beruf und füll die Felder aus, dann steht hier dein Tagesziel.</p>';
  return `<b>Tag ohne Sport: ${zahl(p.kcal)} kcal</b><p>${zahl(p.eiweiss)} g Eiweiß, ${zahl(p.kohlenhydrate)} g Kohlenhydrate, ${zahl(p.fett)} g Fett. An Trainingstagen kommt der Sport dazu.</p>
    ${p.angehoben ? '<p>Eigentlich wären es noch weniger, aber das Ziel liegt nie unter deinem Grundumsatz. Du nimmst also langsamer ab als eingestellt.</p>' : ''}`;
}
const namensfeld = () => `<label>Name<input data-feld="name" id="f-name" autocomplete="off" value="${h(ort.formular.name)}"></label>`;
const feld = ([n, name, einheit]) => `<label>${name} (${einheit})<input data-feld="${n}" id="f-${n}" inputmode="decimal" autocomplete="off" value="${h(ort.formular[n])}"></label>`;
function zweifel() {
  const erwartet = R.ausMakros(Object.fromEntries(L.NAEHRWERTE.map((n) => [n, L.wert(ort.formular[n], 5000)])));
  return erwartet == null ? '' : `<b>Prüf die Werte noch einmal.</b> Aus den Makros ergeben sich etwa ${zahl(erwartet)} kcal. Nur bei Alkohol oder Zuckerersatz ist so ein Unterschied normal.`;
}
const gewichtText = () => `Nach dem Kochen wiegen, denn Wasser verdampft oder kommt dazu. Leer gelassen zählen die Zutaten zusammen, ${g(ort.formular.zutaten.reduce((s, z) => s + (L.gramm(z.menge) ?? 0), 0))}.`;
const ganzes = () => (ort.formular.zutaten.length
  ? summe(ort.formular.zutaten.map((z) => { const l = finde(z.code); return { name: l.name, ...L.fuerGramm(l, L.gramm(z.menge) ?? 0) }; }))
  : '<p class="s">Erscheint, sobald eine Zutat drin ist.</p>');

function treffer() {
  const zutat = ort.zweck === 'zutat', erlaubt = (l) => l && !(zutat && l.art === 'gericht');
  const zuletzt = new Map(); // Code und letzte Menge, Neuestes zuerst
  for (const e of eigenes.zuletzt) if (!zuletzt.has(e.code)) zuletzt.set(e.code, e.gramm);
  const anlegen = zutat ? '' : '<h2>Nicht dabei?</h2><div class="anlegen"><button data-tu="bearbeite" data-art="lebensmittel">Lebensmittel anlegen</button><button data-tu="bearbeite" data-art="gericht">Gericht zusammenstellen</button></div>';
  if (!ort.such.trim()) {
    const liste = [...zuletzt].map(([code, menge]) => [finde(code), menge]).filter(([l]) => erlaubt(l)).slice(0, ZULETZT);
    const zu = localStorage.getItem(ZULETZT_ZU) === 'ja';
    return liste.length ? `<section class="mahl"><h2><button class="zeile" data-tu="klappeZuletzt" aria-expanded="${!zu}"><span><b>Zuletzt gegessen</b><small>${liste.length === 1 ? '1 Lebensmittel' : `${liste.length} Lebensmittel`}</small></span>${PFEIL}</button></h2></section>
      ${zu ? '' : `<div class="darin"><p class="s je100"><span></span><span>Kalorien je 100 g</span></p>${liste.map(([l, menge]) => zeileTreffer(l, menge)).join('')}</div>`}${anlegen}`
      : `<div class="leer"><h2>Such ein Lebensmittel</h2><p>${bls.length.toLocaleString('de-DE')} Grundlebensmittel und Gerichte stehen bereit.</p></div>${anlegen}`;
  }
  const alle = [...L.suche([...eigenes.gerichte.map(alsGericht), ...eigenes.lebensmittel.map(alsLebensmittel)].filter(erlaubt), ort.such), ...L.suche(bls, ort.such)];
  if (!alle.length) return `<div class="leer"><h2>Nichts gefunden</h2><p>Versuch ein allgemeineres Wort, zum Beispiel „Käse“ statt der Marke.</p></div>${anlegen}`;
  return `<p class="s je100"><span></span><span>Kalorien je 100 g</span></p>${alle.slice(0, TREFFER).map((l) => zeileTreffer(l, zuletzt.get(l.code))).join('')}
    ${alle.length > TREFFER ? `<p class="s mehr">${TREFFER} von ${alle.length} Treffern. Ein weiteres Wort grenzt die Suche ein, zum Beispiel „roh“ oder „gekocht“.</p>` : ''}${anlegen}`;
}

// --- Bewegen zwischen Ansichten. Jede weitere Ansicht ist ein Schritt im Verlauf, damit die Zurück-Taste des Handys sie schließt.
let stapel = []; // die Orte unter der gezeigten Ansicht
let danach = null; // was nach dem Zurückgehen passiert
history.scrollRestoration = 'manual';
function zeige(y = scrollY) {
  if (ort.ansicht !== 'scannen') schalteKameraAus();
  $('#app').innerHTML = ANSICHTEN[ort.ansicht]();
  scrollTo(0, y);
}
const LEER = { info: null, offen: null, menge: '', menue: false, mahlzeitMenue: null, gemerkt: null, hauptmenue: false, letzter: '' };
function gehe(ansicht, mehr) {
  stapel.push({ ...ort, y: scrollY });
  ort = { ...ort, ...LEER, ...mehr, ansicht };
  history.pushState({ tiefe: stapel.length }, '');
  zeige(0);
}
function zurueck(tu) {
  danach = tu;
  history.back();
}
addEventListener('popstate', ({ state }) => {
  const tiefe = state?.tiefe ?? 0;
  if (laeuft && tiefe < stapel.length) return history.go(stapel.length - tiefe); // erst fertig speichern
  if (!ort || tiefe >= stapel.length) return;
  const { y, ...unten } = stapel[tiefe];
  stapel.length = tiefe;
  ort = { ...unten, ...LEER };
  danach?.();
  danach = null;
  zeige(y);
});

// --- Barcode: erst in den eigenen Lebensmitteln suchen, dann bei Open Food Facts. Danach prüft man die Werte im Formular.
function schalteKameraAus() {
  kameraAus?.();
  kameraAus = null;
}
async function schalteKameraEin() {
  const video = $('#video');
  try {
    const aus = await B.scanne(video, (ean) => { navigator.vibrate?.(60); $('#ean').value = ean; findeBarcode(ean); });
    if (video.isConnected && !document.hidden && !$('#feedback-fenster').open) kameraAus = aus; else aus(); // inzwischen ist eine andere Ansicht offen
  } catch (fehler) {
    if (!video.isConnected) return;
    $('.kamera').hidden = true;
    $('#scanText').textContent = fehler.message;
  }
}
async function findeBarcode(ean) {
  const bekannt = eigenes.lebensmittel.find((e) => e.barcode === ean);
  if (bekannt) return zurueck(() => oeffneInSuche(bekannt));
  let produkt;
  schalteKameraAus();
  if (!await speichere($('#nummer .haupt'), async () => { produkt = await B.schlageNach(ean); }, 'Sucht …', 'Nicht nachgeschlagen.')) {
    $('.kamera').hidden = true;
    $('#scanText').textContent = 'Die Nummer steht noch unten, tipp auf „Suchen“ für einen neuen Versuch.';
    return;
  }
  const { name = '', ...werte } = produkt ?? {};
  const vollstaendig = produkt && ['kcal', 'eiweiss', 'kohlenhydrate', 'fett'].every((n) => werte[n] != null);
  // Das Formular tritt an die Stelle der Kamera, zurück geht es von dort zur Suche.
  Object.assign(ort, { ansicht: 'lebensmittel', formular: { id: crypto.randomUUID(), neu: true, name, barcode: ean, quelle: produkt ? 'open food facts' : 'eigen',
    ...Object.fromEntries(FELDER.map(([n]) => [n, alsText(werte[n])])),
    herkunft: vollstaendig ? 'Diese Werte haben Freiwillige bei Open Food Facts eingetragen. Vergleich sie mit der Packung, dann gilt beim nächsten Scan deine geprüfte Fassung.'
      : produkt ? 'Open Food Facts kennt das Produkt, aber nicht alle Werte. Ergänz sie von der Packung.'
        : 'Open Food Facts kennt dieses Produkt nicht. Trag die Werte von der Packung ein, dann erkennt es die App beim nächsten Scan.' } });
  zeige(0);
}

// --- Speichern: Der Knopf zeigt den Stand, ein Fehler steht daneben, und die Eingabe bleibt stehen.
async function speichere(knopf, tu, arbeit = 'Speichert …', misserfolg = 'Nicht gespeichert.') {
  const text = knopf.textContent, meldung = knopf.closest('form, .einstellungen, dialog').querySelector('.rot');
  laeuft = true;
  knopf.disabled = true;
  knopf.textContent = arbeit;
  meldung.textContent = '';
  try {
    await tu();
    return true;
  } catch (fehler) {
    knopf.disabled = false;
    knopf.textContent = text;
    meldung.textContent = `${misserfolg} ${klartext(fehler)}`;
    return false;
  } finally {
    laeuft = false;
  }
}
function frage(titel, text, tu, fertig) {
  $('#frage').innerHTML = `<h2 id="f-titel">${h(titel)}</h2><p>${h(text)}</p>${rot()}<div class="reihe"><button data-tu="nein" autofocus>Behalten</button><button class="loeschen" data-tu="ja">Löschen</button></div>`;
  frage.ja = async (knopf) => { if (await speichere(knopf, tu, 'Löscht …', 'Nicht gelöscht.')) { $('#frage').close(); fertig(); } };
  $('#frage').showModal();
}
for (const fenster of document.querySelectorAll('dialog')) fenster.addEventListener('cancel', (e) => { if (laeuft) e.preventDefault(); });

async function ladeTag() {
  const tag = ort.tag;
  eintraege = tagesdaten = tagFehler = null;
  zeige();
  let neu = null, sport = null, fehler = null;
  try { [neu, sport] = await Promise.all([S.ladeTag(db, tag), S.ladeSport(db, tag, { morgen: plusTage(tag, 1), bisHeute: tag < heute() ? tag : heute() })]); } catch (f) { fehler = f; }
  if (ort?.tag !== tag) return; // inzwischen ist ein anderer Tag gewählt
  eintraege = neu;
  tagesdaten = sport;
  tagFehler = fehler;
  zeige();
}
async function ladeVerlauf() {
  messungen = null;
  zeige(0);
  let geladen;
  try { geladen = await S.ladeGewicht(db, V.messungenAb(einstellungen.ziele, heute()), heute()); } catch (f) { geladen = f instanceof Error ? f : new Error(f.message); }
  if (ort?.ansicht !== 'verlauf') return; // inzwischen zurückgegangen
  messungen = geladen;
  zeige();
}
function waehleTag(tag) {
  Object.assign(ort, LEER, { tag });
  offeneMahlzeiten = new Set();
  return ladeTag();
}
const offener = () => eintraege.find((e) => e.id === ort.offen);

// --- Aktionen
const AKTIONEN = {
  neuLaden: () => starte(),
  ladeTag,
  async abmelden() {
    await db.auth.signOut({ scope: 'local' });
    zeigeAnmeldung();
  },
  zurueck: () => zurueck(),
  rechnung() { Object.assign(ort, { rechnung: !ort.rechnung, info: null }); zeige(); $('[data-tu=rechnung]').focus({ preventScroll: true }); },
  ziele() { ort.hauptmenue = false; gehe('ziele'); },
  gewichtsverlauf() { ort.hauptmenue = false; gehe('verlauf'); ladeVerlauf(); },
  ladeVerlauf,
  start() { ort.ansicht = 'start'; zeige(0); },
  spaeter() { ort.ansicht = 'tag'; zeige(0); },
  bearbeiteZiel({ id, art = 'halten' }) {
    const z = einstellungen.ziele.find((x) => x.id === id), jetzt = Z.zielAm(einstellungen.ziele, heute());
    const werte = z ?? { art, ab: heute(), ...startwerte(art), kraft_minuten: jetzt?.kraft_minuten ?? Z.KRAFT_MINUTEN, beruf: jetzt?.beruf };
    gehe('ziel', { formular: { id: id ?? crypto.randomUUID(), neu: !id, art: werte.art, ab: werte.ab, beruf: String(werte.beruf ?? ''),
      ...Object.fromEntries(Object.keys(ZIELFELDER).map((n) => [n, alsText(werte[n])])) } });
  },
  info({ n }) { ort.info = ort.info === n ? null : n; zeige(); $(`[data-tu=info][data-n="${n}"]`).focus({ preventScroll: true }); },
  zielArt({ m }) {
    ort.info = null;
    Object.assign(ort.formular, { art: m }, Object.fromEntries(Object.entries(startwerte(m)).map(([n, w]) => [n, alsText(w)])));
    zeige();
    $(`[data-m="${m}"]`).focus({ preventScroll: true });
  },
  loescheZiel() {
    const { id, art, ab } = ort.formular;
    frage('Ziel löschen?', `${Z.ARTEN[art].name} ab ${volltag(ab)}. Für diese Tage gilt dann wieder das Ziel davor.`, () => S.loescheZiel(db, id),
      () => zurueck(() => { einstellungen.ziele = einstellungen.ziele.filter((z) => z.id !== id); }));
  },
  vorlieben() {
    ort.hauptmenue = false;
    gehe('vorlieben', { formular: { ...einstellungen.vorlieben, kochzeit_min: alsText(einstellungen.vorlieben.kochzeit_min) } });
  },
  aktivitaet: () => gehe('aktivitaet', { formular: { id: crypto.randomUUID(), name: '', kcal: '' } }),
  loescheAktivitaet({ id }) {
    const a = tagesdaten.aktivitaeten.find((x) => x.id === id);
    frage('Sport löschen?', `${a.name}, ${zahl(a.kcal)} kcal`, () => S.loescheAktivitaet(db, id), () => { tagesdaten.aktivitaeten = tagesdaten.aktivitaeten.filter((x) => x !== a); zeige(); });
  },
  hauptmenue() { ort.hauptmenue = !ort.hauptmenue; zeige(); },
  tag({ n }) { waehleTag(plusTage(ort.tag, +n)); $(`[data-tu=tag][data-n="${n}"]`).focus(); },
  eigenes() { ort.hauptmenue = false; gehe('eigenes'); },
  eintragen() {
    const stunde = new Date().getHours();
    gehe('suche', { such: '', zweck: 'eintrag', mahlzeit: stunde < 11 ? 'fruehstueck' : stunde < 15 ? 'mittag' : stunde < 17 ? 'snack' : 'abend' });
  },
  mahlzeit({ m }) { Object.assign(ort, { mahlzeit: m, letzter: '' }); zeige(); $(`[data-m="${m}"]`).focus(); },
  klappe({ id, menge }) {
    Object.assign(ort, { offen: ort.offen === id ? null : id, menge, menue: false, neueId: crypto.randomUUID() });
    if (ort.ansicht === 'suche') $('#treffer').innerHTML = treffer(); else zeige();
    if (ort.offen && ort.ansicht === 'suche') $('#menge').select();
    else $(`[data-id="${id}"]`).focus({ preventScroll: true });
    $('.offen')?.scrollIntoView({ block: 'nearest' });
  },
  klappeZuletzt() {
    localStorage.setItem(ZULETZT_ZU, localStorage.getItem(ZULETZT_ZU) === 'ja' ? 'nein' : 'ja');
    ort.offen = null;
    $('#treffer').innerHTML = treffer();
    $('[data-tu=klappeZuletzt]').focus({ preventScroll: true });
  },
  klappeMahlzeit({ m }) {
    if (!offeneMahlzeiten.delete(m)) offeneMahlzeiten.add(m);
    if (offener()?.mahlzeit === m) Object.assign(ort, LEER);
    zeige();
    $(`[data-tu=klappeMahlzeit][data-m=${m}]`).focus({ preventScroll: true });
  },
  mahlzeitMenue({ m }) {
    ort.mahlzeitMenue = ort.mahlzeitMenue === m ? null : m;
    zeige();
    $(`[data-tu=mahlzeitMenue][data-m=${m}]`).focus({ preventScroll: true });
    $(`#mahl-${m}`).scrollIntoView({ block: 'nearest' });
  },
  alsGericht({ m }) {
    const { zutaten, gewicht_g, verloren } = R.zutatenAus(eintraege.filter((e) => e.mahlzeit === m), eigenes.gerichte, finde);
    ort.mahlzeitMenue = null;
    gehe('gericht', { formular: { id: crypto.randomUUID(), neu: true, aus: m, verloren, name: '', gewicht_g: alsText(gewicht_g), zutaten: zutaten.map((z) => ({ code: z.code, menge: alsText(z.gramm) })) } });
  },
  portion({ g: menge }) { $('#menge').value = menge; $('#menge').dispatchEvent(new Event('input', { bubbles: true })); },
  menue() { ort.menue = !ort.menue; zeige(); $('[data-tu=menue]').focus({ preventScroll: true }); $('.offen').scrollIntoView({ block: 'nearest' }); },
  async verschiebe({ m }, knopf) {
    const e = offener();
    if (m !== e.mahlzeit) {
      if (!await speichere(knopf, () => S.aendereEintrag(db, e.id, { mahlzeit: m }))) return;
      e.mahlzeit = m;
      offeneMahlzeiten.add(m);
    }
    Object.assign(ort, LEER);
    zeige();
    $(`[data-id="${e.id}"]`).scrollIntoView({ block: 'nearest' });
  },
  loescheEintrag() {
    const e = offener();
    frage('Eintrag löschen?', `${e.name}, ${g(e.gramm)}`, () => S.loescheEintrag(db, e.id), () => {
      eintraege = eintraege.filter((x) => x !== e);
      Object.assign(ort, LEER);
      zeige();
    });
  },
  bearbeite({ art, id }) {
    const quelle = id && eigenes[art === 'gericht' ? 'gerichte' : 'lebensmittel'].find((x) => x.id === id);
    const name = quelle?.name ?? (ort.ansicht === 'suche' ? ort.such.trim() : '');
    gehe(art, { formular: { id: id ?? crypto.randomUUID(), neu: !id, name, ...(art === 'gericht'
      ? { gewicht_g: alsText(quelle?.gewicht_g), zutaten: (quelle?.zutaten ?? []).map((z) => ({ code: z.code, menge: alsText(z.gramm) })) }
      : Object.fromEntries(FELDER.map(([n]) => [n, alsText(quelle?.[n])]))) } });
  },
  scannen() {
    gehe('scannen');
    schalteKameraEin();
  },
  zutat: () => gehe('suche', { such: '', zweck: 'zutat' }),
  zutatWeg({ i }) { ort.formular.zutaten.splice(+i, 1); zeige(); },
  loescheEigenes() {
    const { id, name } = ort.formular, gericht = ort.ansicht === 'gericht', liste = gericht ? 'gerichte' : 'lebensmittel';
    const darin = !gericht && eigenes.gerichte.find((x) => x.zutaten.some((z) => z.code === id));
    if (darin) { $('form .rot').textContent = `Steckt noch im Gericht „${darin.name}“. Nimm es dort zuerst heraus.`; $('form .rot').scrollIntoView({ block: 'center' }); return; }
    frage(`„${name}“ löschen?`, 'Schon eingetragene Mahlzeiten bleiben unverändert.', () => (gericht ? S.loescheGericht : S.loescheLebensmittel)(db, id),
      () => zurueck(() => { eigenes[liste] = eigenes[liste].filter((x) => x.id !== id); }));
  },
  feedback() {
    if (ort.hauptmenue) AKTIONEN.hauptmenue();
    if (!$('#fb-text').value.trim()) $('#fb-ort').textContent = $('#app h1')?.textContent ?? 'Tagesübersicht'; // ein angefangener Text behält seine Stelle
    schalteKameraAus();
    $('#feedback-fenster').showModal();
  },
  schliesseFeedback: () => $('#feedback-fenster').close(),
  nein: () => $('#frage').close(),
  ja: (_, knopf) => frage.ja(knopf),
};
document.addEventListener('click', (e) => {
  if (laeuft) return;
  const knopf = e.target.closest('[data-tu]');
  if (knopf && !knopf.disabled) AKTIONEN[knopf.dataset.tu](knopf.dataset, knopf);
  else if (ort?.hauptmenue && !e.target.closest('.menue')) AKTIONEN.hauptmenue();
});
for (const art of ['pointerdown', 'pointermove']) document.addEventListener(art, liesAb);
document.addEventListener('input', (e) => {
  const { id, value, dataset } = e.target;
  const meldung = e.target.closest('form')?.querySelector('.rot');
  if (meldung) meldung.textContent = '';
  if (id === 'suche') { Object.assign(ort, { such: value, offen: null }); $('#treffer').innerHTML = treffer(); }
  if (id === 'menge') { ort.menge = value; $('#ergebnis').innerHTML = ergebnis(ort.ansicht === 'tag' ? R.jeHundert(offener()) : finde(ort.offen)); }
  if (dataset.feld) ort.formular[dataset.feld] = value;
  if (dataset.zutat) ort.formular.zutaten[+dataset.zutat].menge = value;
  if (ort?.ansicht === 'ziel' && dataset.feld) {
    $('#vorschau').innerHTML = zielVorschau();
    $('#kraft').textContent = kraftText();
    if ($('#tempo')) $('#tempo').innerHTML = tempoText();
    if ($('#info')) $('#info').innerHTML = infoText(ort.info);
  }
  if (ort?.ansicht === 'lebensmittel' && dataset.feld) $('#zweifel').innerHTML = zweifel();
  if (dataset.zutat) { $('#ganz').innerHTML = ganzes(); $('#gewichtText').textContent = gewichtText(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'datum' && e.target.value) waehleTag(e.target.value); });

// --- Formulare
const FORMULARE = {
  async anmeldung(knopf) {
    knopf.disabled = true;
    knopf.textContent = 'Meldet an …';
    $('.rot').textContent = '';
    const { error } = await db.auth.signInWithPassword({ email: $('#a-mail').value.trim(), password: $('#a-passwort').value });
    if (!error) return starte();
    knopf.disabled = false;
    knopf.textContent = 'Anmelden';
    $('.rot').textContent = error.code === 'invalid_credentials' ? 'E-Mail oder Passwort stimmt nicht.' : klartext(error);
  },
  async neu(knopf) {
    const menge = L.gramm(ort.menge), l = finde(ort.offen);
    if (menge == null) return $('#menge').focus();
    if (ort.zweck === 'zutat') ort.formular.zutaten.push({ code: l.code, menge: alsText(menge) });
    else {
      const e = { id: ort.neueId, tag: ort.tag, mahlzeit: ort.mahlzeit, name: l.name, gramm: menge, ...L.fuerGramm(l, menge), code: l.code };
      if (!await speichere(knopf, () => S.trageEin(db, { ...e, art: l.art ?? 'bls' }))) return;
      eintraege.push(e);
      offeneMahlzeiten.add(e.mahlzeit);
      eigenes.zuletzt.unshift({ code: l.code, gramm: menge });
    }
    Object.assign(ort, { such: '', offen: null, letzter: `${l.name}, ${g(menge)}` });
    zeige(0);
  },
  async aendern(knopf) {
    const menge = L.gramm(ort.menge), e = offener();
    if (menge == null) return $('#menge').focus();
    const neu = { gramm: menge, ...L.fuerGramm(R.jeHundert(e), menge) };
    if (!await speichere(knopf, () => S.aendereEintrag(db, e.id, neu))) return;
    Object.assign(e, neu);
    Object.assign(ort, LEER);
    zeige();
  },
  async lebensmittel(knopf) {
    const { neu, id, ...f } = ort.formular, werte = {};
    if (!f.name.trim()) return falsch('Gib einen Namen ein.', '#f-name');
    if (!f.kcal.trim()) return falsch('Gib die Kalorien je 100 g ein.', '#f-kcal');
    for (const [n, name, , hoechstens] of FELDER) {
      werte[n] = L.wert(f[n], hoechstens);
      if (werte[n] === undefined || (n === 'portion_g' && werte[n] === 0)) return falsch(`${name}: Gib eine Zahl zwischen ${n === 'portion_g' ? 1 : 0} und ${hoechstens} ein${n === 'kcal' ? '' : ' oder lass das Feld leer'}.`, `#f-${n}`);
    }
    if (werte.eiweiss + werte.kohlenhydrate + werte.fett > 100) return falsch('Eiweiß, Kohlenhydrate und Fett ergeben zusammen mehr als 100 g. Prüf die Zahlen.', '#f-eiweiss');
    const l = { id, name: f.name.trim(), ...werte, ...(neu && f.barcode && { barcode: f.barcode, quelle: f.quelle }) };
    if (await speichere(knopf, () => S.speichereLebensmittel(db, l))) gespeichert('lebensmittel', { ...eigenes.lebensmittel.find((x) => x.id === id), ...l });
  },
  async ziel(knopf) {
    const f = ort.formular, z = alsZiel(f), falschesFeld = zielFelder(f.art).find((n) => z[n] === undefined);
    if (!z.ab) return falsch('Wähl, ab wann das Ziel gilt.', '#f-ab');
    if (z.kg_je_woche === 0) return falsch('Tempo pro Woche: Gib mehr als 0 kg ein oder wähl „Gewicht halten“.', '#f-kg_je_woche');
    if (falschesFeld) { const [n, name, , max] = ZIELFELDER[falschesFeld]; return falsch(`${name}: Gib eine Zahl zwischen 0 und ${max} ein.`, `#f-${n}`); }
    if (!z.beruf) return falsch('Wähl deinen Beruf aus.', '#f-beruf');
    if (einstellungen.ziele.some((x) => x.ab === z.ab && x.id !== z.id)) return falsch(`Ab ${volltag(z.ab)} gibt es schon ein Ziel. Ändere das vorhandene oder wähl ein anderes Datum.`, '#f-ab');
    if (await speichere(knopf, () => S.speichereZiel(db, z))) zurueck(() => {
      einstellungen.ziele = [...einstellungen.ziele.filter((x) => x.id !== z.id), z].sort((a, b) => b.ab.localeCompare(a.ab));
      if (ort.ansicht === 'start') ort.ansicht = 'tag';
    });
  },
  async vorlieben(knopf) {
    const f = ort.formular, minuten = L.wert(f.kochzeit_min, 600);
    if (minuten === undefined || minuten === 0 || minuten % 1) return falsch('Kochzeit: Gib ganze Minuten zwischen 1 und 600 ein oder lass das Feld leer.', '#f-kochzeit_min');
    const neu = { nicht: f.nicht.trim(), gern: f.gern.trim(), kochzeit_min: minuten };
    if (await speichere(knopf, () => S.speichereVorlieben(db, neu))) zurueck(() => { einstellungen.vorlieben = neu; });
  },
  async aktivitaet(knopf) {
    const f = ort.formular, kcal = L.gramm(f.kcal), a = { id: f.id, name: f.name.trim(), kcal };
    if (!a.name) return falsch('Gib einen Namen ein, zum Beispiel Radfahren.', '#f-name');
    if (!kcal) return falsch('Verbrauch: Gib eine Zahl zwischen 1 und 5000 ein.', '#f-kcal');
    if (await speichere(knopf, () => S.speichereAktivitaet(db, { ...a, tag: ort.tag }))) zurueck(() => { tagesdaten.aktivitaeten.push(a); });
  },
  async feedback(knopf) {
    const feld = $('#fb-text'), fenster = $('#feedback-fenster'), text = feld.value.trim();
    if (!text) {
      fenster.querySelector('.rot').textContent = 'Schreib zuerst, was dir aufgefallen ist.';
      return feld.focus();
    }
    if (!await speichere(knopf, () => S.speichereFeedback(db, { text, ort: `Kalorien-App: ${$('#fb-ort').textContent}` }))) return;
    feld.value = '';
    knopf.innerHTML = `${HAKEN} Gespeichert`;
    knopf.classList.add('fertig');
    setTimeout(() => {
      fenster.close();
      Object.assign(knopf, { textContent: 'Speichern', disabled: false });
      knopf.classList.remove('fertig');
    }, 900);
  },
  nummer() {
    const ean = B.nummer($('#ean').value);
    if (ean) return findeBarcode(ean);
    return falsch('Diese Nummer stimmt nicht. Tipp alle 8 oder 13 Ziffern unter dem Strichcode ab.', '#ean');
  },
  async gericht(knopf) {
    const f = ort.formular, name = f.name.trim(), gewicht_g = L.wert(f.gewicht_g, 5000);
    if (!name) return falsch('Gib einen Namen ein.', '#f-name');
    if (!f.zutaten.length) return falsch('Füge mindestens eine Zutat hinzu.', '[data-tu=zutat]');
    const i = f.zutaten.findIndex((z) => L.gramm(z.menge) == null);
    if (i >= 0) return falsch(`${finde(f.zutaten[i].code).name}: Gib eine Menge zwischen 1 und 5000 Gramm ein.`, `#z-${i}`);
    if (gewicht_g === undefined || gewicht_g === 0) return falsch('Gewicht des fertigen Gerichts: Gib eine Zahl zwischen 1 und 5000 ein oder lass das Feld leer.', '#f-gewicht_g');
    const x = { id: f.id, name, gewicht_g, zutaten: f.zutaten.map((z) => ({ code: z.code, gramm: L.gramm(z.menge) })) };
    const mitArt = { ...x, zutaten: x.zutaten.map((z) => ({ ...z, art: finde(z.code).art ?? 'bls' })) };
    if (await speichere(knopf, () => S.speichereGericht(db, mitArt))) gespeichert('gerichte', x, f.aus);
  },
};
function falsch(text, auswahl) {
  $('form .rot').textContent = text;
  $(auswahl).focus();
}
// Wer beim Eintragen etwas anlegt, findet es danach gleich aufgeklappt.
function gespeichert(liste, neu, aus) {
  zurueck(() => {
    eigenes[liste] = [...eigenes[liste].filter((x) => x.id !== neu.id), neu].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    if (ort.ansicht === 'suche') oeffneInSuche(neu);
    if (aus) ort.gemerkt = { aus, name: neu.name };
  });
}
function oeffneInSuche({ id, name, portion_g }) {
  const zuletzt = eigenes.zuletzt.find((e) => e.code === id)?.gramm;
  Object.assign(ort, { such: name, offen: id, menge: alsText(zuletzt ?? portion_g ?? 100), neueId: crypto.randomUUID() });
}
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!laeuft) FORMULARE[e.target.id](e.submitter ?? e.target.querySelector('.haupt'));
});

// --- Start
function zeigeAnmeldung(text) {
  schalteKameraAus();
  bls = eigenes = einstellungen = tagesdaten = eintraege = ort = null;
  stapel = [];
  document.querySelectorAll('dialog[open]').forEach((fenster) => fenster.close());
  $('#fb-text').value = '';
  $('#app').innerHTML = anmeldung(text);
}
async function starte() {
  try {
    const { data: { session } } = await db.auth.getSession();
    if (!session) return zeigeAnmeldung();
    const { data: athlet, error } = await db.rpc('mein_athlet');
    if (error) throw error;
    if (athlet == null) {
      await db.auth.signOut({ scope: 'local' });
      return zeigeAnmeldung('Dieses Konto hat keinen Zugriff.');
    }
    const [zeilen, geladen, eingestellt] = await Promise.all([ladeBibliothek(), S.ladeEigenes(db), S.ladeEinstellungen(db)]);
    bls = L.bibliothek(zeilen);
    eigenes = geladen;
    einstellungen = eingestellt;
    stapel = [];
    offeneMahlzeiten = new Set();
    if (history.state?.tiefe) history.go(-history.state.tiefe); // Reste von vor dem Neuladen
    ort = { ansicht: einstellungen.ziele.length ? 'tag' : 'start', tag: heute(), ...LEER };
    ort.gestartet = ort.tag;
    await ladeTag();
  } catch (fehler) {
    $('#app').innerHTML = nichtErreichbar(fehler);
  }
}
async function ladeBibliothek() {
  const antwort = await fetch('daten/lebensmittel.json');
  if (!antwort.ok) throw new Error(`Die Lebensmittel fehlen (Fehler ${antwort.status}).`);
  return antwort.json();
}
function schalteKameraWiederEin() {
  if (ort?.ansicht === 'scannen' && !laeuft && !kameraAus && !$('.kamera').hidden && !$('#feedback-fenster').open) schalteKameraEin();
}
document.addEventListener('visibilitychange', () => (document.hidden ? schalteKameraAus() : schalteKameraWiederEin()));
$('#feedback-fenster').addEventListener('close', schalteKameraWiederEin);
// Bleibt die App über Nacht offen, zeigt sie am nächsten Morgen den neuen Tag.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !['tag', 'start'].includes(ort?.ansicht) || laeuft || ort.gestartet === heute()) return;
  ort.gestartet = heute();
  waehleTag(heute());
});
// Auch wer sich in der Kraft-App abmeldet, ist hier abgemeldet: Beide teilen sich die Anmeldung.
db.auth.onAuthStateChange((ereignis) => { if (ereignis === 'SIGNED_OUT' && bls) zeigeAnmeldung('Bitte melde dich neu an.'); });

starte();
