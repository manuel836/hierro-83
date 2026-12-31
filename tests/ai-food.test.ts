/** Escribir la comida: de los renglones del modelo a gramos de la biblioteca. */
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { amountOf, foodPrompt, listedFoods, readFoodLines } from '../lib/ai/food';
import type { FoodRow } from '../lib/foods/search';

const library: FoodRow[] = (
  JSON.parse(readFileSync(new URL('../data/foods-usda.json', import.meta.url), 'utf8')) as FoodRow[]
).map((food) => ({ ...food, id: food.slug!, user_id: null }));
const food = (slug: string) => library.find((f) => f.slug === slug)!;
const own = (n: number): FoodRow => ({
  id: `own-${n}`,
  user_id: 'u',
  name: `Receta ${n}`,
  source: 'custom',
  serving_g: 100,
  kcal: 100,
  protein_g: 10,
  carbs_g: 10,
  fat_g: 2,
});

describe('cantidades', () => {
  test.each([
    // Lo que dijo → alimento, cantidad, medida, gramos, ¿supuesto?
    ['3 huevos', 'huevo-pochado', 3, 'pieza', 150, false],
    ['200 g de pechuga', 'pollo-pechuga-sin-piel-asada', 200, 'g', 200, false],
    ['un cuarto de kilo', 'res-arrachera-inside-asada', 0.25, 'kg', 250, false],
    ['una coca de 600', 'refresco-cola', 600, 'ml', 600, false],
    ['una coca de 600, sin medida', 'refresco-cola', 600, 'pieza', 600, false],
    ['medio litro de leche', 'leche-entera', 0.5, 'litro', 500, false],
    ['taza y media de frijol', 'frijol-negro-cocido', 1.5, 'taza', 258, false],
    ['un bistec', 'res-pulpa-bola-asada', 1, 'pieza', 120, false],
    ['una lata de atún', 'atun-agua-lata', 1, 'lata', 100.1, false],
    ['dos tacos al pastor', 'taco-carne', 2, 'pieza', 150, false],
    ['una orden de tacos', 'taco-carne', 1, 'orden', 300, true],
    ['una orden, con los tacos ya contados', 'taco-carne', 5, 'orden', 375, true],
    ['una orden de papas', 'papas-fritas', 1, 'orden', 117, true],
    ['un plato de pozole', 'pozole', 1, 'plato', 490, false],
    ['un plato de arroz', 'arroz-blanco-cocido', 1, 'plato', 158, true],
    ['2 cucharadas de crema de cacahuate', 'crema-cacahuate', 2, 'cucharada', 32, false],
    ['una cucharadita de aceite', 'aceite-oliva', 1, 'cucharadita', 4.5, false],
    ['un puño de almendras', 'almendra-cruda', 1, 'puno', 28.4, false],
    ['frijoles, sin decir cuánto: media taza', 'frijol-negro-cocido', null, '', 86, true],
    ['arroz, sin decir cuánto: tres cuartos', 'arroz-blanco-cocido', null, '', 118.5, true],
    ['leche, sin decir cuánto: una taza', 'leche-entera', null, '', 249, true],
    ['galletas saladas, sin decir cuánto', 'galletas-saladas', null, '', 14.9, true],
    ['4 galletas saladas', 'galletas-saladas', 4, 'pieza', 11.9, false],
    ['dos rebanadas de pizza', 'pizza-pepperoni', 2, 'rebanada', 248, false],
    ['2 rebanadas de jamón', 'jamon-pavo', 2, 'rebanadas', 56, false],
  ])('%s', (_, slug, quantity, unit, grams, guessed) => {
    const amount = amountOf(food(slug), quantity, unit);
    expect(amount.grams).toBeCloseTo(grams, 0);
    expect(amount.guessed).toBe(guessed);
  });

  test('la talla que dijo gana; sin talla, la mediana', () => {
    const egg = food('huevo-entero-crudo');
    const label = (unit: string) => {
      const { portion } = amountOf(egg, 1, unit);
      return egg.portions![portion!].label;
    };
    expect(label('pieza')).toBe('1 pieza mediana');
    expect(label('pieza grande')).toBe('1 pieza grande');
  });

  test('un alimento propio va por su porción', () => {
    const powder = { ...own(1), serving_g: 30 };
    expect(amountOf(powder, 2, 'medida')).toEqual({ portion: null, amount: 60, grams: 60, guessed: false });
    expect(amountOf(powder, null, '')).toEqual({ portion: null, amount: 30, grams: 30, guessed: true });
    expect(amountOf(powder, 45, 'g')).toMatchObject({ grams: 45, guessed: false });
    // Una taza no es su porción: se supone y se dice.
    expect(amountOf(powder, 2, 'taza')).toMatchObject({ grams: 60, guessed: true });
  });

  test('una décima de cucharadita de cilantro no son cero gramos', () => {
    expect(amountOf(library.find(({ slug }) => slug === 'cilantro')!, 0.1, 'cucharadita').grams).toBe(0.1);
  });

  test('los gramos siempre salen de la porción elegida', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(...library),
        fc.option(fc.double({ min: 0.1, max: 40, noNaN: true }), { nil: null }),
        fc.constantFrom('', 'pieza', 'taza', 'vaso', 'plato', 'cucharada', 'cucharadita', 'puno', 'orden', 'lata', 'rebanada', 'medida', 'cosa rara'),
        (row, quantity, unit) => {
          const { portion, amount, grams } = amountOf(row, quantity, unit);
          expect(grams).toBeGreaterThan(0);
          const each = portion === null ? 1 : row.portions![portion].grams;
          expect(Math.abs(amount * each - grams)).toBeLessThanOrEqual(0.1);
        },
      ),
    );
  });
});

describe('renglones del modelo', () => {
  test('lee número, cantidad, medida y lo que dijo', () => {
    expect(readFoodLines('3 | 1.5 | Taza | taza y media de arroz\n0 | ? | ? | esquites', 10)).toEqual([
      { index: 2, quantity: 1.5, unit: 'taza', said: 'taza y media de arroz' },
      { index: null, quantity: null, unit: '', said: 'esquites' },
    ]);
  });

  test('entiende fracciones y comas', () => {
    expect(readFoodLines('1 | 1/2 | pieza | medio aguacate\n1 | 0,25 | kg | carne', 1).map((i) => i.quantity)).toEqual([0.5, 0.25]);
  });

  test('ignora lo que no tenga la forma pedida', () => {
    expect(readFoodLines('Claro, aquí está:\nnada\n| | |\n5 | 1 | pieza |', 10)).toEqual([]);
  });

  test('un número fuera de la lista es «no encontrado», no otro alimento', () => {
    expect(readFoodLines('999 | 1 | pieza | algo', 10)[0].index).toBeNull();
  });

  test('con cualquier texto devuelve pocos renglones y nunca lanza', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 400 }), (text) => {
        const items = readFoodLines(text, 5);
        expect(items.length).toBeLessThanOrEqual(25);
        for (const { index, quantity } of items) {
          expect(index === null || (index >= 0 && index < 5)).toBe(true);
          expect(quantity === null || quantity > 0).toBe(true);
        }
      }),
    );
  });
});

describe('lo que ve el modelo', () => {
  test('la biblioteca y hasta 80 propios; no los compartidos repetidos', () => {
    const old = { ...own(0), user_id: null, slug: null, name: 'Atún viejo' };
    const mine = Array.from({ length: 90 }, (_, i) => own(i + 1));
    const said = 'dos recetas y atún';
    const listed = listedFoods([old, ...library, ...mine], said);
    expect(listed).toHaveLength(listedFoods(library, said).length + 80);
    expect(listed.some((f) => f.name === 'Atún viejo')).toBe(false);
  });

  test('lo que se come cocido no se ofrece crudo, salvo que lo diga', () => {
    const slugs = (said: string) => new Set(listedFoods(library, said).map((food) => food.slug));
    const usual = slugs('150 g de salmón con arroz y una papa');
    for (const raw of ['salmon-atlantico-crudo', 'arroz-blanco-crudo', 'papa-cruda', 'res-sirloin-crudo', 'pollo-ala-cruda', 'clara-huevo-cruda']) {
      expect(usual.has(raw), raw).toBe(false);
      expect(slugs('200 g de arroz crudo').has(raw), raw).toBe(true);
    }
    expect(slugs('sashimi de salmón').has('salmon-atlantico-crudo')).toBe(true);
    // Lo pesó antes de cocerlo: con el cocido se anotaría la tercera parte de las calorías.
    for (const said of ['100 g de arroz en seco', '80 g de pasta sin cocer', '200 g de pollo antes de cocinar']) {
      expect(slugs(said).has('arroz-blanco-crudo'), said).toBe(true);
    }
    // Sin la cocida en la biblioteca, la cruda se queda: si no, no habría clara.
    const before = library.filter((food) => food.slug !== 'clara-huevo-cocida');
    expect(listedFoods(before, 'dos claras').some((food) => food.slug === 'clara-huevo-cruda')).toBe(true);
    // Lo que se come crudo, o solo está crudo, sigue.
    for (const kept of ['espinaca-cruda', 'platano', 'clara-huevo-cocida', 'mora-azul', 'calamar-crudo', 'salmon-silvestre-cocido']) {
      expect(usual.has(kept), kept).toBe(true);
    }
  });

  test('la fruta chica se cuenta por pieza, y sin cantidad es un puño', () => {
    const grams = (slug: string, count: number | null, unit: string) =>
      amountOf(library.find((food) => food.slug === slug)!, count, unit).grams;
    expect(grams('fresa', 5, 'pieza')).toBe(60);
    expect(grams('zarzamora', 5, 'pieza')).toBe(25);
    expect(grams('frambuesa', 10, 'pieza')).toBe(19);
    for (const slug of ['fresa', 'zarzamora', 'frambuesa', 'mora-azul', 'cereza']) {
      expect(grams(slug, null, ''), slug).toBeGreaterThan(50);
    }
  });

  test('de los propios solo viajan los que se parecen a lo que escribió', () => {
    const mine = ['Licuado para la diabetes', 'Choco milk', 'Pan de mi mamá', 'Proteína Gold'].map((name, i) => ({
      ...own(i),
      name,
    }));
    const sent = (said: string) =>
      listedFoods([...library, ...mine], said)
        .filter((f) => f.user_id !== null)
        .map((f) => f.name);
    expect(sent('3 huevos con frijoles y café')).toEqual([]);
    expect(sent('un CHOCO y dos panes')).toEqual(['Choco milk', 'Pan de mi mamá']);
    expect(sent('la proteina de siempre')).toEqual(['Proteína Gold']);
    // «de», «la» y «mi» no cuentan como parecido.
    expect(sent('arroz de la olla de mi tía')).toEqual([]);
  });

  test('el ejemplo usa los números de esta lista', () => {
    const prompt = foodPrompt(library);
    const n = library.findIndex((f) => f.slug === 'tortilla-maiz-comercial') + 1;
    expect(prompt).toContain(`${n} | 4 | pieza | 4 tortillas`);
    expect(prompt).toContain(`\n${n} ${food('tortilla-maiz-comercial').name}`);
  });
});
