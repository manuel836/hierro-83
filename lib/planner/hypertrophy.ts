/**
 * Rutina de hipertrofia: volumen objetivo por músculo en series
 * fraccionales, reparto por días, elección de ejercicios y ajuste al
 * tiempo disponible. Sin red. Evidencia en docs/evidencia-rutinas.md.
 */
import { MUSCLE_GROUPS, type MuscleGroup } from '../exercises/muscles';
import type { ProgramDayPlan } from '../programs/catalog';
import type { PlannedSet, PrescribedExercise } from '../programs/types';
import { tierOf } from './evidence';
import { METHODS, SPLITS } from './methods';
import {
  allowed,
  available,
  findExercise,
  POOL,
  soreLoad,
  toolRank,
  type PoolExercise,
} from './pool';
import type {
  Experience,
  HypertrophyMethod,
  MuscleVolume,
  PlannerAnswers,
  PlanSummary,
  Reason,
  SoreArea,
} from './types';

export const WEEKS = 6;
export const WARMUP_S = 300;
export const WORK_S = 40;
const SESSION_CAP = 11;
export const COMPOUND_REST = 150;
export const ISOLATION_REST = 90;
const EXERCISE_CAP = 4;
const PRIORITY_EXERCISE_CAP = 5;
/** Sin prioridad no pasan de 6 series directas por semana. */
const SMALL: MuscleGroup[] = ['core', 'pantorrillas'];
const SMALL_CAP = 6;
const LEG_GROUPS: MuscleGroup[] = [
  'cuádriceps',
  'isquiotibiales',
  'glúteos',
  'pantorrillas',
  'aductores',
];

export const LARGE: MuscleGroup[] = [
  'pecho',
  'espalda',
  'hombros',
  'glúteos',
  'cuádriceps',
  'isquiotibiales',
];
const OWN_TARGET: MuscleGroup[] = [
  ...LARGE,
  'bíceps',
  'tríceps',
  'core',
  'pantorrillas',
];
/** Primero los que más trabajo indirecto reparten. */
const ORDER: MuscleGroup[] = [
  'cuádriceps',
  'isquiotibiales',
  'glúteos',
  'pecho',
  'espalda',
  'hombros',
  'tríceps',
  'bíceps',
  'pantorrillas',
  'core',
  'aductores',
  'lumbar',
  'antebrazo',
];

export const SORE_LABELS: Record<SoreArea, string> = {
  shoulder: 'hombro',
  elbow: 'codo',
  wrist: 'muñeca',
  'lower-back': 'espalda baja',
  hip: 'cadera',
  knee: 'rodilla',
};

/** [primer ejercicio], [segundo], por orden de preferencia. */
const PREFERRED: Record<MuscleGroup, [string[], string[]]> = {
  pecho: [
    ['bench-press', 'chest-press-machine', 'db-bench-press', 'push-up', 'incline-push-ups'],
    ['incline-db-press', 'incline-bench-press', 'smith-machine-incline-bench-press', 'machine-chest-fly', 'cable-fly', 'db-fly', 'decline-push-up', 'incline-push-ups', 'dips'],
  ],
  espalda: [
    ['lat-pulldown', 'pull-up', 'barbell-row', 'chest-supported-db-row', 'negative-pull-ups'],
    ['chest-supported-machine-row', 'seated-cable-row', 'barbell-row', 'chest-supported-db-row', 'inverted-row', 'chin-ups', 'v-bar-lat-pulldown', 'assisted-pull-ups'],
  ],
  hombros: [
    ['lateral-raise', 'cable-lateral-raise', 'plate-loaded-lateral-raise', 'bodyweight-lateral-raise'],
    ['machine-shoulder-press', 'seated-db-press', 'seated-barbell-overhead-press', 'pike-push-ups', 'face-pull', 'machine-reverse-fly'],
  ],
  cuádriceps: [
    ['squat', 'hack-squat', 'leg-press', 'smith-machine-squat', 'bulgarian-split-squat', 'db-goblet-squat', 'bodyweight-squat'],
    ['leg-press', 'leg-extension', 'bulgarian-split-squat', 'reverse-lunge', 'db-goblet-squat', 'split-squat', 'bodyweight-reverse-lunge', 'reverse-nordic-curl'],
  ],
  isquiotibiales: [
    ['romanian-deadlift', 'dumbbell-romanian-deadlift', 'smith-machine-rdl', 'bodyweight-good-morning'],
    ['leg-curl', 'seated-leg-curl', 'single-leg-romanian-deadlift', 'bodyweight-good-morning'],
  ],
  glúteos: [
    ['hip-thrust', 'smith-machine-hip-thrust', 'dumbbell-hip-thrust', 'single-leg-hip-thrust', 'glute-bridge'],
    ['bulgarian-split-squat', 'barbell-reverse-lunge', 'bodyweight-reverse-lunge', 'hip-abduction', 'side-lying-hip-abduction'],
  ],
  tríceps: [
    ['tricep-pushdown', 'overhead-tricep-extension', 'barbell-overhead-extension', 'bench-dips', 'diamond-push-ups'],
    ['overhead-tricep-extension', 'machine-triceps-extension', 'dumbbell-tricep-extension', 'v-bar-tricep-pushdown', 'diamond-push-ups'],
  ],
  bíceps: [
    ['barbell-curl', 'ez-bar-curl', 'bicep-curl', 'cable-curl', 'chin-ups'],
    ['incline-db-curl', 'cable-curl', 'machine-preacher-curl', 'hammer-curl', 'machine-bicep-curl', 'bicep-curl'],
  ],
  pantorrillas: [
    ['standing-calf-raise', 'barbell-calf-raise', 'dumbbell-calf-raise', 'single-leg-calf-raise'],
    ['seated-calf-raise', 'single-leg-calf-raise', 'bodyweight-calf-raise'],
  ],
  core: [
    ['cable-crunch', 'machine-seated-crunch', 'crunches'],
    ['crunches', 'reverse-crunches'],
  ],
  aductores: [['hip-adduction', 'side-lying-hip-adduction'], []],
  lumbar: [['back-extension', 'machine-back-extension', 'bodyweight-good-morning'], []],
  antebrazo: [['wrist-curl', 'barbell-wrist-curl'], ['db-reverse-wrist-curl']],
};

// ------------------------------------------------------------- Objetivos

const BASE: Record<Experience, number> = {
  new: 7,
  early: 10,
  intermediate: 12,
  advanced: 14,
};

const CURRENT_TOP = { none: 8 / 1.3, '1-4': 4, '5-10': 10, '11-18': 18 };

export function methodFor(answers: PlannerAnswers): HypertrophyMethod {
  const { method, experience } = answers;
  if (experience === 'new') return 'balanced';
  return method === 'high-volume' ||
    method === 'low-volume-hard' ||
    method === 'top-set-backoff'
    ? method
    : 'balanced';
}

const careful = (a: PlannerAnswers) =>
  a.experience === 'new' || a.age === 'under-18' || a.age === '60-plus';

export function recoveryFactor(answers: PlannerAnswers): number {
  const recovery = { good: 1, fair: 0.9, poor: 0.8 }[answers.recovery];
  const age = answers.age === '60-plus' ? 0.9 : 1;
  const preference = { less: 0.8, normal: 1, more: 1.2 }[answers.volumePreference];
  // En déficit no se sube por encima del punto de partida.
  return recovery * age * (answers.phase === 'deficit' ? Math.min(1, preference) : preference);
}

function currentCap(answers: PlannerAnswers): number {
  const current = answers.currentVolume;
  if (!current || current === '19-plus') return Infinity;
  const margin = answers.phase === 'deficit' && current !== 'none' ? 1 : 1.3;
  return Math.round(CURRENT_TOP[current] * margin * 10) / 10;
}

/** Series por músculo grande con pocas series y muy duras. */
const LOW_VOLUME: Record<Experience, number> = {
  new: 5,
  early: 6,
  intermediate: 7,
  advanced: 8,
};

export function targetsFor(
  answers: PlannerAnswers,
): Partial<Record<MuscleGroup, number>> {
  const priorities = answers.priorities.slice(0, 3);
  const method = methodFor(answers);
  const deficit = answers.phase === 'deficit';
  const out: Partial<Record<MuscleGroup, number>> = {};
  for (const group of MUSCLE_GROUPS) {
    const priority = priorities.includes(group);
    if (!priority && !OWN_TARGET.includes(group)) continue;
    const large = LARGE.includes(group);
    const base = BASE[answers.experience];
    let target: number;
    if (method === 'low-volume-hard') {
      const start = priority ? 8 : large ? LOW_VOLUME[answers.experience] : 4;
      target = start * recoveryFactor(answers);
      target = large ? Math.min(8, Math.max(5, target)) : Math.min(8, target);
    } else {
      target = Math.min(20, base + (priority ? 4 : 0)) * recoveryFactor(answers);
      if (method === 'high-volume' && !deficit) target *= 1.25;
      if (deficit) target = Math.min(target, base);
    }
    if (answers.otherSport === 'hard' && LEG_GROUPS.includes(group)) target *= 0.85;
    target = Math.min(target, 20, currentCap(answers));
    if (large) target = Math.max(4, target);
    if (!priority && SMALL.includes(group)) target = Math.min(SMALL_CAP, target);
    out[group] = Math.round(target * 10) / 10;
  }
  return out;
}

// --------------------------------------------------------------- Reparto

interface DayShape {
  title: string;
  focus: readonly MuscleGroup[];
}

const TORSO: DayShape = {
  title: 'Torso',
  focus: ['pecho', 'espalda', 'hombros', 'bíceps', 'tríceps', 'antebrazo'],
};
const LEGS: DayShape = {
  title: 'Pierna',
  focus: ['cuádriceps', 'isquiotibiales', 'glúteos', 'pantorrillas', 'core', 'lumbar', 'aductores'],
};
const PUSH: DayShape = { title: 'Empuje', focus: ['pecho', 'hombros', 'tríceps'] };
const PULL: DayShape = {
  title: 'Tirón',
  focus: ['espalda', 'hombros', 'bíceps', 'antebrazo'],
};
const FULL: DayShape = { title: 'Cuerpo completo', focus: MUSCLE_GROUPS };

const BODY_PARTS: Record<string, DayShape> = {
  chest: { title: 'Pecho', focus: ['pecho', 'tríceps'] },
  back: { title: 'Espalda', focus: ['espalda', 'bíceps', 'antebrazo'] },
  shoulders: { title: 'Hombros', focus: ['hombros', 'core'] },
  arms: { title: 'Brazos', focus: ['bíceps', 'tríceps', 'antebrazo', 'core'] },
  quads: { title: 'Cuádriceps', focus: ['cuádriceps', 'pantorrillas', 'aductores', 'core'] },
  hams: { title: 'Femoral y glúteo', focus: ['isquiotibiales', 'glúteos', 'lumbar'] },
};

const AUTO: Record<PlannerAnswers['daysPerWeek'], DayShape[]> = {
  2: [FULL, FULL],
  3: [FULL, FULL, FULL],
  4: [TORSO, LEGS, TORSO, LEGS],
  5: [TORSO, LEGS, PUSH, PULL, LEGS],
  6: [PUSH, PULL, LEGS, PUSH, PULL, LEGS],
};

export function titlesFor(shapes: DayShape[]): string[] {
  const seen = new Map<string, number>();
  return shapes.map(({ title }) => {
    const n = seen.get(title) ?? 0;
    seen.set(title, n + 1);
    return `${title} ${'ABCDEF'[n]}`;
  });
}

/** El reparto pedido o, si no cuadra con los días, el más cercano. */
function splitFor(answers: PlannerAnswers): {
  shapes: DayShape[];
  label: string;
  note: string;
} {
  const days = answers.daysPerWeek;
  const wanted = answers.split;
  const full = (n: number): DayShape[] => Array.from({ length: n }, () => FULL);
  const { chest, back, shoulders, arms, quads, hams } = BODY_PARTS;
  const ppl = [PUSH, PULL, LEGS];
  const table: Record<PlannerAnswers['split'], Record<number, DayShape[]>> = {
    auto: AUTO,
    'full-body': { 2: full(2), 3: full(3), 4: full(4), 5: full(5), 6: full(6) },
    'upper-lower': {
      2: [TORSO, LEGS],
      3: [TORSO, LEGS, FULL],
      4: [TORSO, LEGS, TORSO, LEGS],
      5: [TORSO, LEGS, TORSO, LEGS, TORSO],
      6: [TORSO, LEGS, TORSO, LEGS, TORSO, LEGS],
    },
    'push-pull-legs': {
      2: full(2),
      3: ppl,
      4: [...ppl, FULL],
      5: [...ppl, TORSO, LEGS],
      6: [...ppl, ...ppl],
    },
    'body-part': {
      2: full(2),
      3: ppl,
      4: [chest, back, LEGS, shoulders],
      5: [chest, back, LEGS, shoulders, arms],
      6: [chest, back, quads, shoulders, hams, arms],
    },
  };
  const shapes = table[wanted][days];
  const auto = {
    2: 'Cuerpo completo',
    3: 'Cuerpo completo',
    4: 'Torso/pierna',
    5: 'Torso/pierna y empuje/tirón',
    6: 'Empuje/tirón/pierna',
  }[days];
  const fits = SPLITS[wanted].days.includes(days);
  const label =
    wanted === 'auto'
      ? auto
      : fits
        ? SPLITS[wanted].name
        : `${[...new Set(shapes.map((s) => s.title))].join(', ')}`;
  const note =
    wanted === 'auto' || fits
      ? ''
      : ` «${SPLITS[wanted].name}» no cuadra con ${days} días: usamos lo más cercano.`;
  return { shapes, label, note };
}

/**
 * Orden de las sesiones para los días elegidos: la sesión N cae en el N-ésimo
 * día de la semana. Entre días seguidos se busca el menor choque.
 */
export function dayOrder(
  count: number,
  weekdays: number[],
  clash: (a: number, b: number) => number,
): number[] {
  const identity = Array.from({ length: count }, (_, i) => i);
  if (weekdays.length !== count) return identity;
  const sorted = [...weekdays].sort((a, b) => a - b);
  const pairs = identity.filter((i) => (sorted[(i + 1) % count] - sorted[i] + 7) % 7 === 1);
  const cost = (order: number[]) =>
    pairs.reduce((sum, i) => sum + clash(order[i], order[(i + 1) % count]), 0);
  let best = identity;
  let lowest = cost(identity);
  const visit = (order: number[], rest: number[]) => {
    if (!rest.length) {
      const value = cost(order);
      if (value < lowest) [best, lowest] = [order, value];
      return;
    }
    for (const next of rest) {
      visit([...order, next], rest.filter((i) => i !== next));
    }
  };
  visit([], identity);
  return best;
}

// ------------------------------------------------------------ Selección

interface Block {
  exercise: PoolExercise;
  sets: number;
  superset?: string;
}
type Days = Block[][];

export function contribution(exercise: PoolExercise, group: MuscleGroup): number {
  if (exercise.direct.includes(group)) return 1;
  return exercise.indirect.includes(group) ? 0.5 : 0;
}

const dayVolume = (day: Block[], group: MuscleGroup) =>
  day.reduce((sum, b) => sum + b.sets * contribution(b.exercise, group), 0);
const weekVolume = (days: Days, group: MuscleGroup) =>
  days.reduce((sum, day) => sum + dayVolume(day, group), 0);
const frequency = (days: Days, group: MuscleGroup) =>
  days.filter((day) => dayVolume(day, group) > 0).length;

interface Choice {
  /** Los dos primeros son los de la semana; el resto, para lo que no quepa. */
  picks: PoolExercise[];
  /** No hubo opción sin cargar una zona con molestias. */
  forced: boolean;
}

function choose(group: MuscleGroup, answers: PlannerAnswers): Choice {
  const usable = POOL.filter(
    (e) => e.direct.includes(group) && available(e, answers),
  );
  const free = usable.filter((e) => soreLoad(e, answers.soreAreas) === 0);
  if (!free.length) {
    const least = [...usable].sort(
      (a, b) =>
        soreLoad(a, answers.soreAreas) - soreLoad(b, answers.soreAreas) ||
        a.loads.length - b.loads.length,
    )[0];
    return { picks: least ? [least] : [], forced: Boolean(least) };
  }
  const novice = answers.experience === 'new';
  const rank = (e: PoolExercise) => {
    if (!novice) return 0;
    if (e.gear === 'barbell' && e.compound) return 2;
    return e.gear === 'body' && e.level !== 'beginner' ? 1 : 0;
  };
  const listed = (slugs: string[]) =>
    slugs
      .flatMap((slug) => free.filter((e) => e.slug === slug))
      .sort((a, b) => toolRank(a, answers.tools) - toolRank(b, answers.tools) || rank(a) - rank(b));
  const [first, second] = PREFERRED[group];
  const favorites = free.filter((e) => answers.favorites.includes(e.slug));
  // Lo del tipo preferido gana, aunque venga de la segunda lista.
  const liked = (list: PoolExercise[]) =>
    [...list].sort((x, y) => toolRank(x, answers.tools) - toolRank(y, answers.tools));
  const a = favorites[0] ?? liked([...listed(first).slice(0, 1), ...listed(second)])[0] ?? free[0];
  const b = [favorites[1], ...liked([...listed(second), ...listed(first)])].find(
    (e) => e && e !== a,
  );
  const main = b ? [a, b] : [a];
  const rest = [...listed(first), ...listed(second)].filter((e) => !main.includes(e));
  return { picks: [...main, ...new Set(rest)], forced: false };
}

// ------------------------------------------------------------- Límites

/** Trabajo directo que no basta con recibir de rebote en los multiarticulares. */
export interface Requirement {
  label: string;
  group: MuscleGroup;
  min: number;
  /** Con 30 minutos solo se cumple si cabe. */
  hard: boolean;
  counts: (exercise: PoolExercise) => boolean;
  picks: PoolExercise[];
}

export function requirementsFor(answers: PlannerAnswers): Requirement[] {
  const hard = answers.minutes >= 45;
  const make = (
    label: string,
    group: MuscleGroup,
    min: number,
    counts: (e: PoolExercise) => boolean,
    order: string[],
  ): Requirement => ({
    label,
    group,
    min,
    hard,
    counts,
    picks: order
      .map((slug) => findExercise(slug)!)
      .filter((e) => allowed(e, answers))
      .sort(
        (a, b) =>
          Number(answers.favorites.includes(b.slug)) - Number(answers.favorites.includes(a.slug)) ||
          toolRank(a, answers.tools) - toolRank(b, answers.tools),
      ),
  });
  const out = [
    make(
      'elevaciones laterales',
      'hombros',
      answers.minutes >= 60 ? 4 : hard ? 3 : 2,
      (e) => e.pattern === 'lateral-raise',
      ['lateral-raise', 'cable-lateral-raise', 'plate-loaded-lateral-raise', 'bodyweight-lateral-raise'],
    ),
  ];
  if (hard) {
    for (const group of ['bíceps', 'tríceps'] as const) {
      out.push(
        make(`trabajo directo de ${group}`, group, 3, (e) => e.direct.includes(group), PREFERRED[group].flat()),
      );
    }
  }
  if (answers.priorities.slice(0, 3).includes('hombros')) {
    out.push(
      make('deltoides posterior', 'hombros', 3, (e) => e.pattern === 'rear-delt', ['face-pull', 'machine-reverse-fly', 'rear-delt-fly']),
      make('press de hombro', 'hombros', 3, (e) => e.pattern === 'v-press', PREFERRED.hombros[1]),
    );
  }
  return out;
}

interface Limits {
  answers: PlannerAnswers;
  shapes: DayShape[];
  priorities: MuscleGroup[];
  requirements: Requirement[];
}

const isPriority = (limits: Limits, e: PoolExercise) =>
  e.direct.some((g) => limits.priorities.includes(g));
const exerciseCap = (limits: Limits, e: PoolExercise) =>
  isPriority(limits, e) ? PRIORITY_EXERCISE_CAP : EXERCISE_CAP;
const directSets = (days: Days, group: MuscleGroup) =>
  days.flat().reduce((n, b) => n + (b.exercise.direct.includes(group) ? b.sets : 0), 0);
const countOf = (days: Days, r: Requirement) =>
  days.flat().reduce((n, b) => n + (r.counts(b.exercise) ? b.sets : 0), 0);

/** ¿Cabe una serie más de este ejercicio ese día? (El tiempo se mira aparte.) */
function canAdd(limits: Limits, days: Days, d: number, exercise: PoolExercise): boolean {
  const day = days[d];
  const found = day.find((b) => b.exercise === exercise);
  if ((found?.sets ?? 0) >= exerciseCap(limits, exercise)) return false;
  for (const group of SMALL) {
    if (limits.priorities.includes(group) || !exercise.direct.includes(group)) continue;
    if (directSets(days, group) >= SMALL_CAP) return false;
    const other = day.some(
      (b) => b.sets && b.exercise !== exercise && b.exercise.direct.includes(group),
    );
    if (group === 'core' && other) return false;
  }
  return MUSCLE_GROUPS.every(
    (g) => dayVolume(day, g) + contribution(exercise, g) <= SESSION_CAP,
  );
}

function addSet(day: Block[], exercise: PoolExercise) {
  const found = day.find((b) => b.exercise === exercise);
  if (found) found.sets += 1;
  else day.push({ exercise, sets: 1 });
}

const size = (day: Block[]) => day.reduce((sum, b) => sum + b.sets, 0);

const eligibleDays = (limits: Limits, group: MuscleGroup) =>
  limits.shapes.flatMap((shape, i) => (shape.focus.includes(group) ? [i] : []));

/** El press no va en el día de tirón. */
const fitsDay = (limits: Limits, d: number, e: PoolExercise) =>
  !(limits.shapes[d] === PULL && e.pattern === 'v-press');

function allocate(
  limits: Limits,
  targets: Partial<Record<MuscleGroup, number>>,
  forced: Set<MuscleGroup>,
  missing: Set<MuscleGroup>,
): Days {
  const days: Days = limits.shapes.map(() => []);
  for (const group of ORDER) {
    const target = targets[group];
    if (!target) continue;
    let need = Math.round(target - weekVolume(days, group));
    if (need <= 0) continue;
    if (LARGE.includes(group)) need = Math.max(2, need);
    const choice = choose(group, limits.answers);
    if (!choice.picks.length) {
      missing.add(group);
      continue;
    }
    if (choice.forced) forced.add(group);
    const eligible = eligibleDays(limits, group);
    const count = Math.min(
      eligible.length,
      need >= eligible.length * 2 ? eligible.length : Math.max(1, Math.floor(need / 2)),
    );
    const used = [...eligible]
      .sort((a, b) => size(days[a]) - size(days[b]) || a - b)
      .slice(0, count)
      .sort((a, b) => a - b);
    const variety = Math.min(2, choice.picks.length);
    used.forEach((d, n) => {
      const sets = Math.floor(need / count) + (n < need % count ? 1 : 0);
      const first = choice.picks[n % variety];
      const order = [first, ...choice.picks.filter((e) => e !== first)];
      for (let i = 0; i < sets; i++) {
        const pick = order.find((e) => fitsDay(limits, d, e) && canAdd(limits, days, d, e));
        if (!pick) break;
        addSet(days[d], pick);
      }
    });
  }
  return days;
}

/** Completa el trabajo directo mínimo, repartido entre días. */
function ensureRequirements(limits: Limits, days: Days) {
  for (const r of limits.requirements) {
    const here = (d: number) =>
      days[d].reduce((n, b) => n + (r.counts(b.exercise) ? b.sets : 0), 0);
    while (countOf(days, r) < r.min) {
      // Primero se completa el día que quedó con una sola serie.
      const turn = (d: number) => (here(d) === 1 ? 0 : here(d) === 0 ? 1 : 2);
      const eligible = eligibleDays(limits, r.group).sort(
        (a, b) => turn(a) - turn(b) || size(days[a]) - size(days[b]) || a - b,
      );
      let added = false;
      for (const d of eligible) {
        const present = days[d].map((b) => b.exercise).filter(r.counts);
        const alternate = r.picks.slice(d % 2, (d % 2) + 1);
        const pick = [...present, ...alternate, ...r.picks].find(
          (e) => fitsDay(limits, d, e) && canAdd(limits, days, d, e),
        );
        if (!pick) continue;
        addSet(days[d], pick);
        added = true;
        break;
      }
      if (!added) break;
    }
  }
}

function dropEmpty(days: Days) {
  days.forEach((day, i) => {
    days[i] = day.filter((b) => b.sets > 0);
  });
}

/**
 * Quita series que sobran: las de un músculo por encima de `over` sin dejar
 * a ningún otro por debajo de `keep`.
 */
function trimExcess(
  limits: Limits,
  days: Days,
  over: (group: MuscleGroup) => number,
  keep: (group: MuscleGroup) => number,
  /** Solo quita trabajo directo del músculo que sobra, no el que lo roza. */
  directOnly = false,
) {
  const groups = (b: Block) => [...b.exercise.direct, ...b.exercise.indirect];
  for (;;) {
    const block = days
      .flat()
      .filter(
        (b) =>
          b.sets > 0 &&
          limits.requirements.every(
            (r) => !r.counts(b.exercise) || countOf(days, r) - 1 >= r.min,
          ) &&
          (directOnly ? b.exercise.direct : groups(b)).some(
            (g) => weekVolume(days, g) > over(g),
          ) &&
          groups(b).every(
            (g) => weekVolume(days, g) - contribution(b.exercise, g) >= keep(g),
          ),
      )
      .sort(
        (a, b) =>
          Number(isPriority(limits, a.exercise)) - Number(isPriority(limits, b.exercise)) ||
          b.sets - a.sets,
      )[0];
    if (!block) break;
    block.sets -= 1;
  }
  dropEmpty(days);
}

// ---------------------------------------------------------------- Tiempo

const restOf = (exercise: PoolExercise) =>
  exercise.compound ? COMPOUND_REST : ISOLATION_REST;

function sessionSeconds(day: Block[]): number {
  let total = WARMUP_S;
  for (const block of day) {
    const work = block.exercise.unilateral ? WORK_S * 2 : WORK_S;
    total += block.sets * (work + restOf(block.exercise));
    const partner = day.find((b) => b.exercise.slug === block.superset);
    // Cada pareja de series ahorra un descanso: se descuenta a medias.
    if (partner) {
      total -= (Math.min(block.sets, partner.sets) * ISOLATION_REST) / 2;
    }
  }
  return total;
}

const OPPOSITES: Array<[MuscleGroup, MuscleGroup]> = [
  ['bíceps', 'tríceps'],
  ['cuádriceps', 'isquiotibiales'],
  ['pecho', 'espalda'],
  ['pecho', 'hombros'],
];

function pairSupersets(day: Block[]) {
  const free = (b: Block) => !b.exercise.compound && !b.superset;
  const opposite = (a: PoolExercise, b: PoolExercise) =>
    OPPOSITES.some(([x, y]) => {
      // El pecho solo se opone al hombro posterior.
      if (y === 'hombros') {
        return (
          (a.pattern === 'fly' && b.pattern === 'rear-delt') ||
          (b.pattern === 'fly' && a.pattern === 'rear-delt')
        );
      }
      return (
        (a.direct.includes(x) && b.direct.includes(y)) ||
        (a.direct.includes(y) && b.direct.includes(x))
      );
    });
  for (const a of day) {
    if (!free(a)) continue;
    const b = day.find((o) => o !== a && free(o) && opposite(a.exercise, o.exercise));
    if (!b) continue;
    a.superset = b.exercise.slug;
    b.superset = a.exercise.slug;
  }
}

/** Quita una serie del día; false si ya no queda qué quitar. */
function removeSet(
  limits: Limits,
  days: Days,
  dayIndex: number,
  targets: Partial<Record<MuscleGroup, number>>,
): boolean {
  const day = days[dayIndex];
  const keeps = (b: Block, groups: MuscleGroup[]) =>
    groups.every((g) => {
      const value = contribution(b.exercise, g);
      if (!value) return true;
      const losesDay = b.sets * value <= value && dayVolume(day, g) <= value;
      return (
        weekVolume(days, g) - value >= 4 &&
        !(LARGE.includes(g) && losesDay && frequency(days, g) <= 2)
      );
    });
  const breaks = (b: Block, onlyHard: boolean) =>
    limits.requirements.some(
      (r) => (r.hard || !onlyHard) && r.counts(b.exercise) && countOf(days, r) <= r.min,
    );
  const first = (b: Block) => isPriority(limits, b.exercise);
  const stages: Array<(b: Block) => boolean> = [
    (b) => !first(b) && !breaks(b, false) && keeps(b, OWN_TARGET),
    (b) => !first(b) && !breaks(b, false) && keeps(b, LARGE),
    (b) => !first(b) && !breaks(b, true) && keeps(b, LARGE),
    (b) => !breaks(b, true) && keeps(b, LARGE),
    () => true,
  ];
  const score = (b: Block) => {
    const ratios = [...b.exercise.direct, ...b.exercise.indirect]
      .filter((g) => targets[g])
      .map((g) => (weekVolume(days, g) - contribution(b.exercise, g)) / targets[g]!);
    return (
      Math.min(2, ...ratios) +
      0.05 * b.sets -
      (b.exercise.compound ? 0.25 : 0) -
      (limits.answers.favorites.includes(b.exercise.slug) ? 0.2 : 0)
    );
  };
  // Antes que nada, no agrandar lo que les falta a los músculos grandes.
  const harm = (b: Block) =>
    LARGE.reduce((sum, g) => {
      const now = weekVolume(days, g);
      const after = now - contribution(b.exercise, g);
      return sum + Math.max(0, 4 - after) - Math.max(0, 4 - now);
    }, 0) + (breaks(b, true) ? 1 : 0);
  for (const stage of stages) {
    const found = day
      .filter(stage)
      .map((block) => ({ block, harm: harm(block), value: score(block) }))
      .sort((a, b) => a.harm - b.harm || b.value - a.value)[0];
    if (!found) continue;
    found.block.sets -= 1;
    if (!found.block.sets) {
      for (const other of day) {
        if (other.superset === found.block.exercise.slug) delete other.superset;
      }
      days[dayIndex] = day.filter((b) => b.sets > 0);
    }
    return true;
  }
  return false;
}

/** Superseries primero; después se quitan series. Devuelve si hubo recorte. */
function fitTime(
  limits: Limits,
  days: Days,
  targets: Partial<Record<MuscleGroup, number>>,
): boolean {
  const limit = limits.answers.minutes * 60;
  if (limits.answers.supersets) {
    for (const day of days) {
      if (sessionSeconds(day) > limit) pairSupersets(day);
    }
  }
  let trimmed = false;
  for (;;) {
    const longest = days
      .map((day, i) => ({ i, seconds: sessionSeconds(day) }))
      .sort((a, b) => b.seconds - a.seconds || a.i - b.i)[0];
    if (longest.seconds <= limit) return trimmed;
    if (!removeSet(limits, days, longest.i, targets)) return trimmed;
    trimmed = true;
  }
}

/**
 * El recorte va serie por serie y puede dejar algo corto mientras otra cosa
 * tiene de más: se cambian series sin alargar la sesión.
 */
function rebalance(limits: Limits, days: Days) {
  const limit = limits.answers.minutes * 60;
  const hard = limits.requirements.filter((r) => r.hard);
  const deficit = () =>
    LARGE.reduce((sum, g) => sum + Math.max(0, 4 - weekVolume(days, g)), 0) +
    hard.reduce((sum, r) => sum + Math.max(0, r.min - countOf(days, r)), 0);
  const swap = (): boolean => {
    const before = deficit();
    if (!before) return false;
    const receivers = [
      ...new Set([
        ...days
          .flat()
          .map((b) => b.exercise)
          .filter((e) => e.direct.some((g) => LARGE.includes(g) && weekVolume(days, g) < 4)),
        ...hard.filter((r) => countOf(days, r) < r.min).flatMap((r) => r.picks),
      ]),
    ];
    for (let d = 0; d < days.length; d++) {
      for (const donor of days[d].filter((b) => b.sets && !b.superset)) {
        for (const exercise of receivers) {
          if (exercise === donor.exercise) continue;
          if (!exercise.direct.some((g) => limits.shapes[d].focus.includes(g))) continue;
          donor.sets -= 1;
          if (fitsDay(limits, d, exercise) && canAdd(limits, days, d, exercise)) {
            const found = days[d].find((b) => b.exercise === exercise);
            addSet(days[d], exercise);
            if (deficit() < before && sessionSeconds(days[d]) <= limit) return true;
            if (found) found.sets -= 1;
            else days[d].pop();
          }
          donor.sets += 1;
        }
      }
    }
    return false;
  };
  while (swap()) dropEmpty(days);
}

/** El tiempo que sobre va a prioridades y músculos grandes bajo su objetivo. */
function fillSpare(
  limits: Limits,
  days: Days,
  targets: Partial<Record<MuscleGroup, number>>,
) {
  const limit = limits.answers.minutes * 60;
  const cap = currentCap(limits.answers);
  const tooMuch = (e: PoolExercise) =>
    e.direct.some(
      (g) => targets[g] && weekVolume(days, g) + 1 > Math.max(cap, targets[g]!),
    );
  const add = (): boolean => {
    const short = ORDER.filter(
      (g) =>
        targets[g] &&
        (limits.priorities.includes(g) || LARGE.includes(g)) &&
        Math.round(targets[g]! - weekVolume(days, g)) >= 1,
    ).sort(
      (a, b) =>
        Number(limits.priorities.includes(b)) - Number(limits.priorities.includes(a)) ||
        weekVolume(days, a) / targets[a]! - weekVolume(days, b) / targets[b]!,
    );
    for (const group of short) {
      const { picks } = choose(group, limits.answers);
      const eligible = eligibleDays(limits, group).sort(
        (a, b) => sessionSeconds(days[a]) - sessionSeconds(days[b]) || a - b,
      );
      for (const d of eligible) {
        const present = days[d].map((b) => b.exercise).filter((e) => e.direct.includes(group));
        for (const e of [...present, ...picks]) {
          if (!fitsDay(limits, d, e) || !canAdd(limits, days, d, e) || tooMuch(e)) continue;
          const found = days[d].find((b) => b.exercise === e);
          addSet(days[d], e);
          if (sessionSeconds(days[d]) <= limit) return true;
          if (found) found.sets -= 1;
          else days[d].pop();
        }
      }
    }
    return false;
  };
  while (add());
}

/**
 * Un favorito que no entró toma el lugar de otro ejercicio del mismo músculo,
 * si nada de lo demás empeora y sigue cabiendo en el tiempo.
 */
function placeFavorites(limits: Limits, days: Days) {
  const { answers } = limits;
  const limit = answers.minutes * 60;
  const short = () =>
    LARGE.reduce((sum, g) => sum + Math.max(0, 4 - weekVolume(days, g)), 0) +
    limits.requirements.reduce((sum, r) => sum + Math.max(0, r.min - countOf(days, r)), 0);
  for (const slug of answers.favorites) {
    const favorite = findExercise(slug);
    if (!favorite || !allowed(favorite, answers)) continue;
    if (days.flat().some((b) => b.exercise === favorite)) continue;
    const before = short();
    const spots = days
      .flatMap((day, d) => day.map((block) => ({ block, d })))
      .filter(
        ({ block }) =>
          !answers.favorites.includes(block.exercise.slug) &&
          block.sets <= exerciseCap(limits, favorite) &&
          block.exercise.direct.some((g) => favorite.direct.includes(g)),
      )
      .sort(
        (a, b) =>
          Number(b.block.exercise.pattern === favorite.pattern) -
          Number(a.block.exercise.pattern === favorite.pattern),
      );
    for (const { block, d } of spots) {
      if (!fitsDay(limits, d, favorite) || block.superset) continue;
      const original = block.exercise;
      const { sets } = block;
      block.sets = 0;
      const room = Array.from({ length: sets }, () => {
        const ok = canAdd(limits, days, d, favorite);
        if (ok) addSet(days[d], favorite);
        return ok;
      }).every(Boolean);
      if (room && short() <= before && sessionSeconds(days[d]) <= limit) break;
      days[d] = days[d].filter((b) => b.exercise !== favorite);
      block.exercise = original;
      block.sets = sets;
    }
    dropEmpty(days);
  }
}

/**
 * Tras recortar, dos ejercicios para lo mismo con una serie suelta se juntan
 * en uno: menos cambios de estación en el mismo tiempo.
 */
function mergeSingles(limits: Limits, days: Days) {
  const same = (a: PoolExercise, b: PoolExercise) =>
    a.pattern === b.pattern &&
    a.compound === b.compound &&
    a.unilateral === b.unilateral &&
    a.direct.join() === b.direct.join() &&
    a.indirect.join() === b.indirect.join();
  const elsewhere = (day: Block[], slug: string) =>
    days.some((d) => d !== day && d.some((b) => b.sets && b.exercise.slug === slug));
  for (const day of days) {
    for (const block of day) {
      if (block.sets !== 1 || block.superset) continue;
      const other = day.find(
        (b) => b !== block && b.sets && !b.superset && same(b.exercise, block.exercise),
      );
      if (!other) continue;
      // Se queda el favorito o, si no, el que menos se repite en otros días.
      const liked = (b: Block) => limits.answers.favorites.includes(b.exercise.slug);
      const keepBlock =
        liked(block) ||
        (!liked(other) &&
          other.sets === 1 &&
          elsewhere(day, other.exercise.slug) &&
          !elsewhere(day, block.exercise.slug));
      const [kept, gone] = keepBlock ? [block, other] : [other, block];
      if (kept.sets + gone.sets > exerciseCap(limits, kept.exercise)) continue;
      kept.sets += gone.sets;
      gone.sets = 0;
    }
  }
  dropEmpty(days);
}

// ---------------------------------------------------------------- Salida

const RIR_BY_WEEK: Record<HypertrophyMethod, number[]> = {
  balanced: [3, 2, 2, 1, 1, 1],
  'high-volume': [3, 3, 2, 2, 2, 2],
  'low-volume-hard': [1, 1, 1, 0, 0, 0],
  'top-set-backoff': [3, 2, 2, 1, 1, 1],
};

function rirFor(
  week: number,
  exercise: PoolExercise,
  answers: PlannerAnswers,
): number {
  const method = methodFor(answers);
  const stable = exercise.gear === 'machine' || exercise.gear === 'cable';
  let rir = RIR_BY_WEEK[method][week - 1];
  // Al fallo solo en aislamientos o en máquina y polea.
  if (method === 'low-volume-hard') {
    if (exercise.compound && !stable) rir = Math.max(1, rir);
  } else if (week === WEEKS && method !== 'high-volume' && !exercise.compound && stable) {
    rir = 0;
  }
  return careful(answers) ? Math.max(2, rir) : rir;
}

const REP_RANGES: Record<PlannerAnswers['reps'], Record<'compound' | 'isolation', [number, number]>> = {
  mixed: { compound: [6, 10], isolation: [10, 15] },
  low: { compound: [5, 8], isolation: [8, 12] },
  high: { compound: [10, 15], isolation: [15, 20] },
};

export function repRange(
  reps: PlannerAnswers['reps'],
  exercise: PoolExercise,
): [number, number] {
  // Sin poder ajustar el peso, el rango tiene que ser amplio.
  if (exercise.gear === 'body') return [8, 20];
  return REP_RANGES[reps][exercise.compound ? 'compound' : 'isolation'];
}

/** Primer multiarticular con carga de cada músculo grande en la sesión. */
function topSets(day: Block[], answers: PlannerAnswers): Set<Block> {
  const done = new Set<MuscleGroup>();
  const out = new Set<Block>();
  if (methodFor(answers) !== 'top-set-backoff') return out;
  for (const block of day) {
    const { exercise } = block;
    if (!exercise.compound || exercise.gear === 'body') continue;
    const groups = exercise.direct.filter((g) => LARGE.includes(g) && !done.has(g));
    if (!groups.length) continue;
    groups.forEach((g) => done.add(g));
    out.add(block);
  }
  return out;
}

/** Semana 1: alrededor del 80 % de las series. */
function firstWeek(day: Block[]): number[] {
  const sets = day.map((b) => b.sets);
  const total = sets.reduce((a, b) => a + b, 0);
  for (let extra = total - Math.round(total * 0.8); extra > 0; extra--) {
    const i = sets.indexOf(Math.max(...sets));
    if (sets[i] <= 1) break;
    sets[i] -= 1;
  }
  return sets;
}

function ordered(day: Block[], priorities: MuscleGroup[]): Block[] {
  const rank = (b: Block) =>
    (b.exercise.direct.includes('core') ? 20 : b.exercise.compound ? 0 : 10) +
    (b.exercise.direct.some((g) => priorities.includes(g)) ? 0 : 1);
  const sorted = [...day].sort((a, b) => rank(a) - rank(b));
  const out: Block[] = [];
  for (const block of sorted) {
    if (out.includes(block)) continue;
    out.push(block);
    const partner = sorted.find((b) => b.exercise.slug === block.superset);
    if (partner && !out.includes(partner)) out.push(partner);
  }
  return out;
}

function prescribe(
  block: Block,
  count: number,
  week: number,
  day: Block[],
  top: boolean,
  answers: PlannerAnswers,
): PrescribedExercise {
  const { exercise } = block;
  const [reps, repsMax] = top ? [8, 12] : repRange(answers.reps, exercise);
  const set: PlannedSet = {
    reps,
    repsMax,
    weightKg: null,
    rir: rirFor(week, exercise, answers),
  };
  const sets = Array.from({ length: count }, () => ({ ...set }));
  if (top) sets[0] = { reps: 5, repsMax: 8, weightKg: null, rir: careful(answers) ? 2 : 1 };
  const partner = day.find((b) => b.exercise.slug === block.superset);
  const notes = [
    top ? 'Primera serie pesada; en las demás usa 10–15 % menos peso.' : '',
    partner ? `En superserie con ${partner.exercise.name}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    slug: exercise.slug,
    name: exercise.name,
    sets,
    restS: restOf(exercise),
    ...(notes ? { notes } : {}),
  };
}

export function summarizeMuscles(
  volume: (group: MuscleGroup) => number,
  priorities: MuscleGroup[],
): MuscleVolume[] {
  return MUSCLE_GROUPS.map((group) => ({
    group,
    sets: volume(group),
    tier: tierOf(volume(group)),
    priority: priorities.includes(group),
  })).filter((m) => m.sets > 0 || m.priority);
}

/** Razones que dependen del contexto, comunes a los dos objetivos. */
export function contextReasons(answers: PlannerAnswers): Reason[] {
  const out: Reason[] = [];
  if (answers.phase === 'deficit') {
    out.push({
      title: 'Déficit calórico',
      text: 'No subimos el volumen por encima de tu punto de partida y es normal ganar menos músculo. Es criterio práctico.',
      evidence: [],
    });
  }
  if (answers.otherSport !== 'none') {
    out.push({
      title: 'Tu otro deporte',
      text:
        (answers.otherSport === 'hard'
          ? 'Bajamos 15 % la pierna y evitamos cargarla en días seguidos cuando se puede. '
          : 'El cardio no frena músculo ni fuerza máxima. ') +
        'Sepáralo 3 horas o más de las pesas.',
      evidence: ['schumann-2022'],
    });
  }
  if (answers.missingStations.length || answers.unavailable.length || answers.tools !== 'mixed') {
    out.push({
      title: 'Tu equipo',
      text: 'Armamos la rutina con lo que tienes. Máquina o peso libre dan resultados parecidos; la fuerza mejora sobre todo en lo que practicas.',
      evidence: ['machines-2022'],
    });
  }
  if (answers.soreAreas.length) {
    out.push({
      title: 'Molestias',
      text: 'Quitamos o cambiamos lo que más carga lo que marcaste. No es consejo médico.',
      evidence: ['smith-2017'],
    });
  }
  return out;
}

export function healthWarnings(answers: PlannerAnswers): string[] {
  const out: string[] = [];
  if (answers.soreAreas.length) {
    const areas = answers.soreAreas.map((a) => SORE_LABELS[a]).join(', ');
    out.push(
      `Evitamos lo que más carga: ${areas}. Esto no es consejo médico; si duele, empeora o no se quita, consulta a un profesional de la salud.`,
    );
  }
  if (answers.age === 'under-18') {
    out.push('Eres menor de edad: entrena con supervisión de una persona adulta que sepa de técnica.');
  }
  return out;
}

function methodText(answers: PlannerAnswers, large: number[]): string {
  const method = methodFor(answers);
  const rir = RIR_BY_WEEK[method];
  const numbers = large.length
    ? ` Aquí: ${Math.min(...large)} a ${Math.max(...large)} series por músculo grande y de ${rir[0]} a ${careful(answers) ? Math.max(2, rir[WEEKS - 1]) : rir[WEEKS - 1]} repeticiones en reserva.`
    : '';
  const forced =
    answers.experience === 'new' && answers.method !== 'auto' && answers.method !== 'balanced'
      ? ' Mientras empiezas usamos la equilibrada.'
      : '';
  return `${METHODS[method].name}: ${METHODS[method].pitch}${numbers}${forced}`;
}

function directText(days: Days): string {
  const lateral = days
    .flat()
    .reduce((n, b) => n + (b.exercise.pattern === 'lateral-raise' ? b.sets : 0), 0);
  if (!lateral) return '';
  return ` El hombro lleva trabajo directo: ${lateral} series de elevaciones laterales, porque la banca casi solo trabaja su parte de adelante.`;
}

function reasonsFor(
  answers: PlannerAnswers,
  days: Days,
  muscles: MuscleVolume[],
  longest: number,
  split: { label: string; note: string },
): Reason[] {
  const large = muscles.filter((m) => LARGE.includes(m.group)).map((m) => m.sets);
  const range = large.length
    ? `entre ${Math.min(...large)} y ${Math.max(...large)}`
    : 'muy pocas';
  const target = targetsFor({ ...answers, priorities: [] }).cuádriceps!;
  const priorities = muscles.filter((m) => m.priority);
  const perSession = Math.max(
    ...days.flatMap((day) => MUSCLE_GROUPS.map((g) => dayVolume(day, g))),
  );
  const supersets = days.some((day) => day.some((b) => b.superset));
  const top = days.some((day) => topSets(day, answers).size);
  const [low, high] = repRange(answers.reps, findExercise('leg-press')!);
  const [low2, high2] = repRange(answers.reps, findExercise('leg-extension')!);
  const method = methodFor(answers);
  return [
    {
      title: 'Por qué esta metodología',
      text: methodText(answers, large),
      evidence: METHODS[method].evidence,
    },
    {
      title: 'Series por semana',
      text:
        `Tu punto de partida son ${target} series por músculo grande; en una semana normal quedan ${range}, contando 1 la directa y 0.5 la indirecta.` +
        (priorities.length
          ? ` Con prioridad: ${priorities.map((m) => `${m.group} ${m.sets}`).join(', ')}.`
          : '') +
        directText(days),
      evidence: ['pelland-2026', 'acsm-2026'],
    },
    {
      title: 'Punto de partida',
      text: 'Partimos de tu experiencia y lo ajustamos por recuperación, edad, lo que haces hoy y lo que pediste. No sube solo: si hace falta más, lo proponen las revisiones.',
      evidence: ['volume-increase-2025'],
    },
    {
      title: 'Días y división',
      text: `${answers.daysPerWeek} días: ${split.label.toLowerCase()}. A igual volumen, la división importa poco.${split.note}`,
      evidence: ['schoenfeld-2019', 'split-2024'],
    },
    {
      title: 'Series por sesión',
      text: `Lo máximo para un músculo en un día son ${perSession} series; arriba de unas 11 no se ve mejora añadida.`,
      evidence: ['remmert-2026'],
    },
    {
      title: 'Cerca del fallo',
      text: careful(answers)
        ? 'Siempre dejas al menos 2 repeticiones en reserva (RIR); no vas al fallo.'
        : 'El RIR de cada semana es cuántas repeticiones te quedan sin hacer. A 0 solo llegas en aislamientos o en máquina y polea.',
      evidence: ['robinson-2024', 'halperin-2022'],
    },
    {
      title: 'Repeticiones y carga',
      text:
        answers.equipment === 'bodyweight'
          ? 'Rangos amplios, de 8 a 20 repeticiones: cerca del fallo se crece parecido con más o menos carga.'
          : `${low} a ${high} repeticiones en multiarticulares y ${low2} a ${high2} en aislamientos` +
            (top ? ', salvo la serie pesada (5 a 8) y sus descargas (8 a 12).' : '; elige el peso que te deje el RIR indicado.'),
      evidence: ['lopez-2021'],
    },
    {
      title: 'Descansos',
      text: `${COMPOUND_REST} s en multiarticulares y ${ISOLATION_REST} s en aislamientos.`,
      evidence: ['singer-2024'],
    },
    {
      title: 'Ejercicios',
      text: 'Primero los multiarticulares. Se repiten las 6 semanas para que puedas ver tu progreso, con variantes distintas dentro de la semana.',
      evidence: ['kassiano-2022'],
    },
    {
      title: 'Tu tiempo',
      text:
        `La sesión más larga dura unos ${longest} de tus ${answers.minutes} minutos.` +
        (supersets ? ' Las superseries de músculos opuestos ahorran descanso.' : ''),
      evidence: supersets ? ['iversen-2021', 'superset-2025'] : ['iversen-2021'],
    },
    {
      title: 'Sin descarga fija',
      text: 'No hay semana de descarga programada: se propone si tus revisiones muestran fatiga.',
      evidence: ['coleman-2024', 'deload-2026'],
    },
    {
      title: 'Bloque de 6 semanas',
      text: 'La primera semana lleva cerca del 80 % de las series para que te adaptes. La duración es criterio práctico.',
      evidence: [],
    },
    ...contextReasons(answers),
  ];
}

export function buildHypertrophy(answers: PlannerAnswers): {
  days: ProgramDayPlan[];
  summary: PlanSummary;
} {
  const split = splitFor(answers);
  const targets = targetsFor(answers);
  const priorities = answers.priorities.slice(0, 3);
  const forced = new Set<MuscleGroup>();
  const missing = new Set<MuscleGroup>();
  const limits: Limits = {
    answers,
    shapes: split.shapes,
    priorities,
    requirements: requirementsFor(answers),
  };
  const days = allocate(limits, targets, forced, missing);
  ensureRequirements(limits, days);

  const keep = (g: MuscleGroup) => targets[g] ?? 0;
  const slack = methodFor(answers) === 'low-volume-hard' ? 1 : 2;
  trimExcess(limits, days, (g) => (targets[g] ?? Infinity) + slack, keep);
  const cap = currentCap(answers);
  if (cap < Infinity) {
    trimExcess(
      limits,
      days,
      (g) => (targets[g] ? Math.max(cap, targets[g]!) : Infinity),
      (g) => Math.min(keep(g), 4),
      true,
    );
  }
  const trimmed = fitTime(limits, days, targets);
  if (trimmed) rebalance(limits, days);
  fillSpare(limits, days, targets);
  placeFavorites(limits, days);
  mergeSingles(limits, days);

  const legs = (day: Block[]) => LEG_GROUPS.some((g) => directSets([day], g) > 0);
  const order = dayOrder(days.length, answers.weekdays, (a, b) => {
    const shared = LARGE.filter(
      (g) => directSets([days[a]], g) >= 2 && directSets([days[b]], g) >= 2,
    ).length;
    return shared + (answers.otherSport === 'hard' && legs(days[a]) && legs(days[b]) ? 10 : 0);
  });
  const shapes = order.map((i) => split.shapes[i]);
  const blocks = order.map((i) => ordered(days[i], priorities));
  const titles = titlesFor(shapes);
  const plan: ProgramDayPlan[] = [];
  for (let week = 1; week <= WEEKS; week++) {
    blocks.forEach((day, d) => {
      const counts = week === 1 ? firstWeek(day) : day.map((b) => b.sets);
      plan.push({
        week,
        day: d + 1,
        title: titles[d],
        exercises: day.map((b, i) =>
          prescribe(b, counts[i], week, day, topSets(day, answers).has(b), answers),
        ),
      });
    });
  }

  const muscles = summarizeMuscles((g) => weekVolume(blocks, g), priorities);
  const longest = Math.ceil(Math.max(...blocks.map(sessionSeconds)) / 60);

  const warnings = healthWarnings(answers);
  for (const r of limits.requirements) {
    if (r.hard && countOf(blocks, r) < r.min) {
      warnings.push(`No alcanzamos ${r.min} series de ${r.label} con tu equipo, molestias o tiempo.`);
    }
  }
  const list = (groups: MuscleGroup[]) => groups.join(', ');
  if (forced.size) {
    warnings.push(
      `Para ${list([...forced])} no hay opción que evite tus molestias: elegimos la que menos carga. Hazla suave y sáltala si duele.`,
    );
  }
  if (missing.size) {
    warnings.push(`Con tu equipo y exclusiones no hay ejercicio directo para: ${list([...missing])}.`);
  }
  const low = LARGE.filter((g) => weekVolume(blocks, g) < 4);
  if (low.length) {
    warnings.push(
      `Quedan por debajo de 4 series semanales: ${list(low)}. Suma minutos o días, o revisa tu equipo y exclusiones.`,
    );
  }
  const once = LARGE.filter((g) => frequency(blocks, g) === 1);
  if (once.length) {
    warnings.push(
      `Solo se entrenan una vez por semana: ${list(once)}.` +
        (answers.split === 'body-part' ? ' A igual volumen total, eso no perjudica.' : ''),
    );
  }
  const short = priorities.filter((g) => weekVolume(blocks, g) < targets[g]! - 2);
  if (trimmed) {
    warnings.push(
      `Recortamos series para caber en ${answers.minutes} minutos.` +
        (answers.supersets ? '' : ' Con superseries cabrían más.') +
        (short.length ? ` Tus prioridades quedaron cortas: ${list(short)}.` : ''),
    );
  }
  if (answers.equipment === 'bodyweight') {
    warnings.push(
      'La espalda se trabaja con una barra de dominadas. Si no tienes, excluye esos ejercicios; sin equipo cuesta cubrirla.',
    );
  }

  return {
    days: plan,
    summary: {
      name: `Hipertrofia · ${answers.daysPerWeek} días`,
      split: split.label,
      method: METHODS[methodFor(answers)].name,
      weeks: WEEKS,
      daysPerWeek: answers.daysPerWeek,
      longestSessionMin: longest,
      muscles,
      lifts: [],
      reasons: reasonsFor(answers, blocks, muscles, longest, split),
      warnings,
    },
  };
}
