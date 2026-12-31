/** ¿Lo que se vio en la foto es una comida del menú de hoy? Lo decide la app; el plan no se manda a la IA. Puro. */
import type { MenuMeal } from './types';

/** Un alimento reconocido, con las calorías de lo que se ve. */
export interface Spotted {
  slug: string;
  kcal: number;
}

/** Lo que en una foto se confunde entre sí cuenta como lo mismo. */
const LOOKALIKE: Record<string, string> = {
  salmon: 'pescado', tilapia: 'pescado', huachinango: 'pescado', bagre: 'pescado',
  pavo: 'pollo', tinga: 'pollo', picadillo: 'res', albondigas: 'res', carnitas: 'cerdo',
  clara: 'huevo', huevos: 'huevo', requeson: 'queso', frijoles: 'frijol',
  lechuga: 'hojas', espinaca: 'hojas', ensalada: 'hojas', acelga: 'hojas', quelite: 'hojas', verdolaga: 'hojas', col: 'hojas',
  papas: 'papa', camote: 'papa', espagueti: 'pasta', fideo: 'pasta', totopos: 'tostada', bolillo: 'pan',
};
/** Preparado así ya es otra cosa: pollo frito no es pollo asado, ni arroz con leche, arroz. */
const ANOTHER = /-(frit[oa]s?|empanizad[oa]|mole|dulce|chocolate|condensada|con-leche)(-|$)/;

export function familyOf(slug: string): string {
  if (ANOTHER.test(slug)) return slug;
  const [first] = slug.split('-');
  return LOOKALIKE[first] ?? first;
}

/** De lo que se ve, lo que puede no venir en esa comida: un aderezo, un pan. Con más, es otra. */
const EXTRA = 0.25;
/** Con un plato mucho mayor o menor que el del menú, sus gramos tampoco servirían. */
const SIZE = [0.35, 2] as const;
/** El aceite nunca se ve bien: ni falta ni sobra. */
const isOil = ({ slug }: { slug: string }) => familyOf(slug) === 'aceite';

/** La comida del menú que se parece a lo que se vio; null si ninguna o si hay duda. */
export function plannedAs(seen: Spotted[], meals: MenuMeal[]): MenuMeal | null {
  const visible = seen.filter((food) => !isOil(food));
  const there = new Set(visible.map(({ slug }) => familyOf(slug)));
  const total = visible.reduce((sum, { kcal }) => sum + kcal, 0);
  const scored = meals.flatMap((meal) => {
    // Aceite, semillas y crema casi nunca se ven servidos.
    const shown = meal.items.filter(({ role }) => role !== 'fat');
    const has = ({ slug }: { slug: string }) => there.has(familyOf(slug));
    const main = shown.filter(({ role }) => role === 'protein' || role === 'carb');
    const sides = shown.filter(({ role }) => role !== 'protein' && role !== 'carb');
    if (shown.length < 2 || !main.length || !main.every(has)) return [];
    const matched = sides.filter(has).length;
    // Carne y guarnición iguales ya dicen qué comida es; con una sola, hace falta la mitad de lo demás.
    const both = main.some(({ role }) => role === 'protein') && main.some(({ role }) => role === 'carb');
    if (!both && matched * 2 < sides.length) return [];
    const own = new Set(meal.items.map(({ slug }) => familyOf(slug)));
    const extra = visible.reduce((sum, { slug, kcal }) => sum + (own.has(familyOf(slug)) ? 0 : kcal), 0);
    if (extra > total * EXTRA) return [];
    const size = total / meal.items.reduce((sum, item) => sum + (isOil(item) ? 0 : item.macros.kcal), 0);
    if (size < SIZE[0] || size > SIZE[1]) return [];
    return [{ meal, score: (main.length + matched) / shown.length + (main.length + matched) / 100 }];
  });
  scored.sort((a, b) => b.score - a.score);
  if (scored.length > 1 && scored[0].score === scored[1].score) return null;
  return scored[0]?.meal ?? null;
}
