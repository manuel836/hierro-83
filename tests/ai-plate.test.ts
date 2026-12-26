/** Foto de una comida: qué se le pide al modelo y cómo se entiende lo que contesta. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { listedFoods } from '../lib/ai/food';
import { platePrompt, plateRange, readPlate, servedAs } from '../lib/ai/plate';
import type { FoodRow } from '../lib/foods/search';
import { aiPlateSchema } from '../lib/validation/ai';
import seed from '../data/foods-usda.json';

const library = seed.map((food) => ({ ...food, id: food.slug, user_id: null })) as unknown as FoodRow[];
const portion = (label: string, grams: number) => ({ label, grams });

test('se le da la biblioteca numerada, sin crudos y sin los alimentos propios', () => {
  const own = { ...library[0], id: 'x', slug: null, user_id: 'yo', name: 'Pan de mi tía' } as unknown as FoodRow;
  const prompt = platePrompt(listedFoods([...library, own], ''));
  expect(prompt).toMatch(/^1 .+$/m);
  expect(prompt).toContain('Pechuga de pollo sin piel, asada');
  expect(prompt).not.toContain('Arroz blanco de grano largo, crudo');
  expect(prompt).not.toContain('Pan de mi tía');
});

describe('lo que contesta', () => {
  test('un renglón por alimento, con sus gramos', () => {
    expect(readPlate('3 | 150 | arroz blanco\n12 | 90 g | pechuga asada\n0 | 40 | salsa macha', 20)).toEqual({
      sight: 'comida',
      seen: [
        { index: 2, grams: 150, said: 'arroz blanco' },
        { index: 11, grams: 90, said: 'pechuga asada' },
        { index: null, grams: 40, said: 'salsa macha' },
      ],
    });
  });

  test('dos pedazos de lo mismo se suman; lo que no está en la lista, no', () => {
    const { seen } = readPlate('3 | 100 | arroz\n3 | 50 | más arroz\n0 | 10 | algo\n0 | 20 | otra cosa', 5);
    expect(seen.map(({ index, grams }) => [index, grams])).toEqual([[2, 150], [null, 10], [null, 20]]);
  });

  test('«1,200» son mil doscientos, y sumando pedazos tampoco pasa del tope', () => {
    expect(readPlate('3 | 1,200 | caldo\n4 | 1,5 | aceite', 5).seen.map(({ grams }) => grams)).toEqual([1200, 2]);
    expect(readPlate('3 | 3000 | arroz\n3 | 3000 | arroz', 5).seen).toEqual([{ index: 2, grams: 3000, said: 'arroz' }]);
  });

  test('un número fuera de la lista no apunta a cualquier alimento', () => {
    expect(readPlate('99 | 100 | pozole', 5).seen).toEqual([{ index: null, grams: 100, said: 'pozole' }]);
  });

  test('ignora lo que no tiene la forma pedida o un peso imposible', () => {
    expect(readPlate('Claro, aquí va:\n2 | mucho | arroz\n2 | 0 | arroz\n2 | 9000 | arroz\n2 | 100 |', 5).seen).toEqual([]);
  });

  test.each([
    ['etiqueta', 'etiqueta'],
    ['Precios.', 'precios'],
    ['nada', 'comida'],
    ['', 'comida'],
  ])('«%s»: la foto es de %s', (text, sight) => {
    expect(readPlate(text, 5)).toEqual({ sight, seen: [] });
  });

  test('conteste lo que conteste, no truena ni se sale de la lista', async () => {
    await fc.assert(
      fc.property(fc.string(), fc.array(fc.tuple(fc.integer({ min: -3, max: 40 }), fc.double(), fc.string())), (noise, rows) => {
        const { seen } = readPlate([noise, ...rows.map((row) => row.join(' | '))].join('\n'), 10);
        for (const { index, grams } of seen) {
          expect(index === null || (index >= 0 && index < 10)).toBe(true);
          expect(Number.isInteger(grams) && grams > 0).toBe(true);
        }
      }),
    );
  });
});

describe('en qué medida se enseña', () => {
  const rice = { portions: [portion('1 taza', 158), portion('1 cucharada', 10)] };
  const taco = { portions: [portion('1 pieza', 100)] };
  test('en medidas de la casa cuando queda cerca de medias o enteras', () => {
    expect(servedAs(rice, 150)).toMatchObject({ portion: 0, amount: 1, grams: 158 });
    expect(servedAs(rice, 80)).toMatchObject({ portion: 0, amount: 0.5, grams: 79 });
    expect(servedAs(taco, 290)).toMatchObject({ portion: 0, amount: 3, grams: 300 });
  });
  test('si no, en gramos: nadie sirve diez cucharadas de arroz', () => {
    expect(servedAs(rice, 105)).toMatchObject({ portion: null, amount: 105, grams: 105 });
    expect(servedAs(rice, 20)).toMatchObject({ portion: 1, amount: 2 });
    expect(servedAs({ portions: [] }, 73)).toMatchObject({ portion: null, amount: 73 });
    expect(servedAs({ portions: [portion('1 pieza', 1.2)] }, 24)).toMatchObject({ portion: null });
  });
  test('redondear nunca mueve el peso más de 12 %', async () => {
    await fc.assert(
      fc.property(fc.constantFrom(...library.filter((food) => food.portions?.length)), fc.integer({ min: 1, max: 1500 }), (food, grams) => {
        const served = servedAs(food, grams);
        expect(Math.abs(served.grams - grams)).toBeLessThanOrEqual(grams * 0.12 + 0.05);
      }),
    );
  });
});

test('el margen es de menos a más y redondo', () => {
  expect(plateRange(620)).toEqual([400, 960]);
  expect(plateRange(0)).toEqual([0, 0]);
});

test('solo entra una foto', () => {
  const photo = 'data:image/jpeg;base64,AAAA';
  expect(aiPlateSchema.safeParse({ photo }).success).toBe(true);
  expect(aiPlateSchema.safeParse({ photo: 'https://ejemplo.com/foto.jpg' }).success).toBe(false);
  expect(aiPlateSchema.safeParse({ photo, extra: 1 }).success).toBe(false);
});
