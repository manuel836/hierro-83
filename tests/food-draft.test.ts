/** Del formulario de un alimento propio a lo que se guarda. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { readLabel } from '../lib/ai/label';
import { draftFromFood, draftFromProposal, mismatchNote, missingIn, newDraft, readyToSave, wasSaved, withCode, withLabel, type Draft } from '../lib/foods/draft';
import type { FoodProposal } from '../lib/foods/openfoodfacts';
import { scaleFoodMacros, type FoodRow } from '../lib/foods/search';
import { foodCreateSchema, foodPatchSchema } from '../lib/validation/food';

const ID = '11111111-1111-4111-8111-111111111111';
const FOOD: FoodRow = {
  id: ID, user_id: 'yo', name: 'Barra', brand: 'Casera', source: 'custom', serving_g: 100, kcal: 400, protein_g: 20, carbs_g: 45, fat_g: 15,
  portions: [{ label: '1 barra', grams: 60 }],
};
const filled = (over: Partial<Draft> = {}) => newDraft(ID, { name: ' Barra ', kcal: '400', protein: '20', carbs: '45', fat: '15', ...over });
const update = (draft: Draft) => {
  const ready = readyToSave(draft);
  if (ready?.kind !== 'update') throw new Error(String(ready?.kind));
  expect(foodPatchSchema.safeParse(ready.input).success).toBe(true);
  return ready.input;
};
const US_LABEL = readLabel(`porción | 2/3 cup (55g)
columnas | Amount per serving
Calories | 230
Total Fat | 8g
Total Carbohydrate | 37g
Protein | 3g
Sodium | 160mg`)!;

describe('uno nuevo', () => {
  test('manda lo que la base acepta, sin campos vacíos', () => {
    const ready = readyToSave(filled({ barcode: '7501011143753' }));
    expect(ready).toEqual({
      kind: 'create', input: { id: ID, name: 'Barra', serving_g: 100, kcal: 400, protein_g: 20, carbs_g: 45, fat_g: 15, barcode: '7501011143753' },
    });
    expect(ready?.kind === 'create' && foodCreateSchema.safeParse(ready.input).success).toBe(true);
  });

  test('sin nombre, sin un valor, con letras, negativo o sin porción no se guarda, y dice qué falta', () => {
    const bad: Partial<Draft>[] = [{ name: '  ' }, { kcal: '' }, { protein: 'x' }, { carbs: '-1' }, { fat: ' ' }, { serving: '0' }, { serving: '' }];
    for (const over of bad) {
      expect(readyToSave(filled(over)), JSON.stringify(over)).toBeNull();
      expect(missingIn(filled(over))).toEqual(Object.keys(over));
    }
    expect(missingIn(newDraft(ID, { serving: '' }))).toEqual(['name', 'serving', 'kcal', 'protein', 'carbs', 'fat']);
    expect(missingIn(filled())).toEqual([]);
    expect(readyToSave(filled({ kcal: '0', protein: '0', carbs: '0', fat: '0' }))?.kind).toBe('create');
  });

  test('la etiqueta pone los números; el nombre, el código y el crédito se quedan', () => {
    const proposal: FoodProposal = {
      barcode: '0123456789012', name: 'Cereal', brand: 'Marca', serving_g: 100, kcal: 1, protein_g: null, carbs_g: null, fat_g: null,
      micronutrients: { fiber_g: 9 }, portions: [{ label: '1 taza', grams: 40 }],
    };
    const draft = withLabel(draftFromProposal(ID, proposal), US_LABEL, 'data:foto');
    expect(draft).toMatchObject({
      name: 'Cereal', barcode: '0123456789012', proposal, serving: '55', kcal: '230', protein: '3', carbs: '37', fat: '8',
      label: { photo: 'data:foto', liquid: false, doubts: [] },
    });
    // Lo de la etiqueta reemplaza lo que traía el código: era de otra cantidad.
    expect(readyToSave(draft)).toMatchObject({ kind: 'create', input: { serving_g: 55, portions: [], micronutrients: { sodium_mg: 160 } } });
  });
});

describe('un código para uno que ya se empezó', () => {
  const FOUND: FoodProposal = {
    barcode: '0123456789012', name: 'Cereal', brand: 'Marca', serving_g: 100, kcal: 380, protein_g: 8, carbs_g: 80, fat_g: 3,
    micronutrients: { fiber_g: 9 }, portions: [{ label: '1 taza', grams: 40 }],
  };

  test('lo leído en la foto se queda; del código, solo el nombre que faltaba', () => {
    const read = withLabel(newDraft(ID), US_LABEL, 'data:foto');
    expect(withCode(read, '0123456789012', FOUND)).toEqual({ ...read, name: 'Cereal', brand: 'Marca', barcode: '0123456789012', proposal: FOUND });
    // Ni pisa el nombre que ya se escribió, ni unos valores a medias.
    expect(withCode(newDraft(ID, { name: 'El mío', kcal: '99' }), '0123456789012', FOUND)).toMatchObject({ name: 'El mío', brand: 'Marca', kcal: '99', protein: '', fixed: false });
  });

  test('sin nada escrito, todo; y si nadie lo conoce, solo el código', () => {
    expect(withCode(newDraft(ID, { name: 'El mío', serving: '30' }), '0123456789012', FOUND)).toEqual({ ...draftFromProposal(ID, FOUND), name: 'El mío' });
    expect(withCode(filled(), '7501011143753', null)).toEqual(filled({ barcode: '7501011143753' }));
  });
});

describe('lo que la base no admite se dice, en vez de fallar siempre', () => {
  test('cifras imposibles, y las que se pasan al convertir', () => {
    expect(missingIn(filled({ kcal: '10001' }))).toEqual(['kcal']);
    expect(missingIn(filled({ fat: '1001', serving: '10001' }))).toEqual(['serving', 'fat']);
    // 400 kcal en 1 g serían 40,000 por los 100 de siempre.
    expect(missingIn({ ...draftFromFood(FOOD), serving: '1' })).toEqual(['serving']);
    expect(readyToSave({ ...draftFromFood(FOOD), serving: '1' })).toBeNull();
  });
});

describe('con el plan por porciones no se piden calorías', () => {
  test('salen de los gramos si faltan o están en duda; si no, las de la etiqueta', () => {
    const none = filled({ kcal: '' });
    expect(missingIn(none)).toEqual(['kcal']);
    expect(missingIn(none, true)).toEqual([]);
    expect(readyToSave(none, true)).toMatchObject({ input: { kcal: 395 } });
    expect(readyToSave(filled({ kcal: '410' }), true)).toMatchObject({ input: { kcal: 410 } });
    const doubtful = { photo: '', liquid: false, doubts: ['kcal' as const] };
    expect(readyToSave(filled({ kcal: '4100', label: doubtful }), true)).toMatchObject({ input: { kcal: 395 } });
    expect(missingIn(filled({ kcal: '', protein: '' }), true)).toEqual(['protein']);
  });
});

test('un reintento que devuelve lo guardado antes se nota', () => {
  const ready = readyToSave(filled());
  if (ready?.kind !== 'create') throw new Error('no');
  const saved = { ...FOOD, ...ready.input } as FoodRow;
  expect(wasSaved(saved, ready.input)).toBe(true);
  for (const over of [{ name: 'Otra' }, { kcal: 401 }, { serving_g: 30 }, { fat_g: 1 }]) expect(wasSaved({ ...saved, ...over }, ready.input)).toBe(false);
});

describe('corregir', () => {
  test('sin tocar la porción, los valores van tal cual y no se manda el tamaño', () => {
    expect(update({ ...draftFromFood(FOOD), name: 'Barra de avena', kcal: '390' })).toEqual({
      name: 'Barra de avena', brand: 'Casera', kcal: 390, protein_g: 20, carbs_g: 45, fat_g: 15,
    });
    // Quitar la marca también es corregir.
    expect(update({ ...draftFromFood(FOOD), brand: '' }).brand).toBe('');
  });

  test('por otra porción se convierte a la de siempre, y esa porción se puede elegir después', () => {
    const draft = { ...draftFromFood(FOOD), serving: '30', kcal: '120', protein: '6', carbs: '13.5', fat: '4.5' };
    expect(update(draft)).toEqual({
      name: 'Barra', brand: 'Casera', kcal: 400, protein_g: 20, carbs_g: 45, fat_g: 15,
      portions: [{ label: '1 barra', grams: 60 }, { label: '1 porción', grams: 30 }],
    });
    // Una lectura sin fibra ni sodio no borra los que ya tenía.
    expect(update({ ...draft, micronutrients: { per: 30, values: {} } }).micronutrients).toBeUndefined();
    // Ya la tenía, o es la de 100: no se repite.
    expect(update({ ...draft, serving: '60' }).portions).toBeUndefined();
    expect(update({ ...draftFromFood({ ...FOOD, serving_g: 30 }), serving: '100' }).portions).toBeUndefined();
  });

  test('con la etiqueta, también se convierten la fibra y el sodio', () => {
    expect(update(withLabel(draftFromFood(FOOD), US_LABEL, 'data:foto'))).toMatchObject({
      kcal: 418.18, protein_g: 5.45, carbs_g: 67.27, fat_g: 14.55, micronutrients: { sodium_mg: 290.91 },
      portions: [{ label: '1 barra', grams: 60 }, { label: '1 porción', grams: 55 }],
    });
  });

  test('si tras la foto se cambia la porción a mano, el sodio sigue siendo el de la etiqueta', () => {
    // La etiqueta: 160 mg en 55 g. Escrita por 110, son 320; y guardada por los 100 de siempre, 290.91.
    const typed = { serving: '110', kcal: '460', protein: '6', carbs: '74', fat: '16' };
    expect(readyToSave({ ...withLabel(filled(), US_LABEL, ''), ...typed })).toMatchObject({ input: { serving_g: 110, micronutrients: { sodium_mg: 320 } } });
    expect(update({ ...withLabel(draftFromFood(FOOD), US_LABEL, ''), ...typed }).micronutrients).toEqual({ sodium_mg: 290.91 });
  });

  test('la porción de la etiqueta y la escrita, si son la misma, van una vez', () => {
    const label = { ...US_LABEL, serving_g: 100, portions: [{ label: '1 taza', grams: 30 }] };
    const typed = { ...withLabel(draftFromFood({ ...FOOD, portions: [] }), label, ''), serving: '30' };
    expect(update(typed).portions).toEqual([{ label: '1 taza', grams: 30 }]);
  });

  test('escrito por la porción que sea, los mismos gramos dan lo mismo', async () => {
    const grams = fc.integer({ min: 5, max: 500 });
    await fc.assert(
      // Hasta 9 kcal por gramo, que es grasa pura.
      fc.property(grams, grams, grams, fc.integer({ min: 0, max: 9 }), (base, typed, eaten, perGram) => {
        const food = { ...FOOD, serving_g: base };
        const input = update({ ...draftFromFood(food), serving: String(typed), kcal: String(perGram * typed), protein: '1', carbs: '1', fat: '1' });
        const saved = { ...food, kcal: input.kcal! };
        const servings = eaten / base;
        // Lo que dice la etiqueta, contra lo que cuenta la app.
        expect(Math.abs(scaleFoodMacros(saved, servings).kcal - perGram * eaten)).toBeLessThan(0.01 * servings + 0.02);
      }),
      { numRuns: 400 },
    );
  });
});

test('avisa si los valores no cuadran, y calla si falta algo', () => {
  expect(mismatchNote(filled(), false)).toBeNull();
  expect(mismatchNote(filled({ kcal: '1674' }), false)).toMatch(/^Con esos gramos serían unas 395 kcal\./);
  expect(mismatchNote(filled({ kcal: '1674', fat: '' }), false)).toBeNull();
  // Se perdona hasta una quinta parte: fibra, alcohol y redondeos.
  expect(mismatchNote(filled({ kcal: '480' }), false)).toBeNull();
  expect(mismatchNote(filled({ kcal: '500' }), false)).not.toBeNull();
  // Con el plan por porciones, sin decir cuántas.
  expect(mismatchNote(filled({ kcal: '1674' }), true)).toMatch(/^Las calorías no cuadran con los gramos\./);
  // Los valores de 100 g con la porción de 30: entre sí cuadran.
  expect(mismatchNote(filled({ serving: '30' }), false)).toBe('Los gramos suman más que los 30 g de la porción. Revisa los valores y de cuánto son.');
  // Azúcar y aceite son casi todo; y en una porción chica, cada valor viene redondeado.
  expect(mismatchNote(filled({ kcal: '400', protein: '0', carbs: '100', fat: '0' }), false)).toBeNull();
  expect(mismatchNote(filled({ serving: '5', kcal: '25', protein: '1', carbs: '3', fat: '2' }), false)).toBeNull();
});
