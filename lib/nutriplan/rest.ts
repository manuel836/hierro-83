/**
 * Cuánto les toca a las comidas que faltan cuando una fue otra cosa. Puro.
 * El porqué está en docs/evidencia-nutricion.md; los topes son criterio nuestro.
 */
import type { NutritionTarget } from '../foods/store';

/** Una comida nunca baja de dos tercios de lo que llevaba: la cena no paga los tacos. */
export const LEAST = 2 / 3;
export const MOST = 1.5;
/** Con más de esta parte de sus calorías en proteína, una comida se vuelve puro pollo. */
const PROTEIN_SHARE = 0.45;

export const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
/** Cuánto cabe de algo contra lo que ya llevaba, entre sus topes. */
const room = (left: number, planned: number, low: number, high: number) =>
  planned > 0 ? clamp(left / planned, low, high) : 1;

/** Margen de un día cerca de su meta: en calorías, y la parte de la proteína que basta. */
const KCAL_MARGIN = 0.07;
const PROTEIN_ENOUGH = 0.9;
/** Acomodar el día nunca deja la proteína debajo de esta parte, si ya la alcanzaba. */
export const PROTEIN_FLOOR = 0.86;

export const nearKcal = (total: NutritionTarget, target: NutritionTarget): boolean =>
  Math.abs(target.kcal - total.kcal) <= target.kcal * KCAL_MARGIN;
export const enoughProtein = (total: NutritionTarget, target: NutritionTarget): boolean =>
  total.proteinG >= target.proteinG * PROTEIN_ENOUGH;
export const onTarget = (total: NutritionTarget, target: NutritionTarget): boolean =>
  nearKcal(total, target) && enoughProtein(total, target);

/** Qué tan lejos queda un día de su meta: en calorías, más la proteína que le falta. */
export const distance = (total: NutritionTarget, target: NutritionTarget): number =>
  Math.abs(target.kcal - total.kcal) / target.kcal +
  Math.max(0, PROTEIN_ENOUGH - total.proteinG / target.proteinG);

/**
 * Por cuánto se multiplica cada cosa de lo que falta. La proteína solo baja si la
 * del día ya está, y no menos de `leastProtein`; el carbohidrato y la grasa ceden,
 * más el que ya se comió de sobra.
 */
export function scaleFor(left: NutritionTarget, planned: NutritionTarget, leastProtein = LEAST): NutritionTarget {
  const kcal = room(left.kcal, planned.kcal, LEAST, MOST);
  const [protein, carbs, fat] = [planned.proteinG * 4, planned.carbsG * 4, planned.fatG * 9];
  const budget = (protein + carbs + fat) * kcal;
  const proteinG = Math.min(
    room(left.proteinG, planned.proteinG, leastProtein, MOST),
    protein > 0 ? Math.max(1, (budget * PROTEIN_SHARE) / protein) : 1,
  );
  const carbsG = room(left.carbsG, planned.carbsG, 0.5, 2);
  const fatG = room(left.fatG, planned.fatG, 0.5, 2);
  const others = carbs * carbsG + fat * fatG;
  const fill = others >= 1 ? Math.max(0, budget - protein * proteinG) / others : 1;
  return { kcal, proteinG, carbsG: carbsG * fill, fatG: fatG * fill };
}
