/**
 * Consulta de Open Food Facts por código de barras. La respuesta son
 * datos ajenos: se valida la forma, se recortan los textos y un número
 * imposible cuenta como ausente. El resultado es una propuesta que el
 * usuario revisa; aquí no se guarda nada.
 */
import { z } from 'zod';
import type { FoodPortionDef } from './search';

const ENDPOINT = 'https://world.openfoodfacts.org/api/v2/product';
const FIELDS =
  'code,product_name,product_name_es,brands,nutriments,serving_quantity,serving_size';
const USER_AGENT = 'Hierro83/1.0 (https://hierro-83.vercel.app)';
const TIMEOUT_MS = 8000;
const MAX_BYTES = 1024 * 1024;

const responseSchema = z.object({
  status: z.unknown().optional(),
  product: z
    .object({
      product_name: z.unknown().optional(),
      product_name_es: z.unknown().optional(),
      brands: z.unknown().optional(),
      nutriments: z.record(z.string(), z.unknown()).optional().catch(undefined),
      serving_quantity: z.unknown().optional(),
      serving_size: z.unknown().optional(),
    })
    .optional(),
});

export type OffProduct = NonNullable<z.infer<typeof responseSchema>['product']>;

export interface FoodProposal {
  barcode: string;
  name: string;
  brand: string;
  serving_g: 100;
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  micronutrients: Record<string, number>;
  portions: FoodPortionDef[];
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(clean).slice(0, max).join('').trim();
}

/**
 * Número entre 0 y max (acepta cadenas), multiplicado por factor y con dos
 * decimales; null si falta o es imposible.
 */
function amount(value: unknown, max: number, factor = 1): number | null {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value.trim().replace(',', '.'))
        : NaN;
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * factor * 100) / 100;
}

/** Valores por 100 g. */
export function toProposal(barcode: string, product: OffProduct): FoodProposal {
  const n = product.nutriments ?? {};
  // La grasa pura son 900 kcal (3766 kJ) por 100 g.
  const kj = amount(n['energy-kj_100g'] ?? n['energy_100g'], 3900);
  const kcal =
    amount(n['energy-kcal_100g'], 930) ??
    (kj === null ? null : Math.round((kj / 4.184) * 100) / 100);

  let protein = amount(n['proteins_100g'], 100);
  let carbs = amount(n['carbohydrates_100g'], 100);
  let fat = amount(n['fat_100g'], 100);
  if ((protein ?? 0) + (carbs ?? 0) + (fat ?? 0) > 105) {
    protein = carbs = fat = null;
  }

  const micronutrients: Record<string, number> = {};
  const extras: Array<[string, string, number]> = [
    ['fiber_g', 'fiber_100g', 1],
    ['sugar_g', 'sugars_100g', 1],
    ['saturated_fat_g', 'saturated-fat_100g', 1],
    ['sodium_mg', 'sodium_100g', 1000],
  ];
  for (const [key, source, factor] of extras) {
    const value = amount(n[source], 100, factor);
    if (value !== null) micronutrients[key] = value;
  }

  const grams = amount(product.serving_quantity, 2000);
  const portions = grams
    ? [{ label: text(product.serving_size, 60) || '1 porción', grams }]
    : [];

  return {
    barcode,
    name: text(product.product_name_es, 100) || text(product.product_name, 100),
    brand: text(product.brands, 120),
    serving_g: 100,
    kcal,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    micronutrients,
    portions,
  };
}

export function isComplete(p: FoodProposal): boolean {
  return (
    p.name !== '' &&
    [p.kcal, p.protein_g, p.carbs_g, p.fat_g].every((v) => v !== null)
  );
}

export type LookupResult =
  | { kind: 'found' | 'incomplete'; proposal: FoodProposal }
  | { kind: 'not_found' | 'failed' };

/** El cuerpo como texto, o null si pasa de MAX_BYTES (se corta la descarga). */
async function readCapped(res: Response): Promise<string | null> {
  const reader = res.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let body = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return body + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(value, { stream: true });
  }
}

export async function lookupBarcode(
  code: string,
  fetcher: typeof fetch = fetch,
): Promise<LookupResult> {
  try {
    const res = await fetcher(
      `${ENDPOINT}/${encodeURIComponent(code)}.json?fields=${FIELDS}`,
      {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        cache: 'no-store',
        redirect: 'error',
      },
    );
    if (res.status === 404) return { kind: 'not_found' };
    if (!res.ok) return { kind: 'failed' };
    const body = await readCapped(res);
    if (body === null) return { kind: 'failed' };
    const parsed = responseSchema.safeParse(JSON.parse(body));
    if (!parsed.success) return { kind: 'failed' };
    const { product, status } = parsed.data;
    if (status === 0 || !product) return { kind: 'not_found' };
    const proposal = toProposal(code, product);
    return { kind: isComplete(proposal) ? 'found' : 'incomplete', proposal };
  } catch {
    return { kind: 'failed' };
  }
}
