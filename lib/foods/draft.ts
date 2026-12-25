/**
 * Lo que se escribe en el formulario de un alimento propio, venga de la etiqueta, del código de barras
 * o de uno que se corrige, y cómo pasa a guardarse. Puro.
 */
import type { Label, LabelDoubt } from '../ai/label';
import { num } from '../format';
import { macroKcal } from '../nutrition/totals';
import type { FoodCreateInput, FoodPatchInput } from '../validation/food';
import { energyMismatch, tooHeavy } from './energy';
import type { FoodProposal } from './openfoodfacts';
import type { FoodPortionDef, FoodRow } from './search';

export interface Draft {
  /** Id del alimento a crear: el mismo al reintentar. */
  id: string;
  /** El que se corrige; null si es nuevo. */
  food: FoodRow | null;
  name: string;
  brand: string;
  /** De cuántos gramos son los cuatro valores. */
  serving: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  barcode: string | null;
  /** De Open Food Facts, si algo salió de ahí. */
  proposal: FoodProposal | null;
  /** Sus valores son por 100 g: la porción no se mueve. */
  fixed: boolean;
  /** Lo que trae la etiqueta o el código además de lo que se ve; null, nada nuevo. */
  portions: FoodPortionDef[] | null;
  /** `per`: por cuántos gramos; null, por la porción escrita. */
  micronutrients: { per: number | null; values: Record<string, number> } | null;
  /** Lo que se leyó de la foto. */
  label: { photo: string; liquid: boolean; doubts: LabelDoubt[] } | null;
}

const show = (value: number | null) => (value === null ? '' : String(value));

export const newDraft = (id: string, over: Partial<Draft> = {}): Draft => ({
  id, food: null, name: '', brand: '', serving: '100', kcal: '', protein: '', carbs: '', fat: '',
  barcode: null, proposal: null, fixed: false, portions: null, micronutrients: null, label: null, ...over,
});

export const draftFromProposal = (id: string, proposal: FoodProposal): Draft =>
  newDraft(id, {
    name: proposal.name,
    brand: proposal.brand,
    kcal: show(proposal.kcal),
    protein: show(proposal.protein_g),
    carbs: show(proposal.carbs_g),
    fat: show(proposal.fat_g),
    barcode: proposal.barcode,
    proposal,
    fixed: true,
    portions: proposal.portions,
    micronutrients: { per: 100, values: proposal.micronutrients },
  });

/** Para corregir uno propio. */
export const draftFromFood = (food: FoodRow): Draft =>
  newDraft(food.id!, {
    food,
    name: food.name,
    brand: food.brand ?? '',
    serving: String(food.serving_g),
    kcal: String(food.kcal),
    protein: String(food.protein_g),
    carbs: String(food.carbs_g),
    fat: String(food.fat_g),
  });

/** Pone lo leído en la etiqueta; el nombre, la marca y el código se quedan. */
export const withLabel = (draft: Draft, label: Label, photo: string): Draft => ({
  ...draft,
  serving: show(label.serving_g),
  kcal: show(label.values.kcal),
  protein: show(label.values.protein),
  carbs: show(label.values.carbs),
  fat: show(label.values.fat),
  portions: label.portions,
  micronutrients: { per: label.serving_g, values: label.micronutrients },
  fixed: false,
  label: { photo, liquid: label.liquid, doubts: label.doubts },
});

/** Le pone su código a uno que ya se empezó; de Open Food Facts solo toma lo que sigue vacío. */
export function withCode(draft: Draft, barcode: string, proposal: FoodProposal | null): Draft {
  if (!proposal) return { ...draft, barcode };
  const found = draftFromProposal(draft.id, proposal);
  const names = { name: draft.name.trim() ? draft.name : found.name, brand: draft.brand.trim() ? draft.brand : found.brand };
  const empty = VALUES.every((key) => draft[key].trim() === '');
  return empty ? { ...found, ...names, barcode } : { ...draft, ...names, barcode, proposal };
}

const VALUES = ['kcal', 'protein', 'carbs', 'fat'] as const;
const NUMBERS = ['serving', ...VALUES] as const;
type NumberKey = (typeof NUMBERS)[number];
/** Lo que admite la base. */
const MOST: Record<NumberKey, number> = { serving: 10_000, kcal: 10_000, protein: 1_000, carbs: 1_000, fat: 1_000 };
/** Lo que hace falta para guardarlo. */
export type Needed = 'name' | NumberKey;

/** Al corregir, los valores se guardan por el tamaño de siempre. */
const scaleOf = ({ food, serving }: Draft) => (food ? Number(food.serving_g) / Number(serving) : 1);
const isNumber = (text: string, most: number) => text.trim() !== '' && Number(text) >= 0 && Number(text) <= most;

/** Con el plan por porciones no se enseñan ni se piden calorías: si faltan o están en duda, salen de los gramos. */
function kcalText(draft: Draft, noNumbers: boolean): string {
  if (!noNumbers || (draft.kcal.trim() !== '' && !draft.label?.doubts.includes('kcal'))) return draft.kcal;
  const [proteinG, carbsG, fatG] = [draft.protein, draft.carbs, draft.fat].map(Number);
  return String(macroKcal({ kcal: 0, proteinG, carbsG, fatG }));
}

/** Lo que falta, no es un número o no cabe. */
export function missingIn(draft: Draft, noNumbers = false): Needed[] {
  const missing: Needed[] = draft.name.trim() ? [] : ['name'];
  for (const key of NUMBERS) {
    if (key === 'kcal' && noNumbers) continue;
    if (!isNumber(draft[key], MOST[key]) || (key === 'serving' && Number(draft.serving) === 0)) missing.push(key);
  }
  if (missing.some((key) => key !== 'name')) return missing;
  // Convertidos se pasan de lo que admite la base: la porción está mal.
  const full = { ...draft, kcal: kcalText(draft, noNumbers) };
  const tooBig = VALUES.some((key) => Number(full[key]) * scaleOf(draft) > MOST[key]);
  return tooBig ? [...missing, 'serving'] : missing;
}

function valuesOf(draft: Draft, noNumbers: boolean) {
  if (missingIn(draft, noNumbers).some((key) => key !== 'name')) return null;
  const { serving, protein, carbs, fat } = draft;
  return { serving: Number(serving), kcal: Number(kcalText(draft, noNumbers)), protein: Number(protein), carbs: Number(carbs), fat: Number(fat) };
}

/** Qué no cuadra entre lo escrito; null si cuadra o falta algo. */
export function mismatchNote(draft: Draft, noNumbers: boolean): string | null {
  const values = valuesOf(draft, noNumbers);
  if (!values) return null;
  if (tooHeavy(values, values.serving)) return `Los gramos suman más que los ${num(values.serving)} g de la porción. Revisa los valores y de cuánto son.`;
  const expected = energyMismatch(values);
  if (expected === null) return null;
  return `${noNumbers ? 'Las calorías no cuadran con los gramos' : `Con esos gramos serían unas ${num(expected, 0)} kcal`}. Compáralo con la etiqueta; con alcohol, mucha fibra o edulcorantes es normal.`;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export type Ready = { kind: 'create'; input: FoodCreateInput } | { kind: 'update'; id: string; input: FoodPatchInput };

/** Lo que se manda a guardar; null si falta algo. */
export function readyToSave(draft: Draft, noNumbers = false): Ready | null {
  const values = valuesOf(draft, noNumbers);
  const name = draft.name.trim();
  const brand = draft.brand.trim();
  if (!values || !name) return null;
  const { food } = draft;
  /** Los que no se ven, por el tamaño en que se guarda el alimento. */
  const extras = (base: number) => {
    const { per, values: found } = draft.micronutrients ?? { per: null, values: {} };
    const entries = Object.entries(found).map(([key, value]) => [key, cents((value * base) / (per ?? values.serving))]);
    return entries.length > 0 ? { micronutrients: Object.fromEntries(entries) as Record<string, number> } : {};
  };
  if (!food) {
    return {
      kind: 'create',
      input: {
        id: draft.id,
        name,
        serving_g: values.serving,
        kcal: values.kcal,
        protein_g: values.protein,
        carbs_g: values.carbs,
        fat_g: values.fat,
        ...(brand && { brand }),
        ...(draft.barcode && { barcode: draft.barcode }),
        ...(draft.portions && { portions: draft.portions }),
        ...extras(values.serving),
      },
    };
  }
  // El tamaño base no cambia: el diario y las comidas guardadas cuentan en porciones de ese tamaño.
  const base = Number(food.serving_g);
  const convert = (value: number) => cents(value * scaleOf(draft));
  const known = food.portions ?? [];
  const added = [...(draft.portions ?? [])];
  // Si los escribió por otra porción, esa porción también se puede elegir al anotarlo.
  if (values.serving !== 100) added.push({ label: '1 porción', grams: values.serving });
  const portions = [...known];
  for (const one of added) if (one.grams !== base && !portions.some(({ grams }) => grams === one.grams)) portions.push(one);
  return {
    kind: 'update',
    id: food.id!,
    input: {
      name,
      brand,
      kcal: convert(values.kcal),
      protein_g: convert(values.protein),
      carbs_g: convert(values.carbs),
      fat_g: convert(values.fat),
      ...(portions.length > known.length && { portions: portions.slice(0, 20) }),
      ...extras(base),
    },
  };
}

/** ¿Se guardó lo que se mandó? Un reintento devuelve lo de la primera vez. */
export const wasSaved = (food: FoodRow, input: FoodCreateInput): boolean =>
  food.name === input.name &&
  (['serving_g', 'kcal', 'protein_g', 'carbs_g', 'fat_g'] as const).every((key) => Math.abs(Number(food[key]) - input[key]) < 0.01);
