// Barcode: Nummer prüfen, bei Open Food Facts nachschlagen und mit der Kamera lesen.
const ADRESSE = 'https://world.openfoodfacts.org/api/v2/product/';
const FELDER = 'product_name,product_name_de,brands,serving_quantity,serving_quantity_unit,nutriments';
const WARTEZEIT = 15000;

// Liest eine EAN mit 8 oder 13 Ziffern oder eine UPC mit 12. null, wenn die Prüfziffer nicht stimmt.
export function nummer(text) {
  const ziffern = text.replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12,13})$/.test(ziffern)) return null;
  const summe = [...ziffern].reverse().reduce((s, z, i) => s + z * (i % 2 ? 3 : 1), 0);
  if (summe % 10) return null;
  return ziffern.length === 12 ? `0${ziffern}` : ziffern;
}

const zahl = (wert) => (wert == null || wert === '' || !Number.isFinite(+wert) ? null : Math.round(wert * 100) / 100);

// Antwort von Open Food Facts als eigenes Lebensmittel. Was dort fehlt, bleibt null.
export function ausProdukt({ product_name_de: deutsch, product_name: name, brands, serving_quantity, serving_quantity_unit, nutriments: n = {} }) {
  const titel = (deutsch || name || '').trim(), marken = (brands ?? '').split(',').map((m) => m.trim()).filter(Boolean);
  const bekannt = marken.some((m) => titel.toLowerCase().includes(m.toLowerCase()));
  return {
    name: titel && marken.length && !bekannt ? `${titel}, ${marken[0]}` : titel || marken[0] || '',
    kcal: zahl(n['energy-kcal_100g'] ?? (n.energy_100g == null ? null : n.energy_100g / 4.184)),
    eiweiss: zahl(n.proteins_100g),
    kohlenhydrate: zahl(n.carbohydrates_100g),
    fett: zahl(n.fat_100g),
    ballaststoffe: zahl(n.fiber_100g),
    portion_g: ['g', 'ml', undefined].includes(serving_quantity_unit) ? zahl(serving_quantity) || null : null,
  };
}

// null, wenn das Produkt dort nicht steht. Gesendet wird nur der Barcode.
export async function schlageNach(ean) {
  const antwort = await fetch(`${ADRESSE}${ean}.json?fields=${FELDER}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(WARTEZEIT) });
  if (antwort.status === 404) return null;
  if (antwort.status === 429) throw new Error('Open Food Facts nimmt gerade keine Abfragen mehr an. Warte eine Minute und versuch es noch einmal.');
  if (!antwort.ok) throw new Error(`Open Food Facts antwortet nicht (Fehler ${antwort.status}). Versuch es später noch einmal.`);
  const { status, product } = await antwort.json();
  return status && product ? ausProdukt(product) : null;
}

// Zeigt das Kamerabild und meldet die erste gültige Nummer. Liefert eine Funktion, die die Kamera ausschaltet.
export async function scanne(video, gefunden) {
  const formate = window.BarcodeDetector ? await BarcodeDetector.getSupportedFormats() : [];
  if (!formate.includes('ean_13') || !navigator.mediaDevices) throw new Error('Dieser Browser kann keine Barcodes lesen. Nimm Chrome auf Android oder tipp die Nummer ein.');
  const leser = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'].filter((f) => formate.includes(f)) });
  let bild;
  try {
    bild = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
  } catch (fehler) {
    throw new Error(fehler.name === 'NotAllowedError'
      ? 'Die App darf die Kamera nicht benutzen. Erlaub es in Chrome über das Symbol links neben der Adresse oder in den App-Infos des Handys. Oder tipp die Nummer ein.'
      : 'Die Kamera lässt sich nicht öffnen. Schließ andere Apps, die sie benutzen, oder tipp die Nummer ein.');
  }
  let an = true;
  const aus = () => { an = false; bild.getTracks().forEach((spur) => spur.stop()); };
  video.srcObject = bild;
  const lies = async () => {
    if (!an) return;
    const codes = await leser.detect(video).catch(() => []); // solange noch kein Bild da ist
    const ean = codes.map((c) => nummer(c.rawValue)).find(Boolean);
    if (!an) return;
    if (ean) { aus(); gefunden(ean); } else setTimeout(lies, 150);
  };
  video.play().then(lies, () => {});
  return aus;
}
