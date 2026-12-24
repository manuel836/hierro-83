/** Borrador del cuestionario: qué se pregunta y cómo se vuelve un perfil. Puro. */
import { methodBlock } from './methods';
import type { NutriAnswers } from './types';

/** Campos que se escriben: se guardan como texto mientras se teclean. */
type Typed = 'age' | 'heightCm' | 'weightKg' | 'goalWeightKg' | 'knownMaintenance' | 'meet';

export type Draft = Partial<Omit<NutriAnswers, Typed>> & {
  ageText?: string;
  heightText?: string;
  weightText?: string;
  /** Vacío: sin meta de peso. */
  goalWeightText?: string;
  /** Vacío: no lo sabe. */
  knownText?: string;
  meetDate?: string;
  meetLimitText?: string;
  /** ¿Contar calorías le ha causado ansiedad, culpa o atracones? */
  counting?: 'no' | 'sometimes' | 'yes';
};

export type StepId =
  | 'goal'
  | 'sex'
  | 'safety'
  | 'counting'
  | 'body'
  | 'body-fat'
  | 'goal-weight'
  | 'meet'
  | 'experience'
  | 'training-days'
  | 'training-minutes'
  | 'train-time'
  | 'cardio'
  | 'job'
  | 'steps'
  | 'sleep'
  | 'known'
  | 'dieted'
  | 'pace'
  | 'method'
  | 'diet'
  | 'allergens'
  | 'foods'
  | 'meals'
  | 'hungry'
  | 'day-pattern'
  | 'cooking'
  | 'budget'
  | 'eating-out'
  | 'tracking'
  | 'obstacles'
  | 'drinks'
  | 'alcohol'
  | 'caffeine'
  | 'bedtime'
  | 'supplements'
  | 'plan';

export type SectionId = 'goal' | 'health' | 'body' | 'day' | 'food' | 'habits' | 'plan';

export const SECTION_LABELS: Record<SectionId, string> = {
  goal: 'Tu objetivo',
  health: 'Tu salud',
  body: 'Tu cuerpo',
  day: 'Tu día',
  food: 'Tu forma de comer',
  habits: 'Tus hábitos',
  plan: 'Tu plan',
};

/** Preguntas en orden; cambian con las respuestas. La seguridad va al principio. */
export function stepsFor(draft: Draft): { id: StepId; section: SectionId }[] {
  const changes = draft.goal === 'lose' || draft.goal === 'gain';
  const losing = draft.goal === 'lose' || draft.goal === 'recomp';
  const trains = (draft.trainingDays ?? 1) > 0;
  const list: [SectionId, StepId, boolean][] = [
    ['goal', 'goal', true],
    ['health', 'sex', true],
    ['health', 'safety', true],
    ['health', 'counting', true],
    ['body', 'body', true],
    ['body', 'body-fat', true],
    ['body', 'goal-weight', changes],
    ['body', 'meet', draft.goal !== 'gain'],
    ['day', 'experience', true],
    ['day', 'training-days', true],
    ['day', 'training-minutes', trains],
    ['day', 'train-time', trains],
    ['day', 'cardio', true],
    ['day', 'job', true],
    ['day', 'steps', true],
    ['day', 'sleep', true],
    ['day', 'known', draft.counting !== 'yes'],
    ['day', 'dieted', losing],
    ['day', 'pace', changes],
    // Primero la dieta: algunas formas de comer dependen de ella.
    ['food', 'diet', true],
    ['food', 'method', true],
    ['food', 'allergens', true],
    ['food', 'foods', true],
    ['food', 'meals', true],
    ['food', 'hungry', true],
    [
      'food',
      'day-pattern',
      trains && draft.trainingDays !== 7 && draft.method !== 'keto' && draft.method !== 'low-carb',
    ],
    ['food', 'cooking', true],
    ['food', 'budget', true],
    ['food', 'eating-out', true],
    ['habits', 'tracking', draft.counting !== 'yes'],
    ['habits', 'obstacles', true],
    ['habits', 'drinks', true],
    ['habits', 'alcohol', true],
    ['habits', 'caffeine', true],
    ['habits', 'bedtime', draft.caffeine !== undefined && draft.caffeine !== 'none'],
    ['habits', 'supplements', true],
    ['plan', 'plan', true],
  ];
  return list.filter(([, , on]) => on).map(([section, id]) => ({ id, section }));
}

/** «82,5» y «82.5» valen lo mismo; vacío o ilegible es null. */
export function readNumber(text: string | undefined): number | null {
  const value = Number((text ?? '').trim().replace(',', '.'));
  return text?.trim() && Number.isFinite(value) ? value : null;
}

/** Límites de lo que se puede escribir; los mismos que valida el servidor. */
export const LIMITS = {
  age: [14, 95],
  heightCm: [130, 220],
  weightKg: [35, 250],
  goalWeightKg: [35, 250],
  knownMaintenance: [1000, 6000],
  meetLimitKg: [40, 200],
} as const;

export const inRange = (value: number | null, [low, high]: readonly [number, number]) =>
  value !== null && value >= low && value <= high;

export function toAnswers(draft: Draft): NutriAnswers {
  const goal = draft.goal ?? 'maintain';
  const trainingDays = draft.trainingDays ?? 0;
  const trains = trainingDays > 0;
  const goalWeight = readNumber(draft.goalWeightText);
  const known = readNumber(draft.knownText);
  const limit = readNumber(draft.meetLimitText);
  const gentle = draft.gentle ?? false;
  const diet = draft.diet ?? 'omnivore';
  const method = draft.method ?? 'flexible';
  const excluded = draft.excluded ?? [];
  const unavailable = draft.unavailable ?? [];
  return {
    goal,
    pace: draft.pace ?? 'normal',
    goalWeightKg: goal === 'lose' || goal === 'gain' ? goalWeight : null,
    meet: goal !== 'gain' && draft.meetDate && limit ? { date: draft.meetDate, limitKg: limit } : null,
    sex: draft.sex ?? 'unspecified',
    age: Math.floor(readNumber(draft.ageText) ?? 0),
    heightCm: readNumber(draft.heightText) ?? 0,
    weightKg: readNumber(draft.weightText) ?? 0,
    bodyFat: draft.bodyFat ?? 'unknown',
    experience: draft.experience ?? 'none',
    job: draft.job ?? 'sitting',
    steps: draft.steps ?? 'unknown',
    trainingDays,
    trainingMinutes: trains ? (draft.trainingMinutes || 60) : 0,
    cardio: draft.cardio ?? 'none',
    trainTime: trains ? (draft.trainTime ?? 'varies') : 'varies',
    sleep: draft.sleep ?? '7-plus',
    dayPattern: trains && trainingDays < 7 ? (draft.dayPattern ?? 'same') : 'same',
    // Al cambiar la dieta o la salud, una forma de comer puede dejar de valer.
    method: methodBlock(method, { diet, gentle }) ? 'flexible' : method,
    diet,
    allergens: draft.allergens ?? [],
    excluded,
    unavailable,
    favorites: (draft.favorites ?? []).filter(
      (slug) => !excluded.includes(slug) && !unavailable.includes(slug),
    ),
    meals: draft.meals ?? 4,
    hungry: draft.hungry ?? 'even',
    cooking: draft.cooking ?? 'quick',
    budget: draft.budget ?? 'normal',
    eatingOut: draft.eatingOut ?? 'rarely',
    tracking: draft.counting === 'yes' ? 'portions' : (draft.tracking ?? 'macros'),
    knownMaintenance: draft.counting === 'yes' ? null : known,
    dietedWeeks: goal === 'lose' || goal === 'recomp' ? (draft.dietedWeeks ?? 0) : 0,
    obstacles: draft.obstacles ?? [],
    sugaryDrinks: draft.sugaryDrinks ?? 'none',
    alcohol: draft.alcohol ?? 'none',
    caffeine: draft.caffeine ?? 'none',
    bedtime: draft.bedtime ?? 23,
    supplements: draft.supplements ?? [],
    gentle,
    lowSodium: draft.lowSodium ?? false,
  };
}

const text = (value: number | null) => (value === null ? '' : String(value));

/** Respuestas guardadas de vuelta a borrador, para rehacer el plan. */
export function fromAnswers(answers: NutriAnswers): Draft {
  const { age, heightCm, weightKg, goalWeightKg, knownMaintenance, meet, ...rest } = answers;
  // La salud se vuelve a preguntar cada vez: pudo cambiar.
  const { gentle: _gentle, lowSodium: _lowSodium, ...draft } = rest;
  return {
    ...draft,
    ageText: text(age),
    heightText: text(heightCm),
    weightText: text(weightKg),
    goalWeightText: text(goalWeightKg),
    knownText: text(knownMaintenance),
    ...(meet && { meetDate: meet.date, meetLimitText: String(meet.limitKg) }),
  };
}
