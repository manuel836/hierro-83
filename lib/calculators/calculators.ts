/**
 * Calculadoras puras — Hierro 83 (T12).
 *
 * Todo cálculo es una función pura, sin base ni sesión:
 * la ruta /api/calculators las expone y CalculatorSheet las
 * muestra en la sesión. Reglas duras:
 * - platesFor devuelve los discos DE UN LADO: suman weightKg / 2.
 *   weightKg es la carga de discos; la barra la resta quien llama
 *   (20 kg olímpica). Primero se intenta con un disco de cada
 *   denominación por lado; si así no sale exacto, se repiten
 *   discos de mayor a menor y gana la opción con menos faltante
 *   (en empate, la de uno de cada uno).
 * - 1RM estimado solo Brzycki (lib/prs/brzycki.ts), reps 1–10.
 * - TDEE Mifflin-St Jeor; sin sexo ni actividad se asume hombre
 *   activo (6 días/semana, el caso de Manuel).
 */

export const DEFAULT_PLATES_KG = [25, 20, 15, 10, 5, 2.5, 1.25];

/** Barra olímpica del gimnasio, en kg. */
export const BAR_KG = 20;

/** Tope para repetir discos: la ruta no acota el peso pedido. */
const MAX_REPEAT_SIDE_CENTS = 500 * 100;

/** Llena un lado de mayor a menor; `repeat` permite repetir discos. */
function fillSide(sideCents: number, sorted: number[], repeat: boolean) {
  let missing = sideCents;
  const plates: number[] = [];
  for (const plate of sorted) {
    const plateCents = Math.round(plate * 100);
    while (plateCents > 0 && missing >= plateCents) {
      plates.push(plate);
      missing -= plateCents;
      if (!repeat) break;
    }
  }
  return { plates, missing };
}

/** Discos de un lado para una carga de discos, en orden descendente. */
export function platesFor(
  weightKg: number,
  availablePlates: number[] = DEFAULT_PLATES_KG,
  barKg = 0,
): number[] {
  if (!Number.isFinite(weightKg) || !Number.isFinite(barKg)) return [];
  const plateLoadKg = weightKg - barKg;
  if (plateLoadKg <= 0) return [];
  // Céntimos para no acumular error de coma flotante (2.5, 1.25).
  const sideCents = Math.round((plateLoadKg / 2) * 100);
  const sorted = [...availablePlates].sort((a, b) => b - a);
  const single = fillSide(sideCents, sorted, false);
  if (single.missing === 0 || sideCents > MAX_REPEAT_SIDE_CENTS) {
    return single.plates;
  }
  const repeated = fillSide(sideCents, sorted, true);
  return repeated.missing < single.missing ? repeated.plates : single.plates;
}

export interface WarmupSet {
  percent: number;
  reps: number;
  weightKg: number;
}

/** Rampa de calentamiento: 40% x 5, 60% x 3, 80% x 1. */
export function warmupSets(oneRmKg: number): WarmupSet[] {
  if (!Number.isFinite(oneRmKg) || oneRmKg <= 0) return [];
  const ramp: Array<{ percent: number; reps: number }> = [
    { percent: 40, reps: 5 },
    { percent: 60, reps: 3 },
    { percent: 80, reps: 1 },
  ];
  return ramp.map(({ percent, reps }) => ({
    percent,
    reps,
    weightKg: roundToNearest2_5((oneRmKg * percent) / 100),
  }));
}

function roundToNearest2_5(weightKg: number): number {
  return Math.round(weightKg / 2.5) * 2.5;
}

/** Peso para un porcentaje del 1RM. */
export function percentOfOneRm(oneRmKg: number, percent: number): number {
  if (!Number.isFinite(oneRmKg) || !Number.isFinite(percent)) return 0;
  if (oneRmKg <= 0 || percent <= 0) return 0;
  return (oneRmKg * percent) / 100;
}

/** Volumen de una lista de series: suma de peso x reps. */
export function volumeOf(
  sets: Array<{ weightKg: number; reps: number }>,
): number {
  return sets.reduce((total, s) => total + s.weightKg * s.reps, 0);
}

export type Sex = 'male' | 'female';
export type ActivityLevel =
  | 'sedentary'
  | 'light'
  | 'moderate'
  | 'active'
  | 'veryActive';

const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  veryActive: 1.9,
};

export interface TdeeInput {
  sex?: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity?: ActivityLevel;
}

/**
 * TDEE Mifflin-St Jeor. Sin sexo: hombre; sin actividad: activo.
 * Para Manuel (23 años, 170 cm, 90 kg): BMR 1852.5 x 1.725 =
 * 3195.4 kcal, dentro del 3000–3400 del plan v3.1.
 */
export function tdeeMifflin(input: TdeeInput): number {
  const { sex = 'male', age, heightCm, weightKg, activity = 'active' } =
    input;
  if (
    !Number.isFinite(age) ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(weightKg)
  ) {
    throw new Error('invalid_tdee_input');
  }
  if (age < 10 || age > 100 || heightCm < 100 || heightCm > 250) {
    throw new Error('invalid_tdee_input');
  }
  if (weightKg < 30 || weightKg > 300) {
    throw new Error('invalid_tdee_input');
  }
  const bmr =
    10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
  return bmr * ACTIVITY_FACTORS[activity];
}

/** Presets sobre un TDEE: déficit -500, mantenimiento, superávit +300. */
export function tdeePresets(tdee: number): {
  cut: number;
  maintain: number;
  bulk: number;
} {
  const round5 = (v: number) => Math.round(v / 5) * 5;
  return {
    cut: round5(tdee - 500),
    maintain: round5(tdee),
    bulk: round5(tdee + 300),
  };
}

/** Objetivo de agua: 35 ml por kg de peso corporal. */
export function waterGoalMl(weightKg: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  return Math.round(weightKg * 35);
}
