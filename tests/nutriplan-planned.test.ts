import { describe, expect, it } from 'vitest';
import { plannedAs } from '../lib/nutriplan/planned';
import type { FoodRole, MenuMeal } from '../lib/nutriplan/types';

const meal = (slot: string, ...items: [string, FoodRole][]) =>
  ({
    slot,
    items: items.map(([slug, role]) => ({ slug, role, macros: { kcal: slug.startsWith('aceite') ? 90 : 400 / items.filter(([one]) => !one.startsWith('aceite')).length } })),
  }) as unknown as MenuMeal;
const seen = (...slugs: string[]) => slugs.map((slug) => ({ slug, kcal: 400 / slugs.length }));
const slotOf = (slugs: string[], ...meals: MenuMeal[]) => plannedAs(seen(...slugs), meals)?.slot ?? null;

const picadillo = meal('comida', ['pollo-pechuga', 'protein'], ['papa-cocida', 'carb'], ['jitomate', 'vegetable'], ['aceite-oliva', 'fat']);
const salad = meal('cena', ['pollo-pechuga', 'protein'], ['lechuga', 'vegetable'], ['jitomate', 'vegetable']);

describe('plannedAs: si la foto es una comida del menú', () => {
  it('misma proteína y misma guarnición, aunque no se vea lo demás', () => {
    expect(slotOf(['pollo-muslo', 'papa'], picadillo)).toBe('comida');
  });

  it('con otra guarnición o con otra carne no es', () => {
    expect(slotOf(['pollo-pechuga', 'arroz-blanco', 'jitomate'], picadillo)).toBeNull();
    expect(slotOf(['res-molida', 'papa-cocida', 'jitomate'], picadillo)).toBeNull();
    expect(slotOf(['pollo-pechuga', 'papa-cocida', 'res-molida'], picadillo)).toBeNull();
  });

  it('con una sola principal hace falta la mitad de lo demás', () => {
    const eggs = meal('desayuno', ['huevo-entero', 'protein'], ['jitomate', 'vegetable'], ['cebolla', 'vegetable']);
    expect(slotOf(['huevo-entero', 'jitomate'], eggs)).toBe('desayuno');
    expect(slotOf(['huevo-entero'], eggs)).toBeNull();
  });

  it('ensalada con pollo', () => {
    expect(slotOf(['pavo', 'espinaca'], salad)).toBe('cena');
    expect(slotOf(['pollo-pechuga'], salad)).toBeNull();
    expect(slotOf(['lechuga', 'jitomate'], salad)).toBeNull();
  });

  it('salmón por tilapia y camote por papa cuentan', () => {
    const fish = meal('comida', ['tilapia', 'protein'], ['papa-cocida', 'carb']);
    expect(slotOf(['salmon', 'camote'], fish)).toBe('comida');
  });

  it('con empate no adivina', () => {
    const dinner = meal('cena', ['pollo-pechuga', 'protein'], ['papa-cocida', 'carb'], ['jitomate', 'vegetable']);
    expect(slotOf(['pollo-pechuga', 'papa-cocida', 'jitomate'], picadillo, dinner)).toBeNull();
  });

  it('preparado de otra forma es otra comida', () => {
    const rice = meal('comida', ['pollo-pechuga', 'protein'], ['arroz-blanco', 'carb'], ['brocoli', 'vegetable']);
    expect(slotOf(['pollo-frito', 'arroz-blanco', 'brocoli'], rice)).toBeNull();
    expect(slotOf(['pollo-mole', 'arroz-con-leche'], rice)).toBeNull();
    expect(slotOf(['milanesa-res', 'arroz-blanco'], rice)).toBeNull();
    const eggs = meal('desayuno', ['huevo-entero', 'protein'], ['pan-integral', 'carb']);
    expect(slotOf(['huevo-entero', 'pan-dulce'], eggs)).toBeNull();
    // Refritos siguen siendo frijoles.
    expect(slotOf(['huevo-entero', 'frijol-refrito-lata'], meal('cena', ['huevo-entero', 'protein'], ['frijol-negro', 'carb']))).toBe('cena');
  });

  it('si sobra comida de verdad, no es; un pan o un aderezo sí se permite', () => {
    const rice = meal('comida', ['pollo-pechuga', 'protein'], ['arroz-blanco', 'carb']);
    const plate = (extra: number) => [{ slug: 'pollo-pechuga', kcal: 200 }, { slug: 'arroz-blanco', kcal: 200 }, { slug: 'refresco-cola', kcal: extra }];
    expect(plannedAs(plate(100), [rice])?.slot).toBe('comida');
    expect(plannedAs(plate(200), [rice])).toBeNull();
  });

  it('un plato mucho más grande o más chico que el del plan tampoco', () => {
    const rice = meal('comida', ['pollo-pechuga', 'protein'], ['arroz-blanco', 'carb']);
    const plate = (kcal: number) => [{ slug: 'pollo-pechuga', kcal: kcal / 2 }, { slug: 'arroz-blanco', kcal: kcal / 2 }];
    expect([100, 200, 700, 900].map((kcal) => plannedAs(plate(kcal), [rice])?.slot ?? null)).toEqual([null, 'comida', 'comida', null]);
  });
});
