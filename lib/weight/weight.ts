/**
 * Peso y progreso — Hierro 83 (T7, S16, F05).
 *
 * Funciones puras, sin red. La regla dura del producto vive
 * aquí, no en la pantalla: un día sin pesaje NUNCA es cero y
 * nunca cuenta en una media. Un null en la lista es "día sin
 * pesaje". El eje de la gráfica nunca empieza en cero: el
 * dominio se calcula desde los puntos y la meta, con 1 kg de
 * margen, para no exagerar la bajada.
 *
 * Meta de Manuel (plan v3.1): 90 → 83 kg.
 */

export const START_WEIGHT_KG = 90;
export const GOAL_WEIGHT_KG = 83;

export interface WeightPoint {
  logDate: string;
  weightKg: number;
}

export interface WeightPointWithMean extends WeightPoint {
  /** Media de los pesajes de los 7 días previos (incluido este). */
  mean7: number | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Fecha `YYYY-MM-DD` a días desde epoch (UTC), para restar fechas. */
function toDays(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Media de varios pesajes. `null` = día sin pesaje: no cuenta
 * ni como cero ni como día. Sin pesajes, no hay media (null).
 * Plan T7, paso 1a: weeklyMean([90, 89.5, null, null, 89]) = 89.5.
 */
export function weeklyMean(values: Array<number | null>): number | null {
  const counted = values.filter((v): v is number => v !== null);
  if (counted.length === 0) return null;
  return round2(counted.reduce((a, b) => a + b, 0) / counted.length);
}

/**
 * Media móvil de 7 días por punto: cada punto promedia los
 * pesajes de los 7 días previos, incluido él mismo. Los días
 * sin pesaje no aparecen en la lista y no cuentan.
 */
export function rollingMean7(points: WeightPoint[]): WeightPointWithMean[] {
  const sorted = [...points].sort((a, b) =>
    a.logDate.localeCompare(b.logDate),
  );
  return sorted.map((point) => {
    const day = toDays(point.logDate);
    const window = sorted.filter(
      (p) => toDays(p.logDate) <= day && toDays(p.logDate) >= day - 6,
    );
    return {
      ...point,
      mean7: weeklyMean(window.map((p) => p.weightKg)),
    };
  });
}

/**
 * Dominio del eje de peso de la gráfica. Envuelve los puntos
 * y la meta, con 1 kg de margen arriba y abajo. Nunca empieza
 * en cero (ni siquiera cerca): el mínimo es al menos 1.
 */
export function chartDomain(
  points: WeightPoint[],
  goalKg: number = GOAL_WEIGHT_KG,
): { min: number; max: number } {
  const weights = [...points.map((p) => p.weightKg), goalKg, START_WEIGHT_KG];
  return {
    min: Math.max(1, Math.floor(Math.min(...weights) - 1)),
    max: Math.ceil(Math.max(...weights) + 1),
  };
}

/**
 * Avance hacia la meta, en %, recortado a 0–100. En el peso
 * inicial es 0 %, en la meta es 100 %.
 */
export function progressToGoal(
  startKg: number,
  currentKg: number,
  goalKg: number,
): number {
  if (startKg === goalKg) return currentKg <= goalKg ? 100 : 0;
  const pct = ((startKg - currentKg) / (startKg - goalKg)) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10;
}
