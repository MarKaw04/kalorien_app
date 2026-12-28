import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bibliothek, fuerGramm, gramm, suche } from '../lebensmittel.js';

const liste = bibliothek(JSON.parse(readFileSync(new URL('../daten/lebensmittel.json', import.meta.url))));
const erster = (text) => suche(liste, text)[0]?.name;

test('Die Bibliothek enthält alle 7.140 Einträge mit eindeutigem Code und Namen', () => {
  assert.equal(liste.length, 7140);
  assert.equal(new Set(liste.map((l) => l.code)).size, 7140);
  assert.ok(liste.every((l) => l.name && Number.isFinite(l.kcal)));
});

test('Haferflocken: gefunden und auf 80 g umgerechnet', () => {
  const [hafer] = suche(liste, 'Haferflocken');
  assert.equal(hafer.name, 'Hafer Flocken');
  const werte = fuerGramm(hafer, 80);
  // Original je 100 g: 348 kcal, 13,22 g Eiweiß, 53,3 g Kohlenhydrate, 6,65 g Fett, 10,983 g Ballaststoffe
  const soll = { kcal: 278.4, eiweiss: 10.576, kohlenhydrate: 42.64, fett: 5.32, ballaststoffe: 8.7864 };
  for (const [name, wert] of Object.entries(soll)) assert.ok(Math.abs(werte[name] - wert) < 1e-9, name);
});

test('Ein fehlender Wert bleibt fehlend, Spuren zählen als 0', () => {
  const sirup = liste.find((l) => l.name === 'Ahornsirup');
  assert.equal(sirup.ballaststoffe, null);
  assert.equal(fuerGramm(sirup, 50).ballaststoffe, null);
  assert.ok(liste.some((l) => l.eiweiss === 0));
});

test('Suche: Alltagswörter, Mehrzahl und Umlaute führen zum Grundlebensmittel', () => {
  assert.equal(erster('ei'), 'Hühnerei roh');
  assert.equal(erster('Brokkoli'), 'Broccoli roh');
  assert.equal(erster('Tomaten'), 'Tomate roh');
  assert.equal(erster('äpfel'), 'Apfel roh');
  assert.equal(erster('Möhren'), 'Karotte/Möhre, roh');
  assert.match(erster('Brot'), /brot$/);
  assert.match(erster('Magerquark'), /^Speisequark Magerstufe/);
  assert.match(erster('Hähnchenbrust'), /^Hähnchen Brust/);
  assert.match(erster('Nudeln gekocht'), /^Teigwaren.*gekocht/);
});

test('Suche: Alle Wörter müssen passen, einzelne Lebensmittel stehen vor Gerichten', () => {
  assert.ok(suche(liste, 'milch 1,5').every((l) => /1,5/.test(l.name)));
  assert.deepEqual(suche(liste, 'milch 1.5'), suche(liste, 'milch 1,5'));
  assert.doesNotMatch(suche(liste, 'Kartoffeln')[0].code, /^[XY]/);
  assert.deepEqual(suche(liste, '  '), []);
  assert.deepEqual(suche(liste, 'xyzzy'), []);
});

test('Gramm: Komma und Punkt gehen, Unsinn nicht', () => {
  assert.equal(gramm('80'), 80);
  assert.equal(gramm(' 80,5 '), 80.5);
  assert.equal(gramm('80.5'), 80.5);
  for (const text of ['', '0', '-5', 'abc', '80g', '5001', '1e3']) assert.equal(gramm(text), null, text);
});
