/**
 * ¿Cuadran los valores de un alimento? Sirve para notar un decimal perdido, kJ en vez de kcal o valores
 * de porciones distintas. Puro.
 */
import { macroKcal } from '../nutrition/totals';

/** Las etiquetas redondean, y la fibra, el alcohol y los edulcorantes cuentan distinto. */
const SLACK = 0.2;
const SLACK_KCAL = 25;

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** Suman más que lo que pesa: son de otra cantidad. Con holgura, porque cada valor viene redondeado. */
export const tooHeavy = ({ protein, carbs, fat }: Omit<Macros, 'kcal'>, grams: number): boolean =>
  protein + carbs + fat > grams * 1.05 + 1;

/** Las kcal que saldrían de los gramos, si no se parecen a las escritas; null si cuadran. */
export function energyMismatch({ kcal, protein, carbs, fat }: Macros): number | null {
  const expected = macroKcal({ kcal, proteinG: protein, carbsG: carbs, fatG: fat });
  return Math.abs(kcal - expected) > Math.max(SLACK_KCAL, SLACK * Math.max(kcal, expected)) ? expected : null;
}
