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

// Feedback beider Apps liegt in der Tabelle der Kraft-App.
export const speichereFeedback = (db, feedback) => hole(db.from('kraft_feedback').insert(feedback));

// --- Tagesziel
const ZIEL = 'id,ab,art,beruf,kraft_minuten,kg_je_woche,eiweiss_je_kg,fett_prozent,fett_prozent_hart';
export async function ladeEinstellungen(db) {
  const [athlet, ziele, vorlieben] = await Promise.all([
    hole(db.from('athleten').select('geburtsdatum,geschlecht').limit(1)),
    hole(db.from('essen_ziele').select(ZIEL).order('ab', { ascending: false })),
    hole(db.from('essen_vorlieben').select('nicht,gern,kochzeit_min').limit(1)),
  ]);
  return { athlet: athlet[0] ?? null, ziele, vorlieben: vorlieben[0] ?? { nicht: '', gern: '', kochzeit_min: null } };
}
// Alles, was an einem Tag in das Ziel eingeht. Das Gewicht reicht höchstens bis heute.
export async function ladeSport(db, tag, { morgen, bisHeute }) {
  const [laeufe, einheiten, kraft, aktivitaeten, messungen] = await Promise.all([
    hole(db.from('laeufe').select('typ,strecke_m,strecke_gezaehlt_m').gte('beginn', tag).lt('beginn', morgen)),
    hole(db.from('einheiten').select('typ,strecke_km,status').eq('datum', tag)),
    hole(db.from('kraft_trainings').select('name,erledigt').eq('datum', tag)),
    hole(db.from('essen_sport').select('id,name,kcal').eq('tag', tag).order('name')),
    hole(db.from('gewicht').select('datum,gewicht_kg').lte('datum', bisHeute).order('datum', { ascending: false }).limit(7)),
  ]);
  return { laeufe, einheiten, kraft, aktivitaeten, messungen };
}
// Alle Messungen ab einem Tag, für den Gewichtsverlauf
export const ladeGewicht = (db, ab, bis) => hole(db.from('gewicht').select('datum,gewicht_kg').gte('datum', ab).lte('datum', bis).order('datum', { ascending: false }));
export const speichereZiel = (db, ziel) => hole(db.from('essen_ziele').upsert(ziel));
export const loescheZiel = (db, id) => hole(db.from('essen_ziele').delete().eq('id', id));
export const speichereVorlieben = (db, vorlieben) => hole(db.from('essen_vorlieben').upsert(vorlieben));
export const speichereAktivitaet = (db, aktivitaet) => hole(db.from('essen_sport').upsert(aktivitaet));
export const loescheAktivitaet = (db, id) => hole(db.from('essen_sport').delete().eq('id', id));
