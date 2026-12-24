/**
 * Catálogo de programas de fuerza: datos y funciones puras, sin red.
 * Cada programa genera sus días con el peso ya calculado a partir de
 * `config.trainingMax`: en 5/3/1 es el máximo de entrenamiento (90 %
 * del 1RM estimado) y en los demás el 1RM estimado.
 */
import {
  MAIN_LIFTS,
  type MainLift,
  type PlannedSet,
  type PrescribedExercise,
  type ProgramConfig,
} from './types';

export const BAR_KG = 20;

export const LIFT_LABELS: Record<MainLift, string> = {
  squat: 'Sentadilla',
  'bench-press': 'Press de banca',
  deadlift: 'Peso muerto',
  ohp: 'Press militar',
};

/** Incremento normal por ciclo (y por paso en los lineales), en kg. */
export const LIFT_INCREMENT: Record<MainLift, number> = {
  squat: 5,
  'bench-press': 2.5,
  deadlift: 5,
  ohp: 2.5,
};

const NAMES: Record<string, string> = {
  ...LIFT_LABELS,
  'barbell-row': 'Remo con barra',
  'leg-curl': 'Curl femoral',
  'hanging-leg-raise': 'Elevación de piernas colgado',
  'tricep-pushdown': 'Extensión de tríceps en polea',
  'lat-pulldown': 'Jalón al pecho',
  'back-extension': 'Extensión de espalda',
  'pull-up': 'Dominadas',
  'barbell-curl': 'Curl con barra',
  'paused-bench-press': 'Press de banca con pausa',
  'deficit-deadlift': 'Peso muerto en déficit',
  'leg-press': 'Prensa de pierna',
  'face-pull': 'Jalón a la cara',
  'romanian-deadlift': 'Peso muerto rumano',
};

export interface ProgramDayPlan {
  week: number;
  day: number;
  title: string;
  exercises: PrescribedExercise[];
}

export interface ProgramDefinition {
  slug: string;
  name: string;
  summary: string;
  audience: string;
  daysPerWeek: number;
  weeks: number;
  /** Semanas que dura un ciclo al evaluar cómo fue. */
  cycleWeeks: number;
  /** Parte del 1RM estimado que se usa como máximo. */
  maxFactor: number;
  lifts: MainLift[];
  build(config: ProgramConfig): ProgramDayPlan[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Redondea al incremento más cercano; nunca menos que la barra. */
export function roundLoad(kg: number, roundTo = 2.5): number {
  return Math.max(BAR_KG, round2(Math.round(kg / roundTo + 1e-9) * roundTo));
}

/** Como roundLoad, sin pasar del tope (salvo que el tope sea menor que la barra). */
function capped(kg: number, cap: number, roundTo: number): number {
  const ceiling = round2(Math.floor(cap / roundTo + 1e-9) * roundTo);
  return Math.max(BAR_KG, Math.min(roundLoad(kg, roundTo), ceiling));
}

/** Máximo sobre el que se calculan los porcentajes, desde el 1RM estimado. */
export function toTrainingMax(
  definition: ProgramDefinition,
  oneRepMax: Partial<Record<MainLift, number>>,
): Partial<Record<MainLift, number>> {
  const out: Partial<Record<MainLift, number>> = {};
  for (const lift of definition.lifts) {
    const value = oneRepMax[lift];
    if (value) out[lift] = round2(value * definition.maxFactor);
  }
  return out;
}

/** Un ejercicio por slug: sus series se unen en orden en la primera entrada. */
export function mergeExercises(
  exercises: PrescribedExercise[],
): PrescribedExercise[] {
  const bySlug = new Map<string, PrescribedExercise>();
  for (const exercise of exercises) {
    const found = bySlug.get(exercise.slug);
    if (!found) {
      bySlug.set(exercise.slug, { ...exercise, sets: [...exercise.sets] });
      continue;
    }
    found.sets.push(...exercise.sets);
    found.restS = Math.max(found.restS, exercise.restS);
    const notes = [found.notes, exercise.notes].filter(Boolean).join(' ');
    if (notes) found.notes = notes;
  }
  return [...bySlug.values()];
}

function exercise(
  slug: string,
  sets: PlannedSet[],
  restS: number,
  notes?: string,
): PrescribedExercise {
  return {
    slug,
    name: NAMES[slug] ?? slug,
    sets,
    restS,
    ...(notes ? { notes } : {}),
  };
}

const repeat = (count: number, set: PlannedSet): PlannedSet[] =>
  Array.from({ length: count }, () => ({ ...set }));

/** Series a un porcentaje del máximo. */
function atPct(
  config: ProgramConfig,
  lift: MainLift,
  count: number,
  reps: number,
  pct: number,
): PlannedSet[] {
  const max = config.trainingMax[lift] ?? 0;
  return repeat(count, {
    reps,
    weightKg: roundLoad((max * pct) / 100, config.roundTo),
    pct,
  });
}

/** Accesorio sin peso fijo, guiado por el RIR. */
function accessory(
  slug: string,
  count: number,
  reps: number,
  repsMax: number | null = null,
  rir = 2,
): PrescribedExercise {
  return exercise(
    slug,
    repeat(count, { reps, repsMax, weightKg: null, rir }),
    90,
  );
}

const day = (
  week: number,
  dayNumber: number,
  title: string,
  exercises: PrescribedExercise[],
): ProgramDayPlan => ({
  week,
  day: dayNumber,
  title,
  exercises: mergeExercises(exercises),
});

const range = (count: number) => Array.from({ length: count }, (_, i) => i);

// ---------------------------------------------------------------- 5/3/1

const WENDLER_WEEKS = [
  { pcts: [65, 75, 85], reps: [5, 5, 5], plus: true },
  { pcts: [70, 80, 90], reps: [3, 3, 3], plus: true },
  { pcts: [75, 85, 95], reps: [5, 3, 1], plus: true },
  { pcts: [40, 50, 60], reps: [5, 5, 5], plus: false },
];

const WENDLER_DAYS: Array<{
  lift: MainLift;
  title: string;
  extras: Array<[string, number, number]>;
}> = [
  { lift: 'squat', title: 'Sentadilla', extras: [['leg-curl', 10, 12], ['hanging-leg-raise', 10, 15]] },
  { lift: 'bench-press', title: 'Banca', extras: [['barbell-row', 8, 12], ['tricep-pushdown', 10, 15]] },
  { lift: 'deadlift', title: 'Peso muerto', extras: [['lat-pulldown', 10, 12], ['back-extension', 10, 15]] },
  { lift: 'ohp', title: 'Press militar', extras: [['pull-up', 6, 10], ['barbell-curl', 10, 12]] },
];

const wendler: ProgramDefinition = {
  slug: '531',
  name: '5/3/1',
  summary:
    'Método de Jim Wendler: ciclos de 4 semanas (la cuarta es de descarga) con una última serie a tantas repeticiones como puedas. El máximo sube poco a poco en cada ciclo.',
  audience:
    'Intermedios que ya no progresan de sesión en sesión y quieren avanzar sin prisa durante meses.',
  daysPerWeek: 4,
  weeks: 12,
  cycleWeeks: 4,
  maxFactor: 0.9,
  lifts: [...MAIN_LIFTS],
  build: (config) =>
    range(12).flatMap((w) => {
      const cycle = Math.floor(w / 4);
      const scheme = WENDLER_WEEKS[w % 4];
      const deload = w % 4 === 3;
      return WENDLER_DAYS.map(({ lift, title, extras }, d) => {
        const max =
          (config.trainingMax[lift] ?? 0) + cycle * LIFT_INCREMENT[lift];
        const main = scheme.pcts.map((pct, i): PlannedSet => ({
          reps: scheme.reps[i],
          weightKg: roundLoad((max * pct) / 100, config.roundTo),
          pct,
          ...(scheme.plus && i === 2 ? { amrap: true } : {}),
        }));
        const volume = deload
          ? []
          : repeat(5, {
              reps: 10,
              weightKg: roundLoad(max * 0.5, config.roundTo),
              pct: 50,
            });
        return day(w + 1, d + 1, deload ? `${title} (descarga)` : title, [
          exercise(lift, main, 180),
          ...(volume.length ? [exercise(lift, volume, 90)] : []),
          ...extras.map(([slug, min, max2]) => accessory(slug, 3, min, max2)),
        ]);
      });
    }),
};

// ------------------------------------------------------- Lineal 5×5

const linear: ProgramDefinition = {
  slug: 'lineal-5x5',
  name: 'Fuerza lineal 5×5',
  summary:
    'Tres días alternando dos sesiones (A y B). Sentadilla siempre; el peso sube un poco cada vez que repites un levantamiento.',
  audience:
    'Principiantes o quien vuelve tras un parón y todavía puede subir carga cada sesión.',
  daysPerWeek: 3,
  weeks: 8,
  cycleWeeks: 8,
  maxFactor: 1,
  lifts: [...MAIN_LIFTS],
  build: (config) => {
    const times: Partial<Record<MainLift, number>> = {};
    const next = (lift: MainLift, sets: number): PlannedSet[] => {
      const n = times[lift] ?? 0;
      times[lift] = n + 1;
      const max = config.trainingMax[lift] ?? 0;
      const step = lift === 'deadlift' ? 5 : 2.5;
      const weightKg = capped(
        max * 0.7 + n * step,
        max * 0.875,
        config.roundTo,
      );
      const pct = max ? Math.round((weightKg / max) * 100) : null;
      return repeat(sets, { reps: 5, weightKg, pct });
    };
    return range(24).map((n) => {
      const isA = n % 2 === 0;
      const exercises = isA
        ? [
            exercise('squat', next('squat', 5), 180),
            exercise('bench-press', next('bench-press', 5), 180),
            exercise(
              'barbell-row',
              repeat(5, { reps: 5, weightKg: null, rir: 2 }),
              150,
              'Sube 2.5 kg cuando completes todas las series.',
            ),
          ]
        : [
            exercise('squat', next('squat', 5), 180),
            exercise('ohp', next('ohp', 5), 180),
            exercise('deadlift', next('deadlift', 1), 180),
          ];
      return day(
        Math.floor(n / 3) + 1,
        (n % 3) + 1,
        isA ? 'Sesión A' : 'Sesión B',
        exercises,
      );
    });
  },
};

// ---------------------------------------------------------------- GZCLP

const GZ_DAYS: Array<{
  t1: MainLift;
  t2: MainLift;
  t3: string;
  title: string;
}> = [
  { t1: 'squat', t2: 'bench-press', t3: 'lat-pulldown', title: 'Sentadilla' },
  { t1: 'ohp', t2: 'deadlift', t3: 'barbell-row', title: 'Press militar' },
  { t1: 'bench-press', t2: 'squat', t3: 'lat-pulldown', title: 'Banca' },
  { t1: 'deadlift', t2: 'ohp', t3: 'barbell-row', title: 'Peso muerto' },
];

const gzclp: ProgramDefinition = {
  slug: 'gzclp',
  name: 'GZCLP',
  summary:
    'Tres niveles por sesión: un levantamiento pesado (T1), otro de volumen medio (T2) y un accesorio de muchas repeticiones (T3).',
  audience:
    'Principiantes e intermedios tempranos que quieren fuerza y algo más de volumen en 4 días.',
  daysPerWeek: 4,
  weeks: 8,
  cycleWeeks: 8,
  maxFactor: 1,
  lifts: [...MAIN_LIFTS],
  build: (config) =>
    range(8).flatMap((w) =>
      GZ_DAYS.map(({ t1, t2, t3, title }, d) => {
        const max1 = config.trainingMax[t1] ?? 0;
        const heavy = capped(
          max1 * 0.8 + w * LIFT_INCREMENT[t1],
          max1 * 0.95,
          config.roundTo,
        );
        const max2 = config.trainingMax[t2] ?? 0;
        const medium = roundLoad(
          max2 * 0.6 + Math.floor(w / 2) * LIFT_INCREMENT[t2],
          config.roundTo,
        );
        const pct = (kg: number, max: number) =>
          max ? Math.round((kg / max) * 100) : null;
        const main = repeat(5, {
          reps: 3,
          weightKg: heavy,
          pct: pct(heavy, max1),
        });
        main[4].amrap = true;
        const free = repeat(3, { reps: 15, weightKg: null, rir: 1 });
        free[2].amrap = true;
        return day(w + 1, d + 1, title, [
          exercise(t1, main, 180, 'T1'),
          exercise(
            t2,
            repeat(3, { reps: 10, weightKg: medium, pct: pct(medium, max2) }),
            120,
            'T2',
          ),
          exercise(t3, free, 90, 'T3'),
        ]);
      }),
    ),
};

// ----------------------------------------------- Powerlifting 12 semanas

/** [series, reps, % del 1RM] de las semanas 1 a 11. */
const PL_WEEKS: Array<[number, number, number]> = [
  [4, 8, 65], [4, 8, 67.5], [4, 8, 70], [3, 5, 60],
  [5, 4, 75], [5, 4, 77.5], [5, 4, 80], [3, 4, 65],
  [4, 2, 85], [4, 2, 87.5], [4, 2, 90],
];

const PL_DELOADS = [3, 7];

const PL_DAYS: Array<{
  lift: MainLift;
  title: string;
  extras: Array<[string, number, number]>;
}> = [
  { lift: 'squat', title: 'Sentadilla', extras: [['leg-press', 8, 12], ['hanging-leg-raise', 10, 15]] },
  { lift: 'bench-press', title: 'Banca', extras: [['barbell-row', 8, 10], ['tricep-pushdown', 10, 15]] },
  { lift: 'deadlift', title: 'Peso muerto', extras: [['deficit-deadlift', 3, 5], ['leg-curl', 8, 12]] },
  { lift: 'bench-press', title: 'Banca secundaria', extras: [['paused-bench-press', 3, 5], ['face-pull', 12, 15]] },
];

const powerlifting: ProgramDefinition = {
  slug: 'powerlifting-12',
  name: 'Powerlifting 12 semanas',
  summary:
    'Tres bloques: acumulación (volumen), intensificación (cargas altas) y pico, con una última semana para probar tus máximos.',
  audience:
    'Powerlifters que preparan una toma de máximos o una competencia en unos tres meses.',
  daysPerWeek: 4,
  weeks: 12,
  cycleWeeks: 12,
  maxFactor: 1,
  lifts: ['squat', 'bench-press', 'deadlift'],
  build: (config) =>
    range(12).flatMap((w) =>
      PL_DAYS.map(({ lift, title, extras }, d) => {
        const secondary = d === 3;
        if (w === 11) {
          const main = secondary
            ? atPct(config, lift, 3, 3, 60)
            : [90, 95, 100].flatMap((pct) => atPct(config, lift, 1, 1, pct));
          return day(
            12,
            d + 1,
            secondary ? `${title} (suave)` : `${title} (prueba)`,
            [exercise(lift, main, secondary ? 150 : 300)],
          );
        }
        const [sets, reps, base] = PL_WEEKS[w];
        const deload = PL_DELOADS.includes(w);
        const pct = secondary && !deload ? base - 5 : base;
        return day(w + 1, d + 1, deload ? `${title} (descarga)` : title, [
          exercise(lift, atPct(config, lift, sets, reps, pct), 180),
          ...extras.map(([slug, min, max]) =>
            accessory(slug, deload ? 2 : 3, min, max),
          ),
        ]);
      }),
    ),
};

// ------------------------------------------------------------------ DUP

const DUP_KINDS = [
  { label: 'volumen', sets: 4, reps: 8, pct: 70 },
  { label: 'fuerza', sets: 5, reps: 4, pct: 80 },
  { label: 'potencia', sets: 6, reps: 2, pct: 72.5 },
];
const DUP_LIFTS: MainLift[] = ['squat', 'bench-press', 'deadlift'];
const DUP_EXTRAS = ['barbell-row', 'lat-pulldown', 'romanian-deadlift'];

const dup: ProgramDefinition = {
  slug: 'dup',
  name: 'Ondulado (DUP)',
  summary:
    'Cada levantamiento rota entre un día de volumen, uno de fuerza y uno de potencia; las cargas suben cada dos semanas.',
  audience:
    'Intermedios y avanzados que quieren practicar los tres básicos tres veces por semana.',
  daysPerWeek: 3,
  weeks: 6,
  cycleWeeks: 6,
  maxFactor: 1,
  lifts: DUP_LIFTS,
  build: (config) =>
    range(6).flatMap((w) =>
      range(3).map((d) =>
        day(w + 1, d + 1, `Día ${['A', 'B', 'C'][d]}`, [
          ...DUP_LIFTS.map((lift, i) => {
            const kind = DUP_KINDS[(d + i) % 3];
            return exercise(
              lift,
              atPct(
                config,
                lift,
                kind.sets,
                kind.reps,
                kind.pct + Math.floor(w / 2) * 2.5,
              ),
              180,
              `Día de ${kind.label}.`,
            );
          }),
          accessory(DUP_EXTRAS[d], 3, 8, 12),
        ]),
      ),
    ),
};

export const PROGRAMS: ProgramDefinition[] = [
  wendler,
  linear,
  gzclp,
  powerlifting,
  dup,
];

export function findProgram(
  slug: string | null | undefined,
): ProgramDefinition | undefined {
  return PROGRAMS.find((program) => program.slug === slug);
}
