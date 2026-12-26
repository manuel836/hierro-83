/**
 * Rutina de powerlifting: fases por semana, series pesadas y de práctica,
 * accesorios y puesta a punto. Sin red. Evidencia en
 * docs/evidencia-rutinas.md.
 */
import type { MuscleGroup } from '../exercises/muscles';
import { BAR_KG, LIFT_LABELS, roundLoad, type ProgramDayPlan } from '../programs/catalog';
import type { PlannedSet, PrescribedExercise } from '../programs/types';
import { focusFor } from './focus';
import {
  COMPOUND_REST,
  contextReasons,
  contribution,
  dayOrder,
  healthWarnings,
  ISOLATION_REST,
  repRange,
  recoveryFactor,
  summarizeMuscles,
  WARMUP_S,
  WORK_S,
} from './hypertrophy';
import { METHODS } from './methods';
import {
  allowed,
  available,
  findExercise,
  liftOf,
  soreLoad,
  toolRank,
  type PoolExercise,
} from './pool';
import type {
  CompLift,
  Experience,
  LiftVolume,
  PlannerAnswers,
  PlanSummary,
  PowerliftingMethod,
  Reason,
} from './types';

const LIFTS: CompLift[] = ['squat', 'bench-press', 'deadlift'];
export const HEAVY_REST = 180;
const LIGHT_REST = 150;
const SESSION_CAP = 11;
const WEEKLY_CAP = 20;
/** Parte de los minutos que buscan llenar los accesorios, y su tope. */
const FILL_AIM = 0.85;
const FILL_MAX = 0.9;
const DAY_MS = 86_400_000;
const RIR_NOTE = 'Deja de 1 a 3 repeticiones en reserva; no vayas al fallo.';

const HEAVY_SETS: Record<Experience, number> = {
  new: 4,
  early: 6,
  intermediate: 7,
  advanced: 9,
};

/** S, B, D: sentadilla, banca y peso muerto. El primer día de cada uno es el pesado. */
const LAYOUTS: Record<PlannerAnswers['daysPerWeek'], string[]> = {
  2: ['SB', 'DB'],
  3: ['SB', 'DB', 'SB'],
  4: ['SB', 'DB', 'SB', 'D'],
  5: ['SB', 'DB', 'SB', 'DB', 'S'],
  6: ['SB', 'D', 'B', 'SB', 'D', 'SB'],
};
/** Qué levantamiento toca cuando se pide un día por músculo. */
const TRAINS: Record<CompLift, MuscleGroup[]> = {
  squat: ['cuádriceps'],
  'bench-press': ['pecho'],
  deadlift: ['isquiotibiales', 'glúteos', 'espalda'],
};
const CODE: Record<string, CompLift> = { S: 'squat', B: 'bench-press', D: 'deadlift' };

// ------------------------------------------------------------- Ejercicios

/** Sustitutos de cada levantamiento y la parte de su 1RM que admiten (0 = sin peso fijo). */
const SUBSTITUTES: Record<CompLift, Array<[string, number]>> = {
  squat: [['squat', 1], ['barbell-box-squat', 0.9], ['front-squat', 0.8], ['leg-press', 0], ['smith-machine-squat', 0]],
  'bench-press': [['bench-press', 1], ['spoto-press', 0.9], ['floor-press', 0.9], ['close-grip-bench-press', 0.9], ['db-bench-press', 0], ['chest-press-machine', 0]],
  deadlift: [['deadlift', 1], ['sumo-deadlift', 0.95], ['romanian-deadlift', 0.7], ['hex-bar-deadlift', 0], ['hip-thrust', 0]],
};

/** Variante según dónde se atora y la parte del 1RM que admite. */
const VARIANTS: Record<CompLift, Record<'bottom' | 'middle' | 'lockout' | 'focus', [string, number]>> = {
  squat: {
    bottom: ['pause-squat', 0.95],
    middle: ['pause-squat', 0.95],
    lockout: ['barbell-box-squat', 0.95],
    focus: ['pause-squat', 0.95],
  },
  'bench-press': {
    bottom: ['paused-bench-press', 0.95],
    middle: ['spoto-press', 0.95],
    lockout: ['close-grip-bench-press', 0.95],
    focus: ['paused-bench-press', 0.95],
  },
  deadlift: {
    bottom: ['deficit-deadlift', 0.9],
    middle: ['pause-deadlift', 0.9],
    lockout: ['romanian-deadlift', 0.85],
    focus: ['pause-deadlift', 0.9],
  },
};

interface Movement {
  exercise: PoolExercise;
  /** Parte del 1RM; 0 = sin peso fijo. */
  factor: number;
}

const usualSlug = (lift: CompLift, answers: PlannerAnswers): string =>
  lift === 'deadlift' && answers.powerlifting!.deadliftStyle === 'sumo'
    ? 'sumo-deadlift'
    : lift;

function mainMovement(lift: CompLift, answers: PlannerAnswers): Movement | null {
  const usual = usualSlug(lift, answers);
  const list: Array<[string, number]> = [
    [usual, 1],
    ...SUBSTITUTES[lift].filter(([slug]) => slug !== usual),
  ];
  const options = list
    .map(([slug, factor]) => ({ exercise: findExercise(slug)!, factor }))
    .filter((m) => available(m.exercise, answers));
  // sort es estable: a igual carga gana el orden de la lista.
  return (
    options.sort(
      (a, b) =>
        soreLoad(a.exercise, answers.soreAreas) - soreLoad(b.exercise, answers.soreAreas),
    )[0] ?? null
  );
}

function variantFor(lift: CompLift, answers: PlannerAnswers): Movement | null {
  const { focus, stickingPoint } = answers.powerlifting!;
  if (answers.experience === 'new') return null;
  if (focus ? focus !== lift : !stickingPoint) return null;
  const [slug, factor] = VARIANTS[lift][stickingPoint ?? 'focus'];
  const exercise = findExercise(slug)!;
  // La pausa es técnica de competencia: se permite desde «early».
  const usable =
    slug === 'paused-bench-press'
      ? allowed(exercise, { ...answers, experience: 'intermediate' })
      : allowed(exercise, answers);
  return usable ? { exercise, factor } : null;
}

/**
 * Accesorios por grupo, en orden de prioridad, con las series fraccionales
 * semanales que se buscan.
 */
const ACCESSORIES: Array<{ group: MuscleGroup; goal: number; slugs: string[] }> = [
  { group: 'espalda', goal: 14, slugs: ['barbell-row', 'lat-pulldown', 'chest-supported-machine-row', 'pull-up', 'seated-cable-row', 'pendlay-row', 'chest-supported-db-row'] },
  { group: 'isquiotibiales', goal: 10, slugs: ['leg-curl', 'seated-leg-curl', 'romanian-deadlift', 'bodyweight-good-morning'] },
  { group: 'cuádriceps', goal: 12, slugs: ['leg-press', 'leg-extension', 'hack-squat', 'barbell-reverse-lunge', 'split-squat', 'reverse-nordic-curl'] },
  { group: 'tríceps', goal: 10, slugs: ['tricep-pushdown', 'barbell-overhead-extension', 'machine-triceps-extension', 'bench-dips', 'diamond-push-ups'] },
  { group: 'hombros', goal: 10, slugs: ['face-pull', 'lateral-raise', 'machine-reverse-fly', 'cable-lateral-raise', 'bodyweight-lateral-raise'] },
  { group: 'core', goal: 6, slugs: ['crunches', 'cable-crunch', 'machine-seated-crunch', 'reverse-crunches'] },
];
const COVERED: MuscleGroup[] = ['espalda', 'isquiotibiales', 'tríceps', 'hombros', 'core'];

// ------------------------------------------------------------------ Fases

type Phase = 'base' | 'strength' | 'peak' | 'taper' | 'test';

interface WeekPlan {
  phase: Phase;
  pct: number;
  reps: number;
  /** Parte de las series habituales. */
  volume: number;
}

const PHASE_LOADS: Record<'base' | 'strength' | 'peak', Array<[number, number]>> = {
  base: [[70, 6], [72.5, 5], [75, 5], [77.5, 4]],
  strength: [[80, 4], [80, 4], [82.5, 3], [85, 3]],
  peak: [[85, 3], [90, 2], [92.5, 1]],
};

const PHASE_LABELS: Record<Phase, string> = {
  base: 'base',
  strength: 'fuerza',
  peak: 'pico',
  taper: 'puesta a punto',
  test: 'prueba',
};

function phaseWeeks(phase: 'base' | 'strength' | 'peak', length: number): WeekPlan[] {
  const table = PHASE_LOADS[phase];
  return Array.from({ length }, (_, i) => {
    const at =
      length === 1 ? 1 : Math.round((i * (table.length - 1)) / (length - 1));
    const [pct, reps] = table[at];
    return { phase, pct, reps, volume: 1 };
  });
}

/** Cada semana sube 1.5–2.5 puntos hasta 90 % y bajan las repeticiones. */
function linearWeeks(length: number): WeekPlan[] {
  // Con muchas semanas, las primeras se quedan en la carga de salida.
  const ramp = Math.min(length, 14);
  const step = ramp > 1 ? Math.min(2.5, Math.max(1.5, 20 / (ramp - 1))) : 0;
  return Array.from({ length }, (_, i) => {
    const left = ramp - 1 - Math.max(0, i - (length - ramp));
    const pct = Math.round((90 - step * left) * 2) / 2;
    const reps = pct < 73 ? 6 : pct < 77 ? 5 : pct < 81 ? 4 : pct < 85 ? 3 : pct < 89 ? 2 : 1;
    const phase = pct < 78 ? 'base' : pct < 86 ? 'strength' : 'peak';
    return { phase, pct, reps, volume: 1 };
  });
}

export function schedule(
  weeks: number,
  meet: boolean,
  method: PowerliftingMethod = 'block',
): WeekPlan[] {
  const before = meet ? Math.max(0, weeks - 2) : 11;
  const end: WeekPlan[] = meet
    ? [
        { phase: 'taper', pct: 87.5, reps: 2, volume: 0.6 },
        { phase: 'taper', pct: 85, reps: 1, volume: 0.4 },
      ]
    : [{ phase: 'test', pct: 100, reps: 1, volume: 0.5 }];
  if (method === 'linear') return [...linearWeeks(before), ...end];
  // Con 5 semanas o menos no queda tiempo para base ni fuerza.
  const short = meet && weeks <= 5;
  const peak = !meet ? 3 : short ? before : Math.max(1, Math.round((before * 3) / 11));
  const strength = !meet ? 4 : short ? 0 : Math.max(1, Math.round((before * 4) / 11));
  return [
    ...phaseWeeks('base', before - peak - strength),
    ...phaseWeeks('strength', strength),
    ...phaseWeeks('peak', peak),
    ...end,
  ];
}

export function methodOf(answers: PlannerAnswers): PowerliftingMethod {
  const { method } = answers;
  if (
    method === 'undulating' ||
    method === 'block' ||
    method === 'linear' ||
    method === 'rpe-top-set'
  ) {
    return method;
  }
  return answers.experience === 'new' || answers.experience === 'early'
    ? 'linear'
    : 'undulating';
}

function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

// ---------------------------------------------------------------- Sesiones

type Role = 'heavy' | 'light' | 'accessory';

interface Item {
  exercise: PoolExercise;
  role: Role;
  lift?: CompLift;
  sets: PlannedSet[];
  note?: string;
}

function restFor({ role, exercise }: Pick<Item, 'role' | 'exercise'>): number {
  if (role === 'heavy') return HEAVY_REST;
  if (role === 'light') return LIGHT_REST;
  return exercise.compound ? COMPOUND_REST : ISOLATION_REST;
}

function seconds(items: Item[]): number {
  return items.reduce(
    (total, item) =>
      total +
      item.sets.length *
        (WORK_S * (item.exercise.unilateral ? 2 : 1) + restFor(item)),
    WARMUP_S,
  );
}

const volumeOf = (week: Item[][], group: MuscleGroup) =>
  week.flat().reduce((sum, i) => sum + i.sets.length * contribution(i.exercise, group), 0);

/** Recorta una semana hasta que cada sesión quepa. Devuelve qué se tocó. */
function fitWeek(week: Item[][], limit: number, cut: Set<Role>) {
  const covered = (item: Item) =>
    COVERED.every((g) => {
      const value = contribution(item.exercise, g);
      return !value || volumeOf(week, g) - value >= 4;
    });
  week.forEach((items, d) => {
    const stages: Array<[Role, number, boolean]> = [
      // rol, series que se conservan, solo si la cobertura aguanta
      ['accessory', 2, true],
      ['light', 2, false],
      ['accessory', 0, true],
      ['accessory', 0, false],
      ['heavy', 3, false],
      ['light', 0, false],
      ['heavy', 1, false],
    ];
    let list = items;
    for (const [role, floor, safe] of stages) {
      while (seconds(list) > limit) {
        const target = list
          .filter((i) => i.role === role && i.sets.length > floor && (!safe || covered(i)))
          .reverse()
          .sort((a, b) => b.sets.length - a.sets.length)[0];
        if (!target) break;
        // Un accesorio lleva de 2 a 4 series: con una sola, mejor se quita.
        if (role === 'accessory' && target.sets.length <= 2) target.sets.length = 0;
        else target.sets.pop();
        cut.add(role);
        list = list.filter((i) => i.sets.length);
        week[d] = list;
      }
    }
    week[d] = list;
  });
}

interface Context {
  answers: PlannerAnswers;
  roundTo: number;
  careful: boolean;
  movements: Record<CompLift, Movement | null>;
}

function loadSet(
  ctx: Context,
  lift: CompLift,
  factor: number,
  pct: number,
  reps: number,
  rir: number | null,
): PlannedSet {
  if (!factor) return { reps: Math.max(reps, 5), repsMax: Math.max(reps, 5) + 3, weightKg: null, rir: 2 };
  const max = ctx.answers.powerlifting!.maxes[lift] * factor;
  const top = ctx.careful ? 85 : 100;
  const value = Math.min(pct, top);
  const ceiling = Math.floor((max * top) / 100 / ctx.roundTo + 1e-9) * ctx.roundTo;
  const weightKg = Math.max(
    BAR_KG,
    Math.min(roundLoad((max * value) / 100, ctx.roundTo), Math.round(ceiling * 100) / 100),
  );
  return { reps: ctx.careful ? Math.max(3, reps) : reps, weightKg, pct: value, rir };
}

const copies = (count: number, set: PlannedSet) =>
  Array.from({ length: count }, () => ({ ...set }));

/** Las series pesadas de la semana: hasta 5 el primer día y el resto en el segundo. */
function splitHeavy(total: number, sessions: number): [number, number] {
  if (sessions < 2 || total <= 5) return [total, 0];
  return [Math.ceil(total / 2), Math.floor(total / 2)];
}

function heavySets(lift: CompLift, answers: PlannerAnswers): number {
  const deficit = answers.phase === 'deficit';
  const focus = !deficit && answers.powerlifting!.focus === lift ? 2 : 0;
  const sport = answers.otherSport === 'hard' && lift !== 'bench-press' ? 0.85 : 1;
  return (
    Math.max(2, Math.round(HEAVY_SETS[answers.experience] * recoveryFactor(answers) * sport)) +
    focus
  );
}

/** Habiendo opciones con carga, los de peso corporal quedan fuera (salvo core y dominadas). */
function withoutFillers(group: MuscleGroup, list: PoolExercise[]): PoolExercise[] {
  if (group === 'core' || !list.some((e) => e.gear !== 'body')) return list;
  return list.filter((e) => e.gear !== 'body' || e.slug === 'pull-up');
}

/**
 * Llena cada sesión con 1–3 accesorios por levantamiento hasta 75–90 % de los
 * minutos, repartiendo primero lo que más falta en la semana.
 */
function accessoryPlan(ctx: Context, lifting: Item[][]): Item[][] {
  const { answers } = ctx;
  const limit = answers.minutes * 60;
  const aim = answers.phase === 'deficit' ? 0.76 : FILL_AIM;
  const week: Item[][] = lifting.map(() => []);
  const session = (d: number) => [...lifting[d], ...week[d]];
  const all = () => week.map((_, d) => session(d));
  const favorite = (e: PoolExercise) => answers.favorites.includes(e.slug);
  const options = ACCESSORIES.map((a) => ({
    ...a,
    goal:
      a.goal *
      (answers.otherSport === 'hard' && ['cuádriceps', 'isquiotibiales'].includes(a.group)
        ? 0.85
        : 1),
    exercises: withoutFillers(
      a.group,
      a.slugs
        .map((slug) => findExercise(slug)!)
        .filter((e) => allowed(e, answers))
        .sort((x, y) => toolRank(x, answers.tools) - toolRank(y, answers.tools)),
    ),
  }));

  const fits = (d: number, exercise: PoolExercise, sets: number, max: number) => {
    const rest = restFor({ role: 'accessory', exercise });
    const added = sets * (WORK_S * (exercise.unilateral ? 2 : 1) + rest);
    if (seconds(session(d)) + added > max) return false;
    return [...exercise.direct, ...exercise.indirect].every((g) => {
      const value = sets * contribution(exercise, g);
      return (
        volumeOf([session(d)], g) + value <= SESSION_CAP &&
        volumeOf(all(), g) + value <= WEEKLY_CAP
      );
    });
  };
  const addSets = (item: Item, sets: number) => {
    const [reps, repsMax] = repRange(answers.reps, item.exercise);
    item.sets.push(...copies(sets, { reps, repsMax, weightKg: null, rir: 2 }));
  };
  const liftsOn = (d: number) => new Set(lifting[d].map((i) => i.lift)).size;
  const room = (d: number) => week[d].length < liftsOn(d) * 3;
  const create = (d: number, exercise: PoolExercise, max: number): boolean => {
    const used = session(d).some((i) => i.exercise === exercise);
    // Un solo ejercicio de core por sesión.
    const core =
      exercise.direct.includes('core') &&
      week[d].some((i) => i.exercise.direct.includes('core'));
    // Variedad dentro de la sesión: dos de espalda como mucho y uno de lo demás.
    const same = week[d].filter((i) => i.exercise.direct[0] === exercise.direct[0]).length;
    const repeated = same >= (exercise.direct[0] === 'espalda' ? 2 : 1);
    if (used || core || repeated || !room(d) || !fits(d, exercise, 2, max)) return false;
    const item: Item = { exercise, role: 'accessory', sets: [] };
    addSets(item, 2);
    week[d].push(item);
    return true;
  };
  const shortest = () =>
    week
      .map((_, d) => d)
      .sort((a, b) => seconds(session(a)) - seconds(session(b)) || a - b);

  // Los favoritos entran primero, si caben.
  for (const slug of answers.favorites) {
    const exercise = findExercise(slug);
    if (!exercise || liftOf(slug) || !allowed(exercise, answers)) continue;
    if (all().flat().some((i) => i.exercise === exercise)) continue;
    shortest().some((d) => create(d, exercise, limit));
  }

  const move = (d: number, groups: typeof options, max: number): boolean => {
    // Con un solo levantamiento hay pocos huecos: primero multiarticulares.
    const alone = liftsOn(d) === 1;
    const compound = (o: (typeof options)[number]) => Number(o.exercises[0]?.compound ?? false);
    const sorted = alone ? [...groups].sort((a, b) => compound(b) - compound(a)) : groups;
    for (const { group, exercises } of sorted) {
      const mine = week[d].filter((i) => i.exercise.direct.includes(group));
      const grow = (top: number) => {
        const item = mine.find((i) => i.sets.length < top && fits(d, i.exercise, 1, max));
        if (item) addSets(item, 1);
        return Boolean(item);
      };
      const fresh = () => {
        const usual = (e: PoolExercise) =>
          week.flat().filter((i) => i.exercise === e).length;
        // Repetir un accesorio dos veces por semana antes de sumar otro nuevo.
        const turn = (e: PoolExercise) => [1, 0, 2, 3, 4, 5, 6].indexOf(usual(e));
        return [...exercises]
          .sort(
            (a, b) =>
              Number(favorite(b)) - Number(favorite(a)) ||
              (alone ? Number(b.compound) - Number(a.compound) : 0) ||
              turn(a) - turn(b),
          )
          .some((e) => create(d, e, max));
      };
      if (grow(3) || fresh() || grow(4)) return true;
    }
    return false;
  };

  const byNeed = () =>
    [...options].sort(
      (a, b) => volumeOf(all(), a.group) / a.goal - volumeOf(all(), b.group) / b.goal,
    );
  const full = new Set<number>();
  for (;;) {
    const next = shortest().find(
      (d) => !full.has(d) && seconds(session(d)) < limit * aim,
    );
    if (next === undefined) break;
    if (!move(next, byNeed(), limit * FILL_MAX)) full.add(next);
  }

  // Cobertura mínima: en sesiones cortas puede ocupar hasta el último minuto.
  for (const group of COVERED) {
    const floor = group === 'espalda' && answers.minutes >= 60 ? 10 : 4;
    const only = options.filter((o) => o.group === group);
    while (volumeOf(all(), group) < floor) {
      if (!shortest().some((d) => move(d, only, limit))) break;
    }
  }
  return week;
}

/**
 * Los accesorios de una semana: completos en base y fuerza, la mitad en el
 * pico y, en la puesta a punto y la prueba, solo dos aislamientos suaves.
 */
function scaleAccessories(items: Item[], phase: Phase): Item[] {
  const resize = (item: Item, sets: number, rir?: number): Item => ({
    ...item,
    sets: copies(sets, { ...item.sets[0], ...(rir === undefined ? {} : { rir }) }),
  });
  if (phase === 'base' || phase === 'strength') {
    return items.map((i) => resize(i, i.sets.length));
  }
  if (phase !== 'peak') {
    return items
      .filter((i) => !i.exercise.compound)
      .slice(0, 2)
      .map((i) => resize(i, 2, 3));
  }
  if (!items.length) return [];
  const total = Math.ceil(items.reduce((n, i) => n + i.sets.length, 0) / 2);
  const count = Math.max(1, Math.min(items.length, Math.floor(total / 2)));
  return items
    .slice(0, count)
    .map((item, i) => {
      const share = Math.floor(total / count) + (i < total % count ? 1 : 0);
      // Nunca más que en fuerza: así se respeta el tope por sesión.
      return resize(item, Math.min(item.sets.length, Math.max(2, share)));
    });
}

/** Principal, variante, accesorios multiarticulares, aislamiento y core. */
function order(item: Item): number {
  if (item.role === 'heavy') return 0;
  if (item.role === 'light') return 1;
  if (item.exercise.direct.includes('core')) return 4;
  return item.exercise.compound ? 2 : 3;
}

/** Sesiones de una semana. `near` marca las que caen en los 4 días previos a competir. */
function buildWeek(ctx: Context, plan: WeekPlan, near: boolean[]): Item[][] {
  const { answers, movements, careful } = ctx;
  const method = methodOf(answers);
  const layout = LAYOUTS[answers.daysPerWeek];
  const seen: Record<CompLift, number> = { squat: 0, 'bench-press': 0, deadlift: 0 };
  return layout.map((code, d) =>
    [...code].flatMap((letter): Item[] => {
      const lift = CODE[letter];
      const movement = movements[lift];
      const session = seen[lift]++;
      if (!movement) return [];
      const { exercise, factor } = movement;
      const total = layout.filter((c) => c.includes(letter)).length;
      const base = { exercise, lift };
      if (near[d]) {
        return [{
          ...base,
          role: 'light',
          sets: copies(2, loadSet(ctx, lift, factor, 60, 2, 3)),
          note: 'Solo técnica: nada pesado en los últimos 4 días.',
        }];
      }
      if (plan.phase === 'test') {
        if (session > 0) {
          return [{ ...base, role: 'light', sets: copies(2, loadSet(ctx, lift, factor, 60, 3, 3)), note: 'Suave.' }];
        }
        const attempts = careful ? [75, 80, 85] : [90, 95, 100];
        return [{
          ...base,
          role: 'heavy',
          sets: attempts.map((pct) =>
            loadSet(ctx, lift, factor, pct, careful ? 3 : 1, pct === 100 ? null : careful ? 2 : 1),
          ),
          note: careful
            ? `Prueba con triples, sin máximo de una repetición. ${RIR_NOTE}`
            : 'Sube solo si el sencillo anterior salió limpio; pide seguros o ayuda y no fuerces un fallo.',
        }];
      }
      const count = Math.max(1, Math.round(heavySets(lift, answers) * plan.volume));
      const wave = method === 'undulating' && plan.phase !== 'taper';
      const [first, second] =
        wave && total > 1 && count > 1
          ? [Math.ceil(count / 2), Math.floor(count / 2)]
          : splitHeavy(count, total);
      // Aunque haya un solo día, no pasa de 8: deja margen bajo las 11 por sesión.
      const heavy = Math.min(8, session === 0 ? first : session === 1 ? second : 0);
      const items: Item[] = [];
      if (heavy) {
        const volumeDay = wave && session === 1;
        const pct = volumeDay ? Math.max(65, plan.pct - 7.5) : plan.pct;
        const reps = volumeDay ? plan.reps + 2 : plan.reps;
        const rir = volumeDay ? 3 : pct >= 87.5 ? 1 : pct >= 80 ? 2 : 3;
        let sets = copies(heavy, loadSet(ctx, lift, factor, pct, reps, rir));
        let note = wave
          ? `${volumeDay ? 'Día de volumen' : 'Día pesado'}. ${RIR_NOTE}`
          : RIR_NOTE;
        if (method === 'rpe-top-set' && plan.phase !== 'taper') {
          const back = loadSet(ctx, lift, factor, Math.round(plan.pct * 0.825 * 2) / 2, plan.reps, 3);
          sets = copies(heavy, back);
          if (session === 0) {
            sets[0] = loadSet(ctx, lift, factor, plan.pct, plan.reps, 2);
            note = 'Serie principal a RPE 8 (te quedan 2): ajusta el peso. Las demás, con 80–85 % de ese peso.';
          } else {
            note = 'Series con 80–85 % del peso de tu serie principal.';
          }
        }
        items.push({ ...base, role: 'heavy', sets, note });
      }
      if (session > 0) {
        const variant = session === (wave && total > 2 ? 2 : 1) ? variantFor(lift, answers) : null;
        const chosen =
          variant && variant.exercise.slug !== exercise.slug ? variant : movement;
        // El mismo ejercicio no se repite como práctica si hoy ya fue pesado.
        if (!heavy || chosen !== movement) {
          const sets = Math.max(1, Math.round((heavy ? 2 : 3) * plan.volume));
          const pct = Math.max(60, plan.pct - (wave ? 12.5 : 10));
          const reps = wave ? 3 : Math.min(5, plan.reps + 1);
          items.push({
            exercise: chosen.exercise,
            lift,
            role: 'light',
            sets: copies(sets, loadSet(ctx, lift, chosen.factor, pct, reps, 3)),
            note:
              chosen === movement
                ? wave
                  ? 'Día de técnica, ligero y rápido.'
                  : 'Práctica de técnica, ligera.'
                : 'Variante, ligera y controlada.',
          });
        }
      }
      return items;
    }),
  );
}

function prescribe(item: Item): PrescribedExercise {
  return {
    slug: item.exercise.slug,
    name: item.exercise.name,
    sets: item.sets,
    restS: restFor(item),
    ...(item.note ? { notes: item.note } : {}),
  };
}

function titleFor(items: Item[], phase: Phase): string {
  const lifts = [...new Set(items.flatMap((i) => (i.lift ? [LIFT_LABELS[i.lift]] : [])))];
  const name = lifts.length ? lifts.join(' y ') : 'Accesorios';
  return `${name} · ${PHASE_LABELS[phase]}`;
}

function methodReason(answers: PlannerAnswers, plan: WeekPlan[]): Reason {
  const method = methodOf(answers);
  const loads = plan.filter((w) => w.phase !== 'test' && w.phase !== 'taper').map((w) => w.pct);
  const numbers = loads.length
    ? ` Aquí la carga principal va de ${Math.min(...loads)} a ${Math.max(...loads)} % de tu 1RM.`
    : '';
  return {
    title: 'Por qué esta metodología',
    text: `${METHODS[method].name}: ${METHODS[method].pitch}${numbers}`,
    evidence: METHODS[method].evidence,
  };
}

function reasonsFor(
  answers: PlannerAnswers,
  lifts: LiftVolume[],
  plan: WeekPlan[],
  meet: boolean,
): Reason[] {
  const sets = lifts.map((l) => `${LIFT_LABELS[l.lift].toLowerCase()} ${l.sets}`).join(', ');
  const sessions = lifts.map((l) => l.sessions).join('-');
  const count = (phase: Phase) => plan.filter((w) => w.phase === phase).length;
  const phases = (['base', 'strength', 'peak', 'taper', 'test'] as Phase[])
    .filter(count)
    .map((p) => `${PHASE_LABELS[p]} ${count(p)}`)
    .join(', ');
  const careful = answers.experience === 'new' || answers.age === 'under-18';
  const reasons: Reason[] = [
    methodReason(answers, plan),
    {
      title: 'Series pesadas',
      text: `Por semana: ${sets}. Con 1 ya se progresa; como estos estudios incluyen gente que estrenaba la prueba, aquí van algunas más.`,
      evidence: ['pelland-2026', 'androulakis-2020', 'androulakis-2021'],
    },
    {
      title: 'Frecuencia',
      text: `Sentadilla, banca y peso muerto aparecen ${sessions} veces por semana. En fuerza, practicar más de una vez sí ayuda.`,
      evidence: ['pelland-2026', 'androulakis-2021'],
    },
    {
      title: 'Cargas',
      text: `${plan.length} semanas (${phases}). ${careful ? 'Con tope de 85 % de tu 1RM.' : 'La intensidad sube hasta cargas de 80 % o más, al inicio de la sesión.'}`,
      evidence: ['acsm-2026', 'currier-2023'],
    },
    {
      title: 'Repeticiones en reserva',
      text: 'Las series pesadas dejan de 1 a 3 en reserva: para la fuerza no hace falta fallar. Si un día pesa distinto, ajusta la carga.',
      evidence: ['robinson-2024', 'halperin-2022', 'hickmott-2022'],
    },
    meet
      ? {
          title: 'Puesta a punto',
          text: 'Las últimas dos semanas bajan el volumen 40 % y 60 % con la intensidad alta, y los últimos 4 días no hay nada pesado.',
          evidence: ['travis-2020'],
        }
      : {
          title: 'Semana de prueba',
          text: `La semana 12 baja el volumen a la mitad para probar ${careful ? 'triples' : 'sencillos de 90, 95 y 100 %'}.`,
          evidence: ['travis-2020'],
        },
    {
      title: 'Accesorios y variantes',
      text: 'De 1 a 3 accesorios por levantamiento, de 2 a 4 series y sin peso fijo: espalda, isquiotibiales, cuádriceps, tríceps, hombro y core. En el pico van a la mitad y en la puesta a punto, solo aislamientos suaves.',
      evidence: ['androulakis-2021', 'kassiano-2022'],
    },
    {
      title: 'Descansos',
      text: `${HEAVY_REST} s en las series pesadas, ${LIGHT_REST} s en las ligeras, ${COMPOUND_REST} s en accesorios multiarticulares y ${ISOLATION_REST} s en aislamientos. Es criterio práctico.`,
      evidence: [],
    },
    {
      title: 'Sin descarga fija',
      text: 'Fuera de la puesta a punto no hay descargas programadas: se proponen si tus revisiones muestran fatiga.',
      evidence: ['coleman-2024', 'deload-2026'],
    },
  ];
  if (answers.split !== 'auto') {
    reasons.push({
      title: 'División',
      text: 'En powerlifting los días se arman por levantamiento, para practicar cada uno las veces que conviene.',
      evidence: ['androulakis-2021'],
    });
  }
  reasons.push(...contextReasons(answers));
  return reasons;
}

export function buildPowerlifting(
  answers: PlannerAnswers,
  options: { startDate: string; roundTo: number },
): { days: ProgramDayPlan[]; summary: PlanSummary } {
  if (answers.equipment !== 'gym' && answers.equipment !== 'home-barbell') {
    throw new Error('no_barbell');
  }
  const warnings = healthWarnings(answers);
  const meetDate = answers.powerlifting!.meetDate;
  let toMeet: number | null = null;
  if (meetDate) {
    const days = daysUntil(options.startDate, meetDate);
    if (days < 14) throw new Error('meet_too_soon');
    if (days <= 24 * 7) toMeet = days;
    else {
      warnings.push(
        'Faltan más de 24 semanas para tu competencia: este es un bloque de 12 semanas. Genera otro cuando se acerque.',
      );
    }
  }
  const weeks = toMeet === null ? 12 : Math.ceil(toMeet / 7);
  const method = methodOf(answers);
  const plan = schedule(weeks, toMeet !== null, method);

  const ctx: Context = {
    answers,
    roundTo: options.roundTo,
    careful: answers.experience === 'new' || answers.age === 'under-18',
    movements: {
      squat: mainMovement('squat', answers),
      'bench-press': mainMovement('bench-press', answers),
      deadlift: mainMovement('deadlift', answers),
    },
  };
  for (const lift of LIFTS) {
    const movement = ctx.movements[lift];
    const label = LIFT_LABELS[lift].toLowerCase();
    if (!movement) {
      warnings.push(`No quedó ninguna variante de ${label} que puedas hacer: no está en la rutina.`);
    } else if (movement.exercise.slug !== usualSlug(lift, answers)) {
      warnings.push(`En lugar de ${label} va ${movement.exercise.name}.`);
    }
    if (movement && soreLoad(movement.exercise, answers.soreAreas)) {
      warnings.push(`${movement.exercise.name} también carga una zona con molestias: ve suave y para si duele.`);
    }
  }
  if (ctx.careful) {
    warnings.push('Tope de 85 % de tu 1RM y sin pruebas de una repetición. Si compites, planea los intentos con un entrenador.');
  }

  // Los accesorios se eligen una vez y se repiten todo el programa.
  const usual: WeekPlan = { phase: 'strength', pct: 80, reps: 4, volume: 1 };
  const none = LAYOUTS[answers.daysPerWeek].map(() => false);
  const sample = buildWeek(ctx, usual, none);
  const accessories = accessoryPlan(ctx, sample);
  const limit = answers.minutes * 60;
  const cut = new Set<Role>();

  // Qué sesión cae en cada día elegido: sin repetir lo pesado en días seguidos.
  const heavy = sample.map((items) => items.filter((i) => i.role === 'heavy').map((i) => i.lift!));
  const legs = (d: number) => heavy[d].some((lift) => lift !== 'bench-press');
  const weekdays = [...answers.weekdays].sort((a, b) => a - b);
  // Los días que repartió por músculo se cumplen con el levantamiento que lo trabaja.
  const focus = weekdays.length === none.length ? focusFor(answers.dayFocus, weekdays) : [];
  const asked = weekdays.map((day) => {
    const groups = focus.find((f) => f.day === day)?.groups ?? [];
    return LIFTS.filter((lift) => TRAINS[lift].some((g) => groups.includes(g)));
  });
  const arrangement = dayOrder(
    none.length,
    answers.weekdays,
    (a, b) => {
      const shared = heavy[a].filter((lift) => heavy[b].includes(lift)).length;
      const both = legs(a) && legs(b) ? (answers.otherSport === 'hard' ? 10 : 1) : 0;
      return shared * 2 + both;
    },
    (session, position) => {
      const wanted = asked[position] ?? [];
      if (!wanted.length || wanted.some((lift) => heavy[session].includes(lift))) return 0;
      return wanted.some((lift) => sample[session].some((i) => i.lift === lift)) ? 3 : 9;
    },
  );
  if (asked.some((lifts) => lifts.length)) {
    warnings.push(
      'En powerlifting cada sesión se arma por levantamiento: acomodamos sentadilla, banca y peso muerto lo más cerca que se pudo de los días que pediste. Si prefieres un músculo por día, elige ganar músculo.',
    );
  }
  const startDay = (new Date(`${options.startDate}T00:00:00Z`).getUTCDay() + 6) % 7;
  // Sin días fijos, las sesiones se suponen repartidas parejo en la semana.
  const offsetAt = (position: number) =>
    weekdays.length === none.length
      ? (weekdays[position] - startDay + 7) % 7
      : Math.floor((position * 7) / none.length);

  const built = plan.map((week, w) => {
    const offsets = none.map((_, d) => w * 7 + offsetAt(arrangement.indexOf(d)));
    const near = offsets.map((at) => toMeet !== null && toMeet - at <= 4);
    const sessions = buildWeek(ctx, week, near).map((items, d) =>
      [
        ...items,
        ...(near[d] ? [] : scaleAccessories(accessories[d], week.phase)),
      ].sort((a, b) => order(a) - order(b)),
    );
    fitWeek(sessions, limit, cut);
    return arrangement.map((d, position) => ({
      items: sessions[d],
      at: offsets[d],
      day: position + 1,
    }));
  });

  const days: ProgramDayPlan[] = built.flatMap((sessions, w) =>
    sessions
      // Nada el día de la competencia ni después.
      .filter((s) => (toMeet === null || s.at < toMeet) && s.items.length)
      .map((s) => ({
        week: w + 1,
        day: s.day,
        title: titleFor(s.items, plan[w].phase),
        exercises: s.items.map(prescribe),
      })),
  );

  const phaseAt = (phase: Phase) => plan.findIndex((w) => w.phase === phase);
  const reference =
    [phaseAt('strength'), phaseAt('peak')].find((i) => i >= 0) ?? 0;
  const lifts: LiftVolume[] = LIFTS.map((lift) => {
    const items = built[reference].map((s) => s.items.filter((i) => i.lift === lift));
    return {
      lift,
      sets: items.flat().filter((i) => i.role === 'heavy').reduce((n, i) => n + i.sets.length, 0),
      sessions: items.filter((list) => list.length).length,
    };
  });
  const normal = built[weeks >= 4 ? 1 : 0].map((s) => s.items);
  const muscles = summarizeMuscles((g) => volumeOf(normal, g), []);

  if (cut.has('heavy')) {
    warnings.push(`En ${answers.minutes} minutos no caben todas las series pesadas: quitamos algunas. Suma tiempo o días si puedes.`);
  } else if (cut.size) {
    warnings.push(`Recortamos accesorios o práctica para caber en ${answers.minutes} minutos.`);
  }
  const back = volumeOf(normal, 'espalda');
  if (answers.minutes >= 60 && back >= 4 && back < 10) {
    warnings.push(`La espalda queda en ${back} series: tus sesiones ya van llenas con los levantamientos.`);
  }
  const low = COVERED.filter((g) => volumeOf(normal, g) < 4);
  if (low.length) warnings.push(`Quedan por debajo de 4 series semanales: ${low.join(', ')}.`);

  const longest = Math.max(...built.flat().map((s) => seconds(s.items)));
  return {
    days,
    summary: {
      name: `Powerlifting · ${weeks} semanas`,
      split: 'Por levantamiento',
      method: METHODS[method].name,
      weeks,
      daysPerWeek: answers.daysPerWeek,
      longestSessionMin: Math.ceil(longest / 60),
      muscles,
      lifts,
      reasons: reasonsFor(answers, lifts, plan, toMeet !== null),
      warnings,
    },
  };
}
