/**
 * Totales y estado del diario de nutrición — Hierro 83 (T6, F02).
 *
 * Funciones puras, sin red. La regla dura del producto vive
 * aquí, no en la pantalla: un día sin registros NO es cero.
 * Las medias excluyen los días sin registro (un null en la
 * lista es "día sin registros", nunca 0 kcal).
 *
 * Estado del día (por kcal frente al objetivo, banda ±5 %):
 * - 'empty': sin registros (o totales todos a cero).
 * - 'under': por debajo del 95 % del objetivo.
 * - 'on-target': entre el 95 % y el 105 % del objetivo.
 * - 'over': por encima del 105 % del objetivo.
 * El día A del plan (2,624 de 2,600 kcal, 100.9 %) es on-target.
 */
import { scaleFoodMacros, type FoodRow } from '../foods/search';
import type { NutritionTarget } from '../foods/store';

export interface MacroTotals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export type DayStatus = 'under' | 'on-target' | 'over' | 'empty';

export const EMPTY_TOTALS: MacroTotals = {
  kcal: 0,
  proteinG: 0,
  carbsG: 0,
  fatG: 0,
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Suma los macros de los registros de un día. */
export function sumDayTotals(logs: MacroTotals[]): MacroTotals {
  const totals = logs.reduce(
    (acc, log) => ({
      kcal: acc.kcal + log.kcal,
      proteinG: acc.proteinG + log.proteinG,
      carbsG: acc.carbsG + log.carbsG,
      fatG: acc.fatG + log.fatG,
    }),
    { ...EMPTY_TOTALS },
  );
  return {
    kcal: round2(totals.kcal),
    proteinG: round2(totals.proteinG),
    carbsG: round2(totals.carbsG),
    fatG: round2(totals.fatG),
  };
}

/** Totales de un alimento para N porciones (recálculo antes de guardar). */
export function logTotalsFor(food: FoodRow, servings: number): MacroTotals {
  return scaleFoodMacros(food, servings);
}

/**
 * Estado del día. Acepta los totales o la lista de registros
 * (una lista vacía es un día sin registros, no 0 kcal).
 */
export function dayStatus(
  input: MacroTotals | MacroTotals[],
  target: NutritionTarget,
): DayStatus {
  const totals = Array.isArray(input) ? sumDayTotals(input) : input;
  if (
    totals.kcal === 0 &&
    totals.proteinG === 0 &&
    totals.carbsG === 0 &&
    totals.fatG === 0
  ) {
    return 'empty';
  }
  const ratio = totals.kcal / target.kcal;
  if (ratio < 0.95) return 'under';
  if (ratio > 1.05) return 'over';
  return 'on-target';
}

/**
 * Media de varios días. `null` = día sin registros: no cuenta
 * ni como cero ni como día. Devuelve la media y cuántos días
 * contaron, para que la pantalla lo diga ("media de 5 días").
 */
export function meanOverDays(days: Array<MacroTotals | null>): {
  mean: MacroTotals;
  daysCounted: number;
} {
  const counted = days.filter((d): d is MacroTotals => d !== null);
  if (counted.length === 0) {
    return { mean: { ...EMPTY_TOTALS }, daysCounted: 0 };
  }
  const sum = sumDayTotals(counted);
  const n = counted.length;
  return {
    mean: {
      kcal: round2(sum.kcal / n),
      proteinG: round2(sum.proteinG / n),
      carbsG: round2(sum.carbsG / n),
      fatG: round2(sum.fatG / n),
    },
    daysCounted: n,
  };
}

/** Porcentaje de un macro frente a su objetivo, recortado a 100 para la barra. */
export function macroPercent(value: number, target: number): number {
  if (!target || target <= 0) return 0;
  return Math.min(100, Math.round((value / target) * 100));
}

/** Anotar al gramo no es realista: con 10 % de diferencia, un macro ya está cumplido. */
const MACRO_MARGIN = 0.1;
export type Macro = 'protein' | 'carbs' | 'fat';

/**
 * Cómo va un macro contra SU meta; las calorías van aparte (`dayStatus`): se puede cerrar el día en
 * calorías con el doble de grasa. La proteína de más no es pasarse.
 */
export function macroState(macro: Macro, value: number, goal: number): 'under' | 'met' | 'over' {
  if (!(goal > 0) || value < goal * (1 - MACRO_MARGIN)) return 'under';
  return macro !== 'protein' && value > goal * (1 + MACRO_MARGIN) ? 'over' : 'met';
}

/** kcal que suman los macros (4/4/9). */
export function macroKcal(t: NutritionTarget): number {
  return Math.round(t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9);
}

/** Los macros se apartan más de 5 % de las kcal del objetivo. */
export function macrosMismatch(t: NutritionTarget): boolean {
  return t.kcal > 0 && Math.abs(macroKcal(t) - t.kcal) / t.kcal > 0.05;
}
