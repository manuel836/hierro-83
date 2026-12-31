/**
 * Cuántas calorías gasta la persona: la ecuación oficial, su propio dato o lo
 * que se deduce de su registro y su peso. Puro, sin red.
 */
import { leanShift, neverCut } from './body';
import type {
  ActivityLevel,
  Energy,
  IntakeDay,
  Measured,
  NutriAnswers,
} from './types';

/** Kilocalorías por kilo de peso que se pierde o se gana (Hall 2008). */
export const KCAL_PER_KG = 7700;

/**
 * Requerimiento de energía de adultos (DRI 2023, kcal al día):
 * base − a × edad + b × estatura en cm + c × peso en kg.
 */
type Equation = [base: number, age: number, height: number, weight: number];
const EER: Record<'male' | 'female', Record<ActivityLevel, Equation>> = {
  male: {
    inactive: [753.07, 10.83, 6.5, 14.1],
    low: [581.47, 10.83, 8.3, 14.94],
    active: [1004.82, 10.83, 6.52, 15.91],
    very: [-517.88, 10.83, 15.61, 19.11],
  },
  female: {
    inactive: [584.9, 7.01, 5.72, 11.71],
    low: [575.77, 7.01, 6.6, 12.14],
    active: [710.25, 7.01, 6.54, 12.34],
    very: [511.83, 7.01, 9.07, 12.56],
  },
};
const LEVELS: ActivityLevel[] = ['inactive', 'low', 'active', 'very'];
/**
 * Cada ecuación vale para el centro de su nivel; entre dos centros se interpola. Por escalones,
 * un punto de más sumaba 200 kcal de golpe a quien apenas pasaba el corte. Los cortes son los
 * cuartiles de lo medido; los centros de las orillas salen de suponer una campana.
 */
const CENTERS = [1.4, 1.605, 1.765, 1.985];

// Cuánto suma cada cosa al nivel de actividad (PAL). Los cortes son los de la
// ecuación; estos sumandos son criterio práctico a partir de los MET usuales.
const BASE_PAL = 1.4;
const JOB = { sitting: 0, standing: 0.08, moving: 0.12, heavy: 0.3 };
const STEPS = { unknown: 0.05, 'under-5k': 0, '5-8k': 0.07, '8-12k': 0.14, 'over-12k': 0.22 };
/** Los pasos del trabajo ya van en el trabajo: del menor de los dos solo cuenta una parte. */
const OVERLAP = 0.35;
const CARDIO = { none: 0, light: 0.04, medium: 0.12, high: 0.2, extreme: 0.34 };
const PAL_PER_TRAINING_HOUR = 0.02;

/** Lo que mueve el gasto en reposo cada kilo de masa magra (Cunningham 1980). */
const KCAL_PER_LEAN_KG = 22;
/** La grasa medida no mueve la ecuación más que esto. */
const MAX_LEAN_ADJUST = 0.2;

export function activityOf(
  a: Pick<NutriAnswers, 'job' | 'steps' | 'cardio' | 'trainingDays' | 'trainingMinutes'>,
): { pal: number; level: ActivityLevel } {
  const hours = (a.trainingDays * a.trainingMinutes) / 60;
  const sum =
    BASE_PAL +
    Math.max(JOB[a.job], STEPS[a.steps]) +
    OVERLAP * Math.min(JOB[a.job], STEPS[a.steps]) +
    CARDIO[a.cardio] +
    hours * PAL_PER_TRAINING_HOUR;
  // Sin redondear, 1.85 sale 1.8499999 y cae del otro lado del corte.
  const pal = Math.round(sum * 10_000) / 10_000;
  const level = pal < 1.53 ? 'inactive' : pal < 1.68 ? 'low' : pal < 1.85 ? 'active' : 'very';
  return { pal, level };
}

const round10 = (n: number) => Math.round(n / 10) * 10;

/** Calorías de mantenimiento según la ecuación oficial, corregida por la masa magra medida. */
export function formulaMaintenance(
  a: Pick<NutriAnswers, 'sex' | 'age' | 'heightCm' | 'weightKg' | 'fat'>,
  pal: number,
): number {
  const forSex = (sex: 'male' | 'female') => {
    let most = 0;
    const at = LEVELS.map((id) => {
      const [base, age, height, weight] = EER[sex][id];
      // En personas muy pequeñas las rectas se cruzan: más actividad nunca resta.
      most = Math.max(most, base - age * a.age + height * a.heightCm + weight * a.weightKg);
      return most;
    });
    const last = CENTERS.length - 1;
    if (pal <= CENTERS[0]) return at[0];
    if (pal >= CENTERS[last]) return at[last];
    const next = CENTERS.findIndex((center) => center > pal);
    const share = (pal - CENTERS[next - 1]) / (CENTERS[next] - CENTERS[next - 1]);
    return at[next - 1] + share * (at[next] - at[next - 1]);
  };
  const equation =
    a.sex === 'unspecified' ? (forSex('male') + forSex('female')) / 2 : forSex(a.sex);
  const most = equation * MAX_LEAN_ADJUST;
  const adjust = Math.max(-most, Math.min(most, KCAL_PER_LEAN_KG * pal * leanShift(a)));
  return round10(equation + adjust);
}

const DAY = 86_400_000;
const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;

/** Con menos que esto no se puede separar la grasa del agua. */
export const MIN_DAYS = 14;
const MIN_LOGGED = 10;
const MIN_WEIGH_INS = 6;
const MIN_WEIGHT_SPAN = 10;
/** Un día con menos de esta parte de su meta parece registro incompleto. */
const COMPLETE_SHARE = 0.6;
/** El peso de un mismo día a otro varía al menos esto por agua y digestión. */
const WEIGHT_NOISE_KG = 0.4;

/**
 * Gasto = lo que comió en promedio menos lo que su peso ganó en energía. Si la
 * persona registra siempre igual, sus olvidos se compensan: la meta sale en las
 * mismas «calorías registradas».
 */
export function measureMaintenance(input: {
  /** Días con registro; los que faltan no cuentan. */
  intake: IntakeDay[];
  weights: { logDate: string; weightKg: number }[];
  /** Ventana, ambos días incluidos. No incluyas hoy: está a medias. */
  from: string;
  to: string;
  targetKcal: number;
}): Measured | null {
  const [from, to] = [toDay(input.from), toDay(input.to)];
  const days = to - from + 1;
  const inside = (date: string) => toDay(date) >= from && toDay(date) <= to;
  const logged = input.intake.filter(
    (d) => inside(d.date) && d.kcal >= COMPLETE_SHARE * input.targetKcal,
  );
  const points = input.weights
    .filter((w) => inside(w.logDate))
    .map((w) => ({ x: toDay(w.logDate) - from, y: w.weightKg }))
    .sort((a, b) => a.x - b.x);
  if (days < MIN_DAYS || logged.length < Math.max(MIN_LOGGED, days * 0.5)) return null;
  if (points.length < MIN_WEIGH_INS) return null;
  if (points[points.length - 1].x - points[0].x < MIN_WEIGHT_SPAN) return null;

  const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
  const meanX = mean(points.map((p) => p.x));
  const meanY = mean(points.map((p) => p.y));
  const spread = points.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0);
  const slope = points.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0) / spread;
  const residual = Math.sqrt(
    points.reduce((sum, p) => sum + (p.y - meanY - slope * (p.x - meanX)) ** 2, 0) /
      Math.max(1, points.length - 2),
  );
  const meanKcal = mean(logged.map((d) => d.kcal));
  const intakeSd = Math.sqrt(mean(logged.map((d) => (d.kcal - meanKcal) ** 2)));
  const weightError =
    (Math.max(WEIGHT_NOISE_KG, residual) / Math.sqrt(spread)) * KCAL_PER_KG;
  const intakeError = Math.max(50, intakeSd / Math.sqrt(logged.length));

  return {
    maintenance: Math.round(meanKcal - slope * KCAL_PER_KG),
    errorKcal: Math.round(Math.hypot(weightError, intakeError)),
    meanKcal: Math.round(meanKcal),
    weeklyChangeKg: Math.round(slope * 7 * 100) / 100,
    days,
    loggedDays: logged.length,
    weighIns: points.length,
  };
}

/** Qué tanto puede fallar cada punto de partida (una desviación, práctico). */
const PRIOR_ERROR = { formula: 300, known: 150, measured: 150 };

/** Mezcla dos estimaciones: pesa más la que tiene menos error. */
export function blend(
  prior: { kcal: number; source: keyof typeof PRIOR_ERROR },
  measured: Measured,
): number {
  const a = 1 / PRIOR_ERROR[prior.source] ** 2;
  const b = 1 / measured.errorKcal ** 2;
  return round10((prior.kcal * a + measured.maintenance * b) / (a + b));
}

const within = (kcal: number, formula: number, low: number, high: number) =>
  kcal >= formula * low && kcal <= formula * high;

/** El dato que da la persona se usa si no contradice por mucho a la ecuación. */
export function knownIsPlausible(known: number, formula: number): boolean {
  return within(known, formula, 0.7, 1.4);
}

/** El mejor dato disponible: medido, comprobado por la persona o la ecuación. */
export function energyOf(a: NutriAnswers, measured: Measured | null = null): Energy {
  const { level, pal } = activityOf(a);
  const formula = formulaMaintenance(a, pal);
  const known =
    a.knownMaintenance !== null && knownIsPlausible(a.knownMaintenance, formula)
      ? a.knownMaintenance
      : null;
  const start = {
    kcal: known ?? formula,
    source: known === null ? ('formula' as const) : ('known' as const),
  };
  // Muy lejos de la ecuación es más probable un error de registro que un hecho.
  if (measured && within(measured.maintenance, formula, 0.6, 1.5)) {
    const kcal = blend(start, measured);
    // Anotar de menos se ve igual que gastar menos: a quien no se le recorta, no se le cree por debajo.
    if (!neverCut(a) || kcal >= start.kcal) return { maintenance: kcal, source: 'measured', level, formula };
  }
  return { maintenance: round10(start.kcal), source: start.source, level, formula };
}
