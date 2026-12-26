/**
 * Foto de una comida → alimentos de la biblioteca con sus gramos. El modelo dice qué ve y cuánto
 * pesa; las calorías salen de la biblioteca. Cómo se midió: docs/superpowers/specs/2026-12-26-ia-fotos-design.md. Puro.
 */
import { normalize, type FoodRow } from '../foods/search';
import type { Amount } from './food';

/** Con la misma cámara llegan otras fotos: la app las lleva a donde van. */
export type Sight = 'comida' | 'etiqueta' | 'precios';

export function platePrompt(foods: readonly FoodRow[]): string {
  return `Eres la vista de una app de nutrición en México. Te mandan la foto de una comida. Di qué alimentos se ven y cuánto pesa cada uno, ya servido.

Contesta solo renglones, uno por alimento o bebida:
número | gramos | qué es

- número: el del alimento de la LISTA que más se parece, aunque no sea idéntico. 0 solo si no hay ninguno parecido.
- gramos: lo que pesa lo que se come, sin plato, hueso ni cáscara. En bebidas, los mililitros.
- qué es: de 2 a 5 palabras, en español de México.

Para calcular el peso, usa de regla lo que tenga tamaño conocido: un plato mide de 25 a 27 cm, un tenedor 19 cm, una tortilla de maíz 14 cm y pesa 28 g, un vaso tiene 250 ml. Calcula el volumen de cada alimento (lo que ocupa por su altura) y luego su peso. Los montones altos y los platos llenos suelen calcularse de menos: no te quedes corto.

Reglas:
- Un platillo que está en la LISTA va completo en un solo renglón. Si no está, van sus ingredientes principales.
- Lo que se repite va junto: tres tacos iguales son un renglón con el peso de los tres.
- Carne, pescado, arroz, pasta y frijoles: cocidos.
- Aceite, crema, aderezo o salsa: un renglón si se ven o si el alimento brilla, salvo que el de la LISTA ya diga que está frito, empanizado o en salsa.
- Si se ve la mesa de varias personas, solo lo de quien tomó la foto: lo más cercano.
- No inventes lo que no se ve.
- Si la foto es de una tabla nutrimental, escribe solo: etiqueta
- Si es de un ticket o de precios de una tienda, escribe solo: precios
- Si no es de comida, escribe solo: nada

LISTA:
${foods.map((food, i) => `${i + 1} ${food.name}`).join('\n')}`;
}

export const PLATE_ASK = 'Esta es la foto.';

export interface Seen {
  /** Lugar en la lista; null si no está. */
  index: number | null;
  grams: number;
  said: string;
}

const MAX_ITEMS = 25;
/** Más que esto de un solo alimento no cabe en un plato: leyó mal. */
const MAX_GRAMS = 3000;

/** Los renglones del modelo; lo que no tenga la forma pedida se ignora. */
export function readPlate(text: string, listed: number): { sight: Sight; seen: Seen[] } {
  const seen: Seen[] = [];
  for (const line of text.split('\n')) {
    const [at, weight, ...rest] = line.split('|').map((part) => part.trim());
    const said = rest.join(' ').slice(0, 80);
    // «1,200» son mil doscientos; «1,5», uno y medio.
    const number = (weight ?? '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.');
    const grams = Math.round(Number(/^\d+(?:\.\d+)?/.exec(number)?.[0]));
    if (!/^\d+$/.test(at) || !said || !(grams > 0 && grams <= MAX_GRAMS)) continue;
    const index = Number(at) >= 1 && Number(at) <= listed ? Number(at) - 1 : null;
    // Dos pedazos del mismo alimento son uno solo.
    const same = index === null ? undefined : seen.find((item) => item.index === index);
    if (same) same.grams = Math.min(MAX_GRAMS, same.grams + grams);
    else if (seen.length < MAX_ITEMS) seen.push({ index, grams, said });
  }
  if (seen.length > 0) return { sight: 'comida', seen };
  const word = normalize(text);
  return { sight: /etiqueta/.test(word) ? 'etiqueta' : /precios/.test(word) ? 'precios' : 'comida', seen };
}

/** Redondear a media porción no debe mover el peso más que esto. */
const ROUNDING = 0.12;
const MANY = 8;
/** Nadie sirve arroz en diez cucharadas. */
const MANY_SPOONS = 3;

/** Los gramos en una medida de la casa, si queda cerca de medias o enteras; si no, en gramos. */
export function servedAs(food: Pick<FoodRow, 'portions'>, grams: number): Amount {
  for (const [portion, { label, grams: each }] of (food.portions ?? []).entries()) {
    const amount = Math.round((grams / each) * 2) / 2;
    const most = /cucharad/.test(normalize(label)) ? MANY_SPOONS : MANY;
    if (amount >= 0.5 && amount <= most && Math.abs(amount * each - grams) <= grams * ROUNDING) {
      return { portion, amount, grams: Math.round(amount * each * 10) / 10, guessed: false };
    }
  }
  return { portion: null, amount: grams, grams, guessed: false };
}

/** Entre qué y qué suele estar lo real: 7 de cada 10 de 70 platos pesados. */
export const plateRange = (kcal: number): [low: number, high: number] => [
  Math.round((kcal * 0.65) / 10) * 10,
  Math.round((kcal * 1.55) / 10) * 10,
];
