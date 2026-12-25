/**
 * Lo que se escribe en el formulario de un alimento propio, venga de la etiqueta, del código de barras
 * o de uno que se corrige, y cómo pasa a guardarse. Puro.
 */
import type { Label, LabelField } from '../ai/label';
import { num } from '../format';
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
  /** De Open Food Facts, si salió de ahí. */
  proposal: FoodProposal | null;
  /** Lo que trae la etiqueta o el código además de lo que se ve; null, nada nuevo. */
  portions: FoodPortionDef[] | null;
  micronutrients: Record<string, number> | null;
  /** Lo que se leyó de la foto. */
  label: { photo: string; liquid: boolean; doubts: LabelField[] } | null;
}

const show = (value: number | null) => (value === null ? '' : String(value));

export const newDraft = (id: string, over: Partial<Draft> = {}): Draft => ({
  id, food: null, name: '', brand: '', serving: '100', kcal: '', protein: '', carbs: '', fat: '',
  barcode: null, proposal: null, portions: null, micronutrients: null, label: null, ...over,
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
    portions: proposal.portions,
    micronutrients: proposal.micronutrients,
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
  micronutrients: label.micronutrients,
  label: { photo, liquid: label.liquid, doubts: label.doubts },
});

const NUMBERS = ['serving', 'kcal', 'protein', 'carbs', 'fat'] as const;
/** Lo que hace falta para guardarlo. */
export type Needed = 'name' | (typeof NUMBERS)[number];

/** Lo que falta o no es un número. */
export function missingIn(draft: Draft): Needed[] {
  const good = (key: (typeof NUMBERS)[number]) =>
    draft[key].trim() !== '' && (key === 'serving' ? Number(draft[key]) > 0 : Number(draft[key]) >= 0);
  return [...(draft.name.trim() ? [] : (['name'] as const)), ...NUMBERS.filter((key) => !good(key))];
}

function valuesOf(draft: Draft) {
  if (missingIn(draft).some((key) => key !== 'name')) return null;
  const { serving, kcal, protein, carbs, fat } = draft;
  return { serving: Number(serving), kcal: Number(kcal), protein: Number(protein), carbs: Number(carbs), fat: Number(fat) };
}

/** Qué no cuadra entre lo escrito; null si cuadra o falta algo. */
export function mismatchNote(draft: Draft, noNumbers: boolean): string | null {
  const values = valuesOf(draft);
  if (!values) return null;
  if (tooHeavy(values, values.serving)) return `Los gramos suman más que los ${num(values.serving)} g de la porción. Revisa los valores y de cuánto son.`;
  const expected = energyMismatch(values);
  if (expected === null) return null;
  return `${noNumbers ? 'Las calorías no cuadran con los gramos' : `Con esos gramos serían unas ${num(expected, 0)} kcal`}. Compáralo con la etiqueta; con alcohol, mucha fibra o edulcorantes es normal.`;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export type Ready = { kind: 'create'; input: FoodCreateInput } | { kind: 'update'; id: string; input: FoodPatchInput };

/** Lo que se manda a guardar; null si falta algo. */
export function readyToSave(draft: Draft): Ready | null {
  const values = valuesOf(draft);
  const name = draft.name.trim();
  const brand = draft.brand.trim();
  if (!values || !name) return null;
  const { food } = draft;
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
        ...(draft.micronutrients && { micronutrients: draft.micronutrients }),
      },
    };
  }
  // El tamaño base no cambia: el diario y las comidas guardadas cuentan en porciones de ese tamaño.
  const base = Number(food.serving_g);
  const scale = base / values.serving;
  const convert = (value: number) => cents(value * scale);
  const known = food.portions ?? [];
  // Si los escribió por otra porción, esa porción también se puede elegir al anotarlo.
  const own = scale === 1 || values.serving === 100 ? [] : [{ label: '1 porción', grams: values.serving }];
  const added = [...(draft.portions ?? []), ...own].filter(({ grams }) => grams !== base && !known.some((one) => one.grams === grams));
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
      ...(added.length > 0 && { portions: [...known, ...added].slice(0, 20) }),
      ...(draft.micronutrients && Object.keys(draft.micronutrients).length > 0 && {
        micronutrients: Object.fromEntries(Object.entries(draft.micronutrients).map(([key, value]) => [key, convert(value)])),
      }),
    },
  };
}
