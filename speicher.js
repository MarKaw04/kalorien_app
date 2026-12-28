// Lesen und Schreiben in Supabase. Neue Zeilen bekommen ihre id schon in der App: Reißt die Verbindung ab und man
// speichert noch einmal, entsteht dieselbe Zeile statt einer zweiten.
import { NAEHRWERTE } from './lebensmittel.js';

const WERTE = NAEHRWERTE.join(',');
const HERKUNFT = 'bls,lebensmittel_id,gericht_id';
const JUENGSTE = 200; // aus so vielen Einträgen entsteht „Zuletzt gegessen“

// Woher ein Lebensmittel kommt: art ist bls, lebensmittel oder gericht
const verweis = ({ art, code }) => ({ bls: art === 'bls' ? code : null, lebensmittel_id: art === 'lebensmittel' ? code : null });
const codeVon = (z) => z.bls ?? z.lebensmittel_id ?? z.gericht_id ?? null;

async function hole(anfrage) {
  const { data, error } = await anfrage;
  if (error) throw error;
  return data;
}

const ausEintrag = ({ bls, lebensmittel_id, gericht_id, ...e }) => ({ ...e, code: codeVon({ bls, lebensmittel_id, gericht_id }) });

export async function ladeEigenes(db) {
  const [lebensmittel, gerichte, juengste] = await Promise.all([
    hole(db.from('essen_lebensmittel').select(`id,name,${WERTE},portion_g,barcode`).order('name')),
    hole(db.from('essen_gerichte').select('id,name,gewicht_g,essen_zutaten(reihenfolge,bls,lebensmittel_id,gramm)').order('name')),
    hole(db.from('essen_eintraege').select(`gramm,${HERKUNFT}`).order('angelegt', { ascending: false }).limit(JUENGSTE)),
  ]);
  return {
    lebensmittel,
    gerichte: gerichte.map(({ essen_zutaten: zutaten, ...g }) => ({ ...g,
      zutaten: zutaten.sort((a, b) => a.reihenfolge - b.reihenfolge).map((z) => ({ code: codeVon(z), gramm: z.gramm })) })),
    zuletzt: juengste.map((e) => ({ code: codeVon(e), gramm: e.gramm })).filter((e) => e.code),
  };
}
export const ladeTag = async (db, tag) =>
  (await hole(db.from('essen_eintraege').select(`id,tag,mahlzeit,name,gramm,${WERTE},${HERKUNFT}`).eq('tag', tag).order('angelegt'))).map(ausEintrag);

export const trageEin = (db, { code, art, ...e }) =>
  hole(db.from('essen_eintraege').upsert({ ...e, ...verweis({ art, code }), gericht_id: art === 'gericht' ? code : null }));
export const aendereEintrag = (db, id, neu) => hole(db.from('essen_eintraege').update(neu).eq('id', id));
export const loescheEintrag = (db, id) => hole(db.from('essen_eintraege').delete().eq('id', id));

export const speichereLebensmittel = (db, lebensmittel) => hole(db.from('essen_lebensmittel').upsert(lebensmittel));
export const loescheLebensmittel = (db, id) => hole(db.from('essen_lebensmittel').delete().eq('id', id));

// zutaten: [{ art, code, gramm }]
export const speichereGericht = (db, { id, name, gewicht_g, zutaten }) => hole(db.rpc('essen_gericht_speichern', {
  g_id: id, g_name: name, g_gewicht: gewicht_g, g_zutaten: zutaten.map((z) => ({ ...verweis(z), gramm: z.gramm })) }));
export const loescheGericht = (db, id) => hole(db.from('essen_gerichte').delete().eq('id', id));
