/**
 * Ayudas de presentación para ProgressChart — Hierro 83 (T4, S16).
 *
 * Puras y testeables: la gráfica ordena los PRs por rango
 * (1, 2–3, 4–6, 7–10, 11+) y dibuja cada barra en proporción
 * al PR más pesado. Nada de color como única señal: cada barra
 * lleva su texto (peso × reps y 1RM estimado).
 */
import { REP_RANGE_ORDER, type RepRange } from './brzycki';

/** PRs ordenados por rango, del más bajo al más alto. */
export function sortPrsByRange<T extends { repRange: RepRange }>(
  prs: T[],
): T[] {
  return [...prs].sort(
    (a, b) =>
      REP_RANGE_ORDER.indexOf(a.repRange) -
      REP_RANGE_ORDER.indexOf(b.repRange),
  );
}

/**
 * Ancho de barra (0–100) en proporción al PR más pesado.
 * Un PR con peso no se dibuja con ancho 0: mínimo visible 4.
 */
export function prBarWidth(weightKg: number, maxWeightKg: number): number {
  if (maxWeightKg <= 0 || weightKg <= 0) return 0;
  return Math.max(4, Math.round((weightKg / maxWeightKg) * 100));
}

/** El PR más pesado de una lista (para escalar las barras). */
export function maxPrWeight(prs: Array<{ weightKg: number }>): number {
  return prs.reduce((max, pr) => Math.max(max, pr.weightKg), 0);
}
