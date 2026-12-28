// Bildschirm und Bedienung. Jede Ansicht ist eine Funktion, die HTML liefert. Knöpfe tragen data-tu="Name der Aktion".
import * as L from './lebensmittel.js';
import { ADRESSE, SCHLUESSEL } from './einstellungen.js';

const TREFFER = 40; // so viele Treffer stehen höchstens da
const MAKROS = [['eiweiss', 'Eiweiß'], ['kohlenhydrate', 'Kohlenhydrate'], ['fett', 'Fett']];

const db = window.supabase.createClient(ADRESSE, SCHLUESSEL);
let liste = null; // Bibliothek, null solange niemand angemeldet ist
let offen = null; // Code des aufgeklappten Lebensmittels
let menge = '100'; // Eingabe im Feld Gramm

// --- Kleine Helfer
const $ = (auswahl) => document.querySelector(auswahl);
const h = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
const zahl = (wert, stellen) => (wert == null ? 'fehlt' : wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen }));
const inGramm = (wert) => (wert == null ? 'fehlt' : `${zahl(wert, 1)} g`);
const seite = (kopf, inhalt) => `<header><div class="w">${kopf}</div></header><main class="w">${inhalt}</main>`;
const klartext = (fehler) => (/fetch|network/i.test(fehler.message) ? 'Keine Verbindung. Prüf dein Internet und versuch es noch einmal.' : fehler.message);
const PFEIL = '<svg class="pfeil" width="12" height="18" viewBox="0 0 12 18" aria-hidden="true"><path d="M2 2l7 7-7 7"/></svg>';

// --- Ansichten
const anmeldung = (text = '') => seite('<h1>Kalorien</h1><p>Melde dich mit dem Konto der Kraft-App an</p>', `<form id="anmeldung">
  <label>E-Mail<input id="a-mail" type="email" autocomplete="username" required></label>
  <label>Passwort<input id="a-passwort" type="password" autocomplete="current-password" required></label>
  <p id="formfehler" class="rot" role="alert">${h(text)}</p><button class="haupt breit">Anmelden</button></form>`);

const bibliothek = () => seite('<div class="reihe"><h1>Lebensmittel</h1><button data-tu="abmelden">Abmelden</button></div>',
  `<input id="suche" type="search" enterkeyhint="search" autocomplete="off" placeholder="Zum Beispiel Haferflocken" aria-label="Lebensmittel suchen">
  <div id="treffer"></div>
  <footer>Nährwerte: Max Rubner-Institut (2025), <a href="https://doi.org/10.25826/Data20251217-134202-0">Bundeslebensmittelschlüssel, Version 4.0</a>, Lizenz <a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>. Auswahl der Werte und Suche stammen von dieser App.</footer>`);

const nichtErreichbar = (fehler) => seite('<h1>Kalorien</h1>', `<div class="leer"><h2>Die App ist gerade nicht erreichbar</h2><p>${h(klartext(fehler))}</p></div>
  <button class="haupt breit" data-tu="neuLaden">Noch einmal versuchen</button>`);

// Anteile der drei Makros an den Kalorien als Balken, darunter die Zahlen
function makros(werte) {
  const anteil = { eiweiss: (werte.eiweiss ?? 0) * 4, kohlenhydrate: (werte.kohlenhydrate ?? 0) * 4, fett: (werte.fett ?? 0) * 9 };
  return `<div class="balken" aria-hidden="true">${MAKROS.map(([n]) => `<i class="${n}" style="flex-grow:${anteil[n]}"></i>`).join('')}</div>
    <dl>${MAKROS.map(([n, name]) => `<div><dt><i class="${n}"></i>${name}</dt><dd>${inGramm(werte[n])}</dd></div>`).join('')}</dl>`;
}
function ergebnis(l) {
  const g = L.gramm(menge);
  if (g == null) return '<p class="rot" role="alert">Gib eine Menge zwischen 1 und 5000 Gramm ein, zum Beispiel 80.</p>';
  const werte = L.fuerGramm(l, g);
  return `<p class="kcal"><strong>${zahl(werte.kcal, 0)}</strong> kcal</p>${makros(werte)}<p class="s">Ballaststoffe ${inGramm(werte.ballaststoffe)}</p>`;
}
const zeile = (l) => `<section class="${offen === l.code ? 'offen' : ''}"><button class="zeile" data-tu="klappe" data-code="${l.code}" aria-expanded="${offen === l.code}">
  <span>${h(l.name)}</span><span class="je"><b>${zahl(l.kcal, 0)}</b> kcal</span>${PFEIL}</button>
  ${offen === l.code ? `<div class="einzeln"><label>Menge in Gramm<input id="menge" inputmode="decimal" autocomplete="off" value="${h(menge)}"></label><div id="ergebnis">${ergebnis(l)}</div></div>` : ''}</section>`;

function zeigeTreffer() {
  const text = $('#suche').value, treffer = L.suche(liste, text);
  $('#treffer').innerHTML = !text.trim()
    ? `<div class="leer"><h2>Such ein Lebensmittel</h2><p>${liste.length.toLocaleString('de-DE')} Grundlebensmittel und Gerichte stehen bereit.</p></div>`
    : !treffer.length
      ? '<div class="leer"><h2>Nichts gefunden</h2><p>Versuch ein allgemeineres Wort, zum Beispiel „Käse“ statt der Marke.</p></div>'
      : `<p class="s je100">Kalorien je 100 g</p>${treffer.slice(0, TREFFER).map(zeile).join('')}
        ${treffer.length > TREFFER ? `<p class="s mehr">${TREFFER} von ${treffer.length} Treffern. Ein weiteres Wort grenzt die Suche ein, zum Beispiel „roh“ oder „gekocht“.</p>` : ''}`;
}

// --- Aktionen
const AKTIONEN = {
  neuLaden: () => starte(),
  async abmelden() {
    await db.auth.signOut({ scope: 'local' });
    zeigeAnmeldung();
  },
  klappe({ code }) {
    offen = offen === code ? null : code;
    menge = '100';
    zeigeTreffer();
    if (offen) $('#menge').select();
    else $(`[data-code="${code}"]`).focus();
  },
};
document.addEventListener('click', (e) => {
  const knopf = e.target.closest('[data-tu]');
  if (knopf && !knopf.disabled) AKTIONEN[knopf.dataset.tu](knopf.dataset);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'suche') { offen = null; zeigeTreffer(); }
  if (e.target.id === 'menge') {
    menge = e.target.value;
    $('#ergebnis').innerHTML = ergebnis(liste.find((l) => l.code === offen));
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const knopf = e.submitter;
  knopf.disabled = true;
  knopf.textContent = 'Meldet an …';
  $('#formfehler').textContent = '';
  const { error } = await db.auth.signInWithPassword({ email: $('#a-mail').value.trim(), password: $('#a-passwort').value });
  if (!error) return starte();
  knopf.disabled = false;
  knopf.textContent = 'Anmelden';
  $('#formfehler').textContent = error.code === 'invalid_credentials' ? 'E-Mail oder Passwort stimmt nicht.' : klartext(error);
});

// --- Start
function zeigeAnmeldung(text) {
  liste = offen = null;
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
    const antwort = await fetch('daten/lebensmittel.json');
    if (!antwort.ok) throw new Error(`Die Lebensmittel fehlen (Fehler ${antwort.status}).`);
    liste = L.bibliothek(await antwort.json());
    $('#app').innerHTML = bibliothek();
    zeigeTreffer();
  } catch (fehler) {
    $('#app').innerHTML = nichtErreichbar(fehler);
  }
}
// Auch wer sich in der Kraft-App abmeldet, ist hier abgemeldet: Beide teilen sich die Anmeldung.
db.auth.onAuthStateChange((ereignis) => { if (ereignis === 'SIGNED_OUT' && liste) zeigeAnmeldung('Bitte melde dich neu an.'); });

starte();
