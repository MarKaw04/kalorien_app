import test from 'node:test';
import assert from 'node:assert/strict';
import { fuerGramm, wert } from '../lebensmittel.js';
import { je100, jeHundert, summe } from '../rechnen.js';

const reis = { name: 'Reis', kcal: 350, eiweiss: 8, kohlenhydrate: 77, fett: 0.6, ballaststoffe: 2.5 };
const huhn = { name: 'Huhn', kcal: 110, eiweiss: 22, kohlenhydrate: 0, fett: 2.4, ballaststoffe: 0 };
const riegel = { name: 'Riegel', kcal: 430, eiweiss: 8, kohlenhydrate: 58, fett: null, ballaststoffe: null };
const nah = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`);

test('Gericht: 400 g von 1.200 g sind genau ein Drittel der Zutaten', () => {
  const zutaten = [{ ...reis, gramm: 250 }, { ...huhn, gramm: 500 }];
  const portion = fuerGramm(je100(zutaten, 1200), 400);
  nah(portion.kcal, (350 * 2.5 + 110 * 5) / 3);
  nah(portion.eiweiss, (8 * 2.5 + 22 * 5) / 3);
});

test('Gericht ohne fertiges Gewicht: Es zählt die Summe der Zutaten', () => {
  const zutaten = [{ ...reis, gramm: 250 }, { ...huhn, gramm: 500 }];
  nah(fuerGramm(je100(zutaten, null), 750).kcal, 350 * 2.5 + 110 * 5);
});

test('Gericht: Fehlt bei einer Zutat ein Wert, fehlt er auch im Gericht', () => {
  const gericht = je100([{ ...reis, gramm: 100 }, { ...riegel, gramm: 50 }], null);
  assert.equal(gericht.fett, null);
  assert.ok(gericht.kcal > 0);
});

test('Tag: Summe wie von Hand, fehlende Angaben werden genannt statt als 0 versteckt', () => {
  const { werte, fehlt } = summe([{ name: 'Reis', ...fuerGramm(reis, 80) }, { name: 'Riegel', ...fuerGramm(riegel, 50) }]);
  nah(werte.kcal, 280 + 215);
  nah(werte.fett, 0.48);
  assert.deepEqual(fehlt.fett, ['Riegel']);
  assert.deepEqual(fehlt.kcal, []);
});

test('Eintrag ändern: 80 g auf 100 g rechnet mit den Werten des Eintrags', () => {
  const eintrag = { gramm: 80, ...fuerGramm(riegel, 80) };
  nah(fuerGramm(jeHundert(eintrag), 100).kcal, 430);
  assert.equal(jeHundert(eintrag).fett, null);
});

test('Feld auf der Packung: leer heißt fehlend, 0 bleibt 0, Unsinn ist ungültig', () => {
  assert.equal(wert(' ', 100), null);
  assert.equal(wert('0', 100), 0);
  assert.equal(wert('0,0', 100), 0);
  assert.equal(wert('10,5', 100), 10.5);
  assert.equal(wert('101', 100), undefined);
  assert.equal(wert('-3', 100), undefined);
});
