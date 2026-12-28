import test from 'node:test';
import assert from 'node:assert/strict';
import { ausProdukt, nummer } from '../barcode.js';
import { ausMakros } from '../rechnen.js';

test('Barcode: gültig sind EAN 13, EAN 8 und UPC, die Prüfziffer muss stimmen', () => {
  assert.equal(nummer('3017620422003'), '3017620422003');
  assert.equal(nummer(' 4008 4107 '), '40084107');
  assert.equal(nummer('036000291452'), '0036000291452');
  assert.equal(nummer('3017620422004'), null);
  assert.equal(nummer('12345'), null);
  assert.equal(nummer('abc'), null);
});

test('Produkt: deutscher Name mit Marke, Werte je 100 g, Fehlendes bleibt leer', () => {
  const p = ausProdukt({ product_name: 'Amandes', product_name_de: 'Mandeln', brands: 'Alesto, Lidl', serving_quantity: '30', serving_quantity_unit: 'g',
    nutriments: { 'energy-kcal_100g': 621, proteins_100g: 24.5, carbohydrates_100g: 4.8, fat_100g: '53.3' } });
  assert.deepEqual(p, { name: 'Mandeln, Alesto', kcal: 621, eiweiss: 24.5, kohlenhydrate: 4.8, fett: 53.3, ballaststoffe: null, portion_g: 30 });
});

test('Produkt: Marke steht nicht doppelt, Kilojoule werden umgerechnet, auch ohne Werte kein Absturz', () => {
  assert.equal(ausProdukt({ product_name: 'Nutella', brands: 'Ferrero, Nutella', nutriments: { energy_100g: 2252 } }).name, 'Nutella');
  assert.equal(ausProdukt({ product_name: 'x', nutriments: { energy_100g: 2252 } }).kcal, 538.24);
  assert.deepEqual(ausProdukt({}), { name: '', kcal: null, eiweiss: null, kohlenhydrate: null, fett: null, ballaststoffe: null, portion_g: null });
});

test('Unplausible Kalorien fallen auf, übliche Rundung nicht', () => {
  const nutella = { kcal: 539, eiweiss: 6.3, kohlenhydrate: 57.5, fett: 30.9, ballaststoffe: null };
  assert.equal(ausMakros(nutella), null);
  assert.equal(Math.round(ausMakros({ ...nutella, kcal: 2252 })), 533); // Kilojoule statt Kalorien
  assert.equal(ausMakros({ ...nutella, kcal: 2252, fett: null }), null); // ohne Fett lässt sich nichts sagen
  assert.equal(ausMakros({ kcal: 1, eiweiss: 0, kohlenhydrate: 0, fett: 0, ballaststoffe: 0 }), null);
});
