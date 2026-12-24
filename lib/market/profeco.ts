/**
 * Precios de «Quién es Quién en los Precios» (PROFECO, CC BY 4.0): de cada
 * renglón saca la cadena, el contenido y si es de lo que se busca. Puro.
 */
import type { Good } from './goods';
import type { Offer, StoreId } from './types';

/** Lo que se usa de cada renglón de `/api/precios`. */
export interface ProfecoRow {
  /** «FRIJOL, VERDE VALLE, BOLSA 900 GR. NEGRO». */
  producto: string;
  precio: number | string;
  fecha_observacion: string;
  cadena_comercial: string;
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// La Central de Abasto queda fuera: vende casi al mayoreo, 21 % más barato que un
// mercado público por lo mismo, y haría ver el mercado de la persona mejor de lo que es.
const CHAINS: [RegExp, StoreId][] = [
  [/^(bodega )?aurrera/, 'aurrera'],
  [/^wal-?mart/, 'walmart'],
  [/soriana/, 'soriana'],
  [/chedraui/, 'chedraui'],
  [/^sam'?s/, 'sams'],
  [/^(mercado|tianguis)/, 'mercado'],
];
const storeOf = (chain: string): StoreId | null =>
  CHAINS.find(([pattern]) => pattern.test(plain(chain)))?.[1] ?? null;

/** Un mililitro de aceite pesa menos que uno de leche. */
const density = (good: Good) => (good.id.startsWith('aceite') ? 0.92 : 1);

const SIZE = /(\d+(?:\.\d+)?) ?(kgs?|grs?|lts?|mls?|kilos?|litros?)\b/;
/** «Bolsa 1 Kg.» es un paquete; «1 Kg. Granel» o «S/M, 1 Kg. Filete» se pide por peso. */
const PACKED =
  /\b(bolsa|caja|paquete|bote|lata|frasco|botella|envase|vaso|sobre|charola|malla|saco|canastilla|barra)\b/;
const isLoose = (text: string) =>
  /\bgranel\b/.test(text) || (/^[^,]*, s\/m,/.test(text) && !PACKED.test(text));

/** Gramos que trae y si es a granel; null si el renglón no lo deja claro. */
export function contentOf(good: Good, text: string): { grams: number; loose: boolean } | null {
  // «2 pack» no dice si el peso es de uno o de los dos.
  if (/\bpack\b/.test(text)) return null;
  const pieces = /(?:c\/|\bcon )(\d+)\b/.exec(text);
  if (pieces && good.piece) return { grams: Number(pieces[1]) * good.piece.grams, loose: false };
  if (/\b(pieza|pza|manojo)\b/.test(text) && good.piece) {
    return { grams: good.piece.grams, loose: false };
  }
  const size = SIZE.exec(text);
  if (!size) return null;
  const big = /^[kl]/.test(size[2]);
  const liquid = /^[lm]/.test(size[2]);
  const grams = Number(size[1]) * (big ? 1000 : 1) * (liquid ? density(good) : 1);
  return { grams, loose: isLoose(text) };
}

/** «VERDE VALLE» → «Verde Valle». */
const proper = (text: string) =>
  text
    .toLowerCase()
    .replace(/(^|[\s(/.-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());

/** Entre «/» u «o» van otros nombres de lo mismo; dentro de un paréntesis, no. */
const ALIAS = /(?:\s*\/\s*|\s+o\s+)(?![^(]*\))/;
/** «1 Kg.», «Granel» o «Pza.»: en lo suelto, la cantidad ya se dice aparte. */
const UNIT = /^(?:1 kg\b|\(?granel\)?$|pza$|pieza$|manojo$)\s*/;

/** Lo que distingue a lo suelto: «saladette», «lomo», «romana»; vacío si nada. */
function kindOf(size: string): string {
  const parts = size.split(', ').map((part) => part.replace(UNIT, '')).filter(Boolean);
  return parts
    .filter((part, i) => i === 0 || !part.startsWith('o '))
    .map((part) => part.replace(/^o /, '').split(ALIAS)[0])
    .join(', ');
}

/** «Verde Valle, bolsa 900 g, negro»; sin marca, solo la presentación. */
function labelOf(product: string, single: boolean): string {
  const [, brand = '', ...rest] = product.split(', ');
  const size = rest
    .join(', ')
    .toLowerCase()
    .replace('sirlion', 'sirloin')
    .replace(/\. +/g, ', ')
    .replace(/\bgrs?\b\.?/g, 'g')
    .replace(/\bkg\b\.?/g, 'kg')
    .replace(/\bml\b\.?/g, 'ml')
    .replace(/\blt\b\.?/g, 'L')
    .replace(/\.$/, '');
  const name = /^s\/m$/i.test(brand.trim()) ? '' : proper(brand.replaceAll('. ', ' '));
  return [name, single ? kindOf(size) : size].filter(Boolean).join(', ');
}

const matches = (good: Good, text: string) =>
  good.match?.test(text) === true && good.reject?.test(text) !== true;

/** El renglón como oferta de ese producto, o null si no es. */
export function offerOf(good: Good, row: ProfecoRow, source: Offer['source']): Offer | null {
  const store = storeOf(row.cadena_comercial);
  const text = plain(row.producto);
  const price = Number(row.precio);
  if (!store || !(price > 0) || !matches(good, text)) return null;
  const content = contentOf(good, text);
  if (!content || !(content.grams > 0)) return null;
  return {
    good: good.id,
    store,
    label: labelOf(row.producto, content.loose || content.grams === good.piece?.grams),
    ...content,
    price,
    seenOn: row.fecha_observacion.slice(0, 10),
    source,
  };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Una oferta por cadena y producto: el precio de en medio entre sucursales, así
 * una rebaja o un error de captura no decide.
 */
export function offersOf(good: Good, rows: ProfecoRow[], source: Offer['source']): Offer[] {
  const groups = new Map<string, Offer[]>();
  for (const row of rows) {
    const offer = offerOf(good, row, source);
    if (!offer) continue;
    const key = `${offer.store}|${plain(row.producto)}`;
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  return [...groups.values()].map((list) => ({
    ...list[0],
    price: Math.round(median(list.map((o) => o.price)) * 100) / 100,
    seenOn: list.reduce((last, o) => (o.seenOn > last ? o.seenOn : last), ''),
  }));
}

/**
 * Lo que hace falta para elegir en cada cadena: lo más barato por kilo y el
 * paquete más chico, por si el grande se echa a perder.
 */
export function shortlist(offers: Offer[]): Offer[] {
  return [...new Set(offers.map((o) => o.store))].flatMap((store) => {
    const here = offers
      .filter((o) => o.store === store)
      .sort((a, b) => a.price / a.grams - b.price / b.grams);
    const smallest = here.reduce((x, y) => (y.grams < x.grams ? y : x));
    return [...new Set([...here.slice(0, 3), smallest])];
  });
}
