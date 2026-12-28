import test from 'node:test';
import assert from 'node:assert/strict';
import * as Z from '../ziel.js';

const heute = '2026-12-28', person = { kg: 75, jahre: 35, geschlecht: 'männlich' }; // erfunden
const ziel = (art, mehr) => ({ art, ab: '2026-12-01', beruf: 1.4, ...Z.ARTEN[art].werte, kg_je_woche: Z.mitTempo(art) ? Z.startTempo(art, person.kg) : null, ...mehr });
const leer = { laeufe: [], einheiten: [], kraft: [], aktivitaeten: [] };
const tag = (daten, t = heute) => Z.sport({ ...leer, ...daten }, { tag: t, heute, kg: person.kg, kraftMinuten: 60 });
const rechne = (z, einheiten = []) => Z.tagesziel({ ...person, ziel: z, einheiten });
const lauf = (typ, km) => ({ typ, strecke_km: km, status: 'geplant' });
const rund = (wert, soll) => assert.equal(Math.round(wert / 10) * 10, soll);

test('Ruhetag rund 2.420 kcal, Tag mit 8 km rund 3.020 kcal', () => {
  rund(rechne(ziel('halten')).kcal, 2420);
  const mitLauf = rechne(ziel('halten'), tag({ einheiten: [lauf('Easy Run', 8)] })).kcal;
  assert.ok(Math.abs(mitLauf - 3020) < 10, String(mitLauf));
});

test('Grundumsatz: Frauen ohne den Zuschlag für Männer, Alter zählt am Geburtstag weiter', () => {
  assert.equal(Math.round(Z.grundumsatz(60, 30, 'weiblich')), 1337);
  assert.equal(Z.alter('1990-12-29', '2026-12-28'), 35);
  assert.equal(Z.alter('1990-12-29', '2026-12-29'), 36);
});

test('Abnehmen: 0,4 kg pro Woche sind 440 kcal weniger, Eiweiß 2,2 g je kg', () => {
  const z = rechne(ziel('abnehmen'));
  assert.equal(Math.round(z.plus), -440);
  assert.equal(z.eiweiss.toFixed(1), '165.0');
});

test('Muskelaufbau: 0,3 kg pro Woche sind 330 kcal mehr', () => {
  assert.equal(Math.round(rechne(ziel('aufbau')).kcal - rechne(ziel('halten')).kcal), 330);
});

test('Wettkampf: an harten Lauftagen weniger Fett und mehr Kohlenhydrate, an lockeren nicht', () => {
  const hart = rechne(ziel('wettkampf'), tag({ einheiten: [lauf('Intervalle', 10)] })), locker = rechne(ziel('wettkampf'), tag({ einheiten: [lauf('Easy Run', 10)] }));
  assert.equal(hart.kcal, locker.kcal);
  assert.ok(Math.abs((hart.fett * 9) / hart.kcal - 0.25) < 1e-9 && Math.abs((locker.fett * 9) / locker.kcal - 0.3) < 1e-9);
  assert.ok(hart.kohlenhydrate > locker.kohlenhydrate);
});

test('Makros ergeben zusammen die Kalorien', () => {
  const z = rechne(ziel('halten'));
  assert.ok(Math.abs(z.eiweiss * 4 + z.kohlenhydrate * 4 + z.fett * 9 - z.kcal) < 1e-9);
});

test('Untergrenze: nie unter dem Grundumsatz', () => {
  const z = rechne(ziel('abnehmen', { kg_je_woche: 1.3 }));
  assert.equal(z.kcal, z.grund);
  assert.equal(z.angehoben, true);
  assert.equal(rechne(ziel('abnehmen')).angehoben, false);
});

test('Tempo: Startwert nach Gewicht, Warnung über 1 % vom Gewicht in der Woche', () => {
  assert.equal(Z.startTempo('abnehmen', 75), 0.4);
  assert.equal(Z.startTempo('abnehmen', 60), 0.3);
  assert.equal(Z.startTempo('abnehmen', null), 0.4);
  assert.equal(Z.hoechstens(75), 0.7);
  assert.equal(Z.zuSchnell(Z.hoechstens(75), 75), false);
  assert.equal(Z.zuSchnell(0.8, 75), true);
});

test('Krafttraining zählt nach Dauer und Gewicht, 60 Minuten bei 80 kg 200 kcal', () => {
  assert.equal(Z.kraftKcal(60, 80), 200);
  assert.equal(Z.kraftKcal(90, 80), 300);
  assert.equal(Math.round(tag({ kraft: [{ name: 'OK', erledigt: true }] })[0].kcal), 188);
});

test('Neues Ziel gilt ab seinem Datum, alte Tage behalten das alte', () => {
  const ziele = [ziel('halten'), ziel('abnehmen', { ab: '2026-12-20' })];
  assert.equal(Z.zielAm(ziele, '2026-12-19').art, 'halten');
  assert.equal(Z.zielAm(ziele, '2026-12-20').art, 'abnehmen');
  assert.equal(Z.zielAm(ziele, '2026-11-30'), null);
});

test('Sport: Der Lauf ersetzt den Plan, Vergangenes zählt nur, wenn es stattfand', () => {
  const einheiten = [lauf('Easy Run', 8)], laeufe = [{ typ: 'Easy Run', strecke_m: 8511, strecke_gezaehlt_m: null }], kraft = [{ name: 'UK', erledigt: false }, { name: 'OK', erledigt: true }];
  assert.deepEqual(tag({ einheiten, laeufe }).map((e) => e.km), [8.511]);
  assert.deepEqual(tag({ laeufe: [{ typ: 'Test', strecke_m: 5100, strecke_gezaehlt_m: 5000 }] }).map((e) => e.km), [5]);
  assert.equal(tag({ einheiten, kraft }).length, 3);
  assert.deepEqual(tag({ einheiten, kraft }, '2026-12-27').map((e) => e.name), ['OK']);
  assert.deepEqual(tag({ einheiten: [{ ...lauf('Easy Run', 8), status: 'ausgefallen' }] }), []);
});

test('Ohne Laufplan zählen Aktivitäten von Hand', () => {
  const einheiten = tag({ aktivitaeten: [{ id: 'a', name: 'Radfahren', kcal: 400 }] });
  assert.equal(Math.round(rechne(ziel('halten'), einheiten).kcal - rechne(ziel('halten')).kcal), 400);
});

test('Gewicht: Schnitt der sieben Tage, sonst der letzte Wert', () => {
  const werte = [{ datum: '2026-12-28', gewicht_kg: 84 }, { datum: '2026-12-27', gewicht_kg: 85 }, { datum: '2026-12-07', gewicht_kg: 90 }];
  assert.equal(Z.gewicht(werte, '2026-12-22'), 84.5);
  assert.equal(Z.gewicht(werte.slice(2), '2026-12-22'), 90);
  assert.equal(Z.gewicht([], '2026-12-22'), null);
});

test('Fehlende Angaben werden genannt', () => {
  assert.deepEqual(Z.fehlend({ kg: 80, athlet: { geburtsdatum: '1990-01-01', geschlecht: 'weiblich' } }), []);
  assert.equal(Z.fehlend({ kg: null, athlet: { geburtsdatum: null, geschlecht: null } }).length, 3);
});
