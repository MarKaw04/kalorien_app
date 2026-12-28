import test from 'node:test';
import assert from 'node:assert/strict';
import { messungenAb, nummer, tagBei, tagVon, verlauf, zeichne } from '../verlauf.js';

// Alle Personen und Werte sind erfunden.
const ziel = (ab, art, kg_je_woche = null) => ({ ab, art, kg_je_woche });
const abnehmen = ziel('2026-12-01', 'abnehmen', 0.7); // 0,1 kg am Tag
const reihe = (von, bis, kg) => Array.from({ length: nummer(bis) - nummer(von) + 1 }, (_, i) => ({ datum: tagVon(nummer(von) + i), gewicht_kg: kg }));
const am = (v, tag) => { const kg = v.erwartet(nummer(tag)); return kg == null ? null : Math.round(kg * 100) / 100; };

test('Die Linie beginnt beim Schnitt der sieben Tage vor dem Ziel', () => {
  const messungen = [...reihe('2026-11-20', '2026-11-23', 90), ...reihe('2026-11-24', '2026-11-29', 80), { datum: '2026-11-30', gewicht_kg: 87 }, { datum: '2026-12-01', gewicht_kg: 60 }];
  const v = verlauf({ ziele: [abnehmen], messungen, heute: '2026-12-15' });
  assert.equal(am(v, '2026-12-01'), 81);
  assert.equal(am(v, '2026-11-30'), null);
});

test('Steigung: abnehmen sinkt, aufbauen steigt, halten und Wettkampf bleiben gleich', () => {
  const nach2Wochen = (z) => am(verlauf({ ziele: [z], messungen: reihe('2026-11-24', '2026-11-30', 80), heute: '2026-12-15' }), '2026-12-15');
  assert.equal(nach2Wochen(abnehmen), 78.6);
  assert.equal(nach2Wochen(ziel('2026-12-01', 'aufbau', 0.35)), 80.7);
  assert.equal(nach2Wochen(ziel('2026-12-01', 'halten')), 80);
  assert.equal(nach2Wochen(ziel('2026-12-01', 'wettkampf')), 80);
});

test('Ein neues Ziel beginnt ein neues Stück beim gemessenen Schnitt', () => {
  const messungen = [...reihe('2026-11-24', '2026-11-30', 80), ...reihe('2026-12-08', '2026-12-14', 79.5)];
  const v = verlauf({ ziele: [ziel('2026-12-15', 'halten'), abnehmen], messungen, heute: '2026-12-20' });
  assert.equal(am(v, '2026-12-14'), 78.7);
  assert.equal(am(v, '2026-12-15'), 79.5);
  assert.equal(am(v, '2026-12-20'), 79.5);
  assert.equal(v.linien.length, 2);
});

test('Ein kommendes Ziel setzt die Linie dort fort, wo sie dann steht', () => {
  const v = verlauf({ ziele: [ziel('2026-12-21', 'halten'), abnehmen], messungen: reihe('2026-11-24', '2026-12-10', 80), heute: '2026-12-11' });
  assert.equal(am(v, '2026-12-21'), 78);
  assert.equal(am(v, '2027-01-08'), 78);
});

test('Zeitraum: zwei Wochen vor dem Ziel bis vier Wochen nach heute, geladen wird auch die Woche vor dem Ziel davor', () => {
  const v = verlauf({ ziele: [abnehmen], messungen: [], heute: '2026-12-15' });
  assert.deepEqual([tagVon(v.von), tagVon(v.bis)], ['2026-11-17', '2027-01-12']);
  assert.equal(messungenAb([abnehmen], '2026-12-15'), '2026-11-10');
  assert.equal(messungenAb([abnehmen, ziel('2026-10-01', 'halten')], '2026-12-15'), '2026-09-24');
  assert.equal(messungenAb([], '2026-12-15'), '2026-11-10');
});

test('Vergleich mit dem Schnitt der letzten sieben Tage, Abstand passt zu den gerundeten Werten', () => {
  const v = verlauf({ ziele: [abnehmen], messungen: [...reihe('2026-11-24', '2026-11-30', 80), ...reihe('2026-12-09', '2026-12-15', 78.94)], heute: '2026-12-15' });
  assert.deepEqual(v.vergleich, { erwartet: 78.6, gemessen: 78.9, abstand: 0.3 });
});

test('Fehlende Messungen: kein Vergleich, kein erfundener Wert, die letzte Messung ist bekannt', () => {
  const v = verlauf({ ziele: [abnehmen], messungen: reihe('2026-11-24', '2026-12-05', 80), heute: '2026-12-15' });
  assert.equal(v.vergleich, null);
  assert.equal(v.schnitt(nummer('2026-12-15')), null);
  assert.equal(tagVon(v.letzte.n), '2026-12-05');
});

test('Ohne Messung vor dem Ziel beginnt die Linie bei der ersten danach, ganz ohne Messung gibt es keine', () => {
  const v = verlauf({ ziele: [abnehmen], messungen: reihe('2026-12-04', '2026-12-04', 80), heute: '2026-12-15' });
  assert.equal(am(v, '2026-12-03'), null);
  assert.equal(am(v, '2026-12-05'), 79.9);
  assert.deepEqual(verlauf({ ziele: [abnehmen], messungen: [], heute: '2026-12-15' }).linien, []);
});

test('Die Grafik bricht die Linie in einer Lücke von mehr als einer Woche ab', () => {
  const linien = (messungen) => zeichne(verlauf({ ziele: [abnehmen], messungen, heute: '2026-12-15' }), 300, '').match(/class="schnitt"/g).length;
  assert.equal(linien([...reihe('2026-11-24', '2026-11-30', 80), ...reihe('2026-12-06', '2026-12-15', 79)]), 1);
  assert.equal(linien([...reihe('2026-11-24', '2026-11-30', 80), ...reihe('2026-12-09', '2026-12-15', 79)]), 2);
});

test('Ablesen trifft den Tag und bleibt in der Grafik', () => {
  const v = verlauf({ ziele: [abnehmen], messungen: [], heute: '2026-12-15' });
  assert.equal(tagBei(v, -50, 300).n, v.von);
  assert.equal(tagBei(v, 999, 300).n, v.bis);
  assert.equal(tagBei(v, tagBei(v, 150, 300).x, 300).n, tagBei(v, 150, 300).n);
});
