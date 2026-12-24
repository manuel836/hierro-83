/** Un precio escrito a mano: cuánto trae, en qué unidad y si se entiende. Puro. */
import { num, parseNumber } from '../format';
import type { Aisle, Good } from './goods';

/** `loose`: se paga por peso; las demás, por el paquete completo. */
export type Unit = 'loose' | 'kg' | 'g' | 'L' | 'ml' | 'pieces';

export interface Entry {
  price: string;
  content: string;
  unit: Unit;
}

export interface Paid {
  price: number;
  grams: number;
  loose: boolean;
}

const WEIGHED: Aisle[] = ['carnes', 'pescados', 'verduras', 'frutas'];
/** Menos que esto casi siempre es la unidad equivocada: 1 g de arroz. */
const LEAST = 10;
const MOST = 50_000;

/** Las unidades en que se vende, con su nombre. */
export function unitsOf(good: Good | undefined): [unit: Unit, label: string][] {
  if (good?.liquid) return [['L', 'litros'], ['ml', 'mililitros']];
  return [
    ['loose', 'kg a granel'],
    ['kg', 'kg, paquete'],
    ['g', 'g, paquete'],
    ...(good?.piece ? ([['pieces', good.piece.many]] as [Unit, string][]) : []),
  ];
}

/** La de siempre para ese producto. */
export function defaultUnit(good: Good): Unit {
  if (good.piece) return 'pieces';
  if (good.liquid) return 'L';
  return WEIGHED.includes(good.aisle) ? 'loose' : 'g';
}

function gramsPer(unit: Unit, good: Good | undefined): number {
  if (unit === 'pieces') return good?.piece?.grams ?? 1;
  if (unit === 'ml') return good?.liquid ?? 1;
  if (unit === 'L') return 1000 * (good?.liquid ?? 1);
  return unit === 'g' ? 1 : 1000;
}

/** Los campos llenos con un precio que ya se leyó. `grams` null: falta escribirlo. */
export function entryOf(
  good: Good | undefined,
  { price, grams, loose }: { price: number; grams: number | null; loose: boolean },
): Entry {
  let unit: Unit = 'g';
  if (good?.liquid) unit = grams === null || grams >= 1000 * good.liquid ? 'L' : 'ml';
  else if (loose) unit = 'loose';
  else if (good && (grams === null || (good.piece && grams % good.piece.grams === 0))) unit = defaultUnit(good);
  const content = grams === null ? '' : num(grams / gramsPer(unit, good), 3).replaceAll(',', '');
  return { price: price.toFixed(2), content, unit };
}

/** Lo que se guarda, o qué corregir. */
export function readEntry(good: Good, { price, content, unit }: Entry): Paid | { error: string } {
  const cost = Math.round(parseNumber(price) * 100) / 100;
  if (!(cost > 0 && cost <= 20000)) return { error: 'Escribe el precio en pesos, por ejemplo 32.50.' };
  const grams = Math.round(parseNumber(content) * gramsPer(unit, good) * 10) / 10;
  if (!(grams > 0 && grams <= MOST)) {
    return { error: `Escribe cuánto trae, con números. Lo máximo son 50 ${good.liquid ? 'litros' : 'kg'}.` };
  }
  if (grams < LEAST) return { error: 'Eso es muy poco: revisa cuánto trae y su unidad.' };
  return { price: cost, grams, loose: unit === 'loose' };
}
