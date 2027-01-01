/**
 * 1RM estimado (Brzycki) y rangos de reps — Hierro 83 (T4, F03).
 *
 * Brzycki: 1RM ≈ peso × 36 / (37 − reps), solo para reps 1–10.
 * Fuera de ese rango no hay estimación: un 1RM estimado a 12
 * reps no es un dato, es una extrapolación, y la app no la hace.
 *
 * La banca es sin pausa controlada (plan v3.1 de Manuel): su
 * 1RM estimado nunca se presenta como 1RM de competencia.
 * La etiqueta vive aquí, no en la pantalla, para que ningún
 * componente pueda olvidarla.
 */

export type RepRange = '1' | '2-3' | '4-6' | '7-10' | '11+';

/** Orden canónico de los rangos (para listar PRs). */
export const REP_RANGE_ORDER: RepRange[] = ['1', '2-3', '4-6', '7-10', '11+'];

/** Rango de reps al que pertenece un número de reps. */
export function repRangeOf(reps: number): RepRange {
  if (reps <= 1) return '1';
  if (reps <= 3) return '2-3';
  if (reps <= 6) return '4-6';
  if (reps <= 10) return '7-10';
  return '11+';
}

/**
 * 1RM estimado Brzycki. null fuera de reps 1–10 o con peso
 * no positivo: la app no inventa un 1RM donde no lo hay.
 */
export function estimateOneRepMax(
  weightKg: number,
  reps: number,
): number | null {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps)) return null;
  if (weightKg <= 0) return null;
  if (reps < 1 || reps > 10) return null;
  return (weightKg * 36) / (37 - reps);
}

/** Más reserva que esta ya no se cuenta: tan lejos del fallo nadie sabe cuántas le quedan. */
const MAX_RIR = 4;

/**
 * El máximo estimado de una serie, con las repeticiones que le quedaban y sin pasar de 10, donde acaba
 * la fórmula: si no, un mes lejos del fallo parecería un retroceso. Es el que se enseña en toda la app.
 */
export function estimateWithReserve(weightKg: number, reps: number, rir: number | null | undefined): number | null {
  if (!(reps >= 1)) return null;
  const toFailure = reps > 10 ? reps : Math.min(10, reps + Math.min(MAX_RIR, Math.max(0, rir ?? 0)));
  return estimateOneRepMax(weightKg, toFailure);
}

/** Nombre exacto del ejercicio de banca en la semilla (T1). */
export const BENCH_PRESS_NAME = 'Press de banca';

/** ¿Es este ejercicio la banca (comparación insensible a mayúsculas)? */
export function isBenchPressName(exerciseName: string): boolean {
  return exerciseName.trim().toLowerCase() === BENCH_PRESS_NAME.toLowerCase();
}

/**
 * Aviso que acompaña a cualquier 1RM estimado de banca, o null
 * para los demás ejercicios.
 */
export function benchPressDisclaimer(exerciseName: string): string | null {
  if (!isBenchPressName(exerciseName)) return null;
  return 'estimado, sin pausa controlada — no es 1RM de competencia';
}
