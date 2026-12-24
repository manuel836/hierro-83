import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalize } from '../lib/foods/search';

interface LibraryFood {
  slug: string;
  name: string;
  category: string;
  serving_g: number;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  micronutrients: Record<'fiber_g' | 'sugar_g' | 'sodium_mg', number | null>;
  portions: Array<{ label: string; grams: number }>;
  fdcId: number;
  fdcDescription: string;
}

const foods: LibraryFood[] = JSON.parse(
  readFileSync(new URL('../data/foods-usda.json', import.meta.url), 'utf8'),
);

const CATEGORIES = [
  'Carnes y aves',
  'Pescados y mariscos',
  'Huevo y lácteos',
  'Leguminosas',
  'Cereales y tubérculos',
  'Tortillas y pan',
  'Frutas',
  'Verduras',
  'Grasas y semillas',
  'Bebidas',
  'Dulces',
  'Preparados',
];

// El alcohol aporta 7 kcal/g y no es proteína, carbohidrato ni grasa. La
// cocoa es casi 60 % carbohidrato y fibra poco digeribles, y USDA le aplica
// factores propios muy por debajo de 4/4/9. A la proteína de soya aislada le
// asigna 3.47 kcal/g en lugar de 4.
const NOT_ATWATER = [
  'cerveza',
  'cerveza-light',
  'vino-tinto',
  'destilado',
  'margarita',
  'cocoa',
  'proteina-soya',
];

describe('biblioteca de alimentos de USDA', () => {
  it('tiene al menos 220 filas', () => {
    expect(foods.length).toBeGreaterThanOrEqual(220);
  });

  it('no repite slug, nombre ni alimento de USDA', () => {
    const unique = (values: unknown[]) => new Set(values).size;
    expect(unique(foods.map((f) => f.slug))).toBe(foods.length);
    expect(unique(foods.map((f) => normalize(f.name)))).toBe(foods.length);
    expect(unique(foods.map((f) => f.fdcId))).toBe(foods.length);
  });

  it('usa categorías válidas, todas con algún alimento', () => {
    expect(new Set(foods.map((f) => f.category))).toEqual(new Set(CATEGORIES));
  });

  it('expresa todo por 100 g, sin valores negativos', () => {
    for (const food of foods) {
      expect(food.serving_g, food.slug).toBe(100);
      const macros = [food.kcal, food.protein_g, food.carbs_g, food.fat_g];
      for (const value of macros) {
        expect(Number.isFinite(value) && value >= 0, food.slug).toBe(true);
      }
      for (const value of Object.values(food.micronutrients)) {
        expect(value === null || value >= 0, food.slug).toBe(true);
      }
      expect(food.protein_g + food.carbs_g + food.fat_g, food.slug).toBeLessThanOrEqual(105);
    }
  });

  it('las kcal concuerdan con 4/4/9', () => {
    for (const food of foods.filter((f) => !NOT_ATWATER.includes(f.slug))) {
      const full = 4 * food.protein_g + 4 * food.carbs_g + 9 * food.fat_g;
      // La fibra va dentro de los carbohidratos y aporta entre 0 y 4 kcal/g.
      const low = full - 4 * (food.micronutrients.fiber_g ?? 0);
      // USDA usa factores propios de cada alimento en lugar de 4/4/9.
      const tolerance = Math.max(20, food.kcal * 0.12);
      expect(food.kcal, food.slug).toBeGreaterThanOrEqual(low - tolerance);
      expect(food.kcal, food.slug).toBeLessThanOrEqual(full + tolerance);
    }
  });

  it('una fracción de taza pesa su fracción, no la taza entera', () => {
    const grams = (slug: string, label: string) =>
      foods.find((f) => f.slug === slug)?.portions.find((p) => p.label === label)?.grams;
    // USDA: 0.33 taza de suero = 32 g; 0.5 taza de pepino = 52 g; 0.5 de ricotta = 129 g.
    expect(grams('proteina-suero', '1 medida (1/3 taza)')).toBe(32);
    expect(grams('pepino', '1/2 taza rebanadas')).toBe(52);
    expect(grams('queso-ricotta', '1/2 taza')).toBe(129);
  });

  it('las porciones tienen etiqueta y gramos mayores que cero', () => {
    for (const food of foods) {
      for (const portion of food.portions) {
        expect(portion.label, food.slug).not.toBe('');
        expect(portion.grams, food.slug).toBeGreaterThan(0);
      }
    }
  });
});
