/**
 * «Desayuné 3 huevos con frijoles y 4 tortillas» → alimentos de la biblioteca.
 * El modelo separa la frase y reconoce cada alimento; los gramos los pone la app
 * con las porciones de la biblioteca. Puro.
 */
import { normalize, type FoodPortionDef, type FoodRow } from '../foods/search';
import { singular, wordsOf } from './words';

/** Más propios que estos alargan la consulta sin ayudar. */
const OWN_LIMIT = 80;

/**
 * Lo que casi siempre se come cocido. Con el crudo en la lista, el modelo a veces lo
 * elige aunque se le pida que no.
 */
const COOKED =
  /^(?:res|cerdo|pollo|pavo|tilapia|salmon|camaron|huevo|lenteja|arroz|pasta|papa|nopal|chayote|brocoli|platano-macho)-.*crud[oa]$/;
/** Lo pesó antes de cocerlo, o así se come. */
const RAW =
  /crud|\bsec[oa]s?\b|\b(?:sin|antes de) coc(?:er|inar)|sushi|sashimi|ceviche|aguachile|tartar|carpaccio/;

/**
 * Los que conoce el modelo: la biblioteca y, de los propios, solo los que comparten
 * una palabra con lo que escribió; el nombre de los demás no tiene por qué salir de
 * la app. Los compartidos sin slug son repetidos viejos.
 */
export function listedFoods(foods: readonly FoodRow[], said: string): FoodRow[] {
  const mentioned = new Set(wordsOf(said));
  const raw = RAW.test(normalize(said));
  // La clara cruda solo sobra si ya está la cocida.
  const cooked = new Set(foods.map((food) => food.slug)).has('clara-huevo-cocida');
  const skip = (slug: string) => COOKED.test(slug) || (cooked && slug === 'clara-huevo-cruda');
  return [
    ...foods.filter((food) => food.user_id === null && food.slug && (raw || !skip(food.slug))),
    ...foods
      .filter((food) => food.user_id !== null && wordsOf(food.name).some((word) => mentioned.has(word)))
      .slice(0, OWN_LIMIT),
  ];
}

const EXAMPLE = [
  ['huevo-pochado', '3', 'pieza', '3 huevos'],
  ['frijol-guisado', '?', '?', 'frijoles'],
  ['tortilla-maiz-comercial', '4', 'pieza', '4 tortillas'],
  ['cafe-leche', '1', 'taza', 'un café con leche'],
];

export function foodPrompt(foods: readonly FoodRow[]): string {
  const number = new Map(foods.map((food, i) => [food.slug, i + 1]));
  const example = EXAMPLE.flatMap(([slug, ...rest]) =>
    number.has(slug) ? [[number.get(slug), ...rest].join(' | ')] : [],
  );
  return `Una persona en México escribe o dicta lo que comió. Pásalo a renglones: uno por cada alimento o bebida, sin omitir ninguno y sin inventar.

Cada renglón lleva: número | cantidad | medida | lo que dijo
- número: el del alimento de la LISTA que más se parece a lo que comió. Si ninguno se parece, 0.
- cantidad: la que dijo. Medio es 0.5; uno y medio, 1.5; un par, 2. Si no dijo cuánto, ?
- medida: pieza, g, kg, ml, litro, taza, vaso, plato, cucharada, cucharadita, rebanada, lata, botella, envase, bolsa, puño, medida u orden. Lo que se cuenta entero (3 huevos, 2 tacos) es pieza. Si no se sabe, ?
- lo que dijo: sus palabras, copiadas tal cual; no el nombre de la LISTA.

Reglas:
- Un platillo que está en la LISTA va en un solo renglón. Si no está, o si la persona dice de qué lo hizo («licuado de plátano, avena y leche»), van los ingredientes y no el platillo.
- «Huevos con frijoles» son dos renglones.
- El tamaño de un envase es la cantidad: «una coca de 600» es 600 y ml.
- Si lo compartió, solo su parte: «medio kilo entre dos» es 0.25 y kg.
- Carne, pescado, arroz, pasta y frijoles: cocidos, salvo que diga crudo. Tortilla sin más, la de maíz; leche sin más, la entera; huevo sin más, el cocido; aceite sin más, el de canola.
- Solo lo que ya comió o va a comer; no lo que evita ni lo que no le gusta.
- No escribas nada más. Si no habla de comida, escribe: nada

Ejemplo: «desayuné 3 huevos con frijoles y 4 tortillas, y un café con leche»
${example.join('\n')}

LISTA:
${foods.map((food, i) => `${i + 1} ${food.name}${food.brand ? ` (${food.brand})` : ''}`).join('\n')}`;
}

export interface Spoken {
  /** Lugar en la lista; null si no está. */
  index: number | null;
  quantity: number | null;
  unit: string;
  said: string;
}

const MAX_ITEMS = 25;

const readNumber = (text: string): number | null => {
  const [top, bottom] = text.replace(',', '.').split('/');
  const value = bottom === undefined ? Number(top) : Number(top) / Number(bottom);
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null;
};

/** Los renglones del modelo; lo que no tenga la forma pedida se ignora. */
export function readFoodLines(text: string, listed: number): Spoken[] {
  return text
    .split('\n')
    .flatMap((line): Spoken[] => {
      const parts = line.split('|').map((part) => part.trim());
      if (parts.length < 4 || !/^\d+$/.test(parts[0])) return [];
      const at = Number(parts[0]);
      const said = parts.slice(3).join(' ').slice(0, 80);
      if (!said) return [];
      return [
        {
          index: at >= 1 && at <= listed ? at - 1 : null,
          quantity: readNumber(parts[1]),
          unit: normalize(parts[2]).replace(/[.?]/g, ''),
          said,
        },
      ];
    })
    .slice(0, MAX_ITEMS);
}

export interface Amount {
  /** Lugar en `food.portions`; null = en gramos. */
  portion: number | null;
  /** Cuántas de esa porción, o cuántos gramos. */
  amount: number;
  grams: number;
  /** La persona no dijo cuánto o no hay esa medida: hay que decirle qué se supuso. */
  guessed: boolean;
}

const GRAMS: Record<string, number> = {
  g: 1,
  gr: 1,
  gramo: 1,
  kg: 1000,
  kilo: 1000,
  ml: 1,
  mililitro: 1,
  l: 1000,
  lt: 1000,
  litro: 1000,
};
const VOLUME = /taza|cucharad|vaso|hoja/;
/** Con estas palabras se cuenta la porción de un alimento propio. */
const OWN_PORTION = /^(pieza|medida|porcion|envase|botella|lata|bolsa)?$/;
/** Lo que se pide por orden y viene en varias piezas. */
const BY_ORDER = /taco|flauta|enchilada|doblada/;
const PIECES_PER_ORDER = 4;
/**
 * Parte de una taza que se sirve cuando no se dice cuánto. De «Quantity not
 * specified» de USDA FNDDS: frijol 90 de 180 g, brócoli 78 de 155, arroz 118 de 158.
 */
const USUAL_CUP: Record<string, number> = {
  Leguminosas: 0.5,
  Verduras: 0.5,
  Frutas: 0.5,
  'Cereales y tubérculos': 0.75,
};
/** Nadie come 50 piezas de algo: es el tamaño en gramos o mililitros. */
const TOO_MANY_PIECES = 50;

const round1 = (value: number) => Math.round(value * 10) / 10;
/** Una pizca de algo ligero no son cero gramos: el diario no los acepta. */
const weighed = (grams: number) => Math.max(0.1, round1(grams));

/** «1/2 taza» son 0.5; «10 piezas», 10. */
const countOf = (label: string) => readNumber(/^[\d/]+/.exec(label)?.[0] ?? '1') ?? 1;

/** Pasa «3 | pieza» a una porción de ese alimento, en gramos. */
export function amountOf(
  food: Pick<FoodRow, 'portions' | 'category' | 'serving_g'>,
  quantity: number | null,
  unit: string,
): Amount {
  const portions = food.portions ?? [];
  const words = unit.split(/\s+/).filter(Boolean).map(singular);
  const asked = words[0] ?? '';
  const times = quantity ?? 1;

  const inGrams = (grams: number, guessed: boolean): Amount => ({
    portion: null,
    amount: weighed(grams),
    grams: weighed(grams),
    guessed,
  });
  const inPortion = (at: number, count: number, guessed: boolean): Amount => {
    const { label, grams } = portions[at];
    const amount = Math.round((count / countOf(label)) * 100) / 100;
    return { portion: at, amount, grams: weighed(amount * grams), guessed };
  };
  const find = (test: (label: string, portion: FoodPortionDef) => boolean) =>
    portions.findIndex((portion) => test(normalize(portion.label), portion));
  const named = (word: string) =>
    word ? find((label) => label.split(/[^a-z0-9/]+/).map(singular).includes(word)) : -1;

  if (GRAMS[asked] !== undefined && quantity !== null) {
    return inGrams(quantity * GRAMS[asked], false);
  }

  const vague = quantity === null;
  const exact = named(asked);
  if (asked && exact >= 0) {
    // «1 pieza grande» si la dijo grande; si no, la primera de ese nombre.
    const sized = words.length > 1 ? find((label) => words.every((w) => label.includes(w))) : -1;
    return inPortion(sized >= 0 ? sized : exact, times, vague);
  }
  // «Con galletas»: la porción tal como viene; de taza, lo que se suele servir.
  if (vague && !asked && portions.length > 0) {
    const cups = /^1 taza/.test(portions[0].label) ? (USUAL_CUP[food.category ?? ''] ?? 1) : 1;
    return inPortion(0, countOf(portions[0].label) * cups, true);
  }

  const cup = named('taza');
  const cupGrams = cup >= 0 ? portions[cup].grams / countOf(portions[cup].label) : null;
  const spoon = named('cucharada');
  const spoonGrams =
    spoon >= 0
      ? portions[spoon].grams / countOf(portions[spoon].label)
      : cupGrams !== null
        ? cupGrams / 16
        : null;
  if (asked === 'cucharada' && spoonGrams !== null) return inGrams(times * spoonGrams, vague);
  if (asked === 'cucharadita' && spoonGrams !== null) return inGrams((times * spoonGrams) / 3, vague);
  if ((asked === 'vaso' || asked === 'plato') && cup >= 0) return inPortion(cup, times, true);
  if (asked === 'puno') return inGrams(times * 30, true);

  // Entre chica, mediana y grande, la mediana.
  const first = find((label) => !VOLUME.test(label));
  const middle = find((label) => /median/.test(label));
  const piece = first >= 0 && middle >= 0 && /chic|grande/.test(portions[first].label) ? middle : first;
  const counted = asked === 'pieza' || asked === '';
  if (counted && times >= TOO_MANY_PIECES) return inGrams(times, false);
  if (piece >= 0) {
    // A veces el modelo ya contó los tacos de la orden: «5 | orden» son cinco, no veinte.
    const orders = asked === 'orden' && BY_ORDER.test(portions[piece].label) && times < PIECES_PER_ORDER;
    const many = orders ? PIECES_PER_ORDER : 1;
    return inPortion(piece, times * many, vague || !counted);
  }
  if (portions.length > 0) return inPortion(0, times, true);
  // Los propios no traen medidas: su porción es la que la persona les puso.
  return inGrams(times * Number(food.serving_g), vague || !OWN_PORTION.test(asked));
}
