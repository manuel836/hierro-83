/** Borrador del cuestionario: qué se pregunta y cómo se vuelve un perfil. Puro. */
import { checkedFat, FAT_LIMITS, goalAdvice, tapePct } from './body';
import { activityOf, formulaMaintenance, KCAL_PER_KG, knownIsPlausible } from './energy';
import { methodBlock } from './methods';
import type { FatMeasure, NutriAnswers, Sex } from './types';

/** Campos que se escriben: se guardan como texto mientras se teclean. */
type Typed = 'age' | 'heightCm' | 'weightKg' | 'goalWeightKg' | 'knownMaintenance' | 'meet' | 'fat';

export type Draft = Partial<Omit<NutriAnswers, Typed>> & {
  ageText?: string;
  heightText?: string;
  weightText?: string;
  /** Vacío: sin meta de peso. */
  goalWeightText?: string;
  /** Vacío: no lo sabe. Si su peso cambió, son las calorías que comía. */
  knownText?: string;
  /** Cómo dice su grasa: la sabe, se mide con cinta o a ojo. */
  fatMode?: 'known' | 'tape' | 'eye';
  fatPctText?: string;
  fatFrom?: 'scan' | 'device';
  waistText?: string;
  neckText?: string;
  hipText?: string;
  /** Qué hizo su peso en los últimos 3 meses. No se guarda con el plan. */
  trend?: 'same' | 'up' | 'down' | 'unknown';
  trendKgText?: string;
  lostOnPurpose?: boolean;
  meetDate?: string;
  meetLimitText?: string;
  /** Qué siente al contar o vigilar lo que come. No se guarda: solo su efecto. */
  counting?: 'no' | 'never' | 'sometimes' | 'yes' | 'private';
};

export type StepId =
  | 'goal'
  | 'sex'
  | 'safety'
  | 'counting'
  | 'body'
  | 'weight-trend'
  | 'body-fat'
  | 'goal-advice'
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

/** Con quien contar le hace mal o prefiere no decirlo: sin números y con calma. */
const isQuiet = ({ counting }: Draft) => counting === 'sometimes' || counting === 'yes' || counting === 'private';

/** Sin menú por una alergia grave; la lactosa sola es intolerancia. */
export const goesWithoutMenu = ({ noMenu, allergens }: Pick<Draft, 'noMenu' | 'allergens'>): boolean =>
  Boolean(noMenu) && asksSevere(allergens);
export const asksSevere = (allergens: Draft['allergens']): boolean =>
  Boolean(allergens?.some((one) => one !== 'lactose'));

/** Preguntas en orden; cambian con las respuestas. La seguridad va al principio. */
export function stepsFor(draft: Draft): { id: StepId; section: SectionId }[] {
  const changes = draft.goal === 'lose' || draft.goal === 'gain';
  const losing = draft.goal === 'lose' || draft.goal === 'recomp';
  const trains = (draft.trainingDays ?? 1) > 0;
  const quiet = isQuiet(draft);
  const menu = !goesWithoutMenu(draft);
  const moved = draft.trend === 'up' || draft.trend === 'down';
  const list: [SectionId, StepId, boolean][] = [
    ['goal', 'goal', true],
    ['health', 'sex', true],
    ['health', 'safety', true],
    ['health', 'counting', true],
    ['body', 'body', true],
    ['body', 'weight-trend', true],
    ['body', 'experience', true],
    ['body', 'body-fat', true],
    ['body', 'goal-advice', draft.counting !== 'private' && goalAdvice(toAnswers(draft)) !== null],
    ['body', 'goal-weight', changes],
    ['body', 'meet', draft.goal !== 'gain'],
    ['day', 'training-days', true],
    ['day', 'training-minutes', trains],
    ['day', 'train-time', trains],
    ['day', 'cardio', true],
    ['day', 'job', true],
    ['day', 'steps', true],
    ['day', 'sleep', true],
    // Si su peso cambió y no sabe cuánto, sus calorías no dirían con cuántas se mantiene.
    ['day', 'known', !quiet && (!moved || inRange(readNumber(draft.trendKgText), LIMITS.trendKg))],
    ['day', 'dieted', losing],
    ['day', 'pace', changes],
    // Primero la dieta: algunas formas de comer dependen de ella.
    ['food', 'diet', true],
    ['food', 'method', true],
    ['food', 'allergens', true],
    ['food', 'foods', menu],
    ['food', 'meals', true],
    ['food', 'hungry', true],
    [
      'food',
      'day-pattern',
      trains && draft.trainingDays !== 7 && draft.method !== 'keto' && draft.method !== 'low-carb',
    ],
    ['food', 'cooking', menu],
    ['food', 'budget', menu],
    ['food', 'eating-out', true],
    ['habits', 'tracking', !quiet],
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
  waistCm: [50, 200],
  neckCm: [25, 60],
  hipCm: [60, 200],
  trendKg: [0.5, 40],
} as const;

export const inRange = (value: number | null, [low, high]: readonly [number, number]) =>
  value !== null && value >= low && value <= high;

/** La grasa medida según el camino elegido; null si va a ojo o le falta algo. */
function fatOf(draft: Draft, sex: Sex, heightCm: number, weightKg: number): FatMeasure | null {
  if (!weightKg) return null;
  if (draft.fatMode === 'known') {
    const pct = readNumber(draft.fatPctText);
    return draft.fatFrom && inRange(pct, FAT_LIMITS[sex])
      ? { pct: pct!, from: draft.fatFrom, atKg: weightKg }
      : null;
  }
  if (draft.fatMode !== 'tape' || !heightCm) return null;
  const waistCm = readNumber(draft.waistText);
  const neckCm = readNumber(draft.neckText);
  const hipCm = readNumber(draft.hipText);
  if (!inRange(waistCm, LIMITS.waistCm) || !inRange(neckCm, LIMITS.neckCm)) return null;
  const pct = tapePct(sex, {
    heightCm,
    waistCm: waistCm!,
    neckCm: neckCm!,
    hipCm: inRange(hipCm, LIMITS.hipCm) ? hipCm : null,
  });
  return pct === null ? null : { pct, from: 'tape', atKg: weightKg };
}

/** Los días que abarcan los 3 meses. */
const TREND_DAYS = 91;

/**
 * Las calorías con las que se mantiene: las que dio o, si su peso cambió, las que salen de ahí. Eso
 * es un recuerdo de tres meses y casi todos anotamos de menos: vale la mitad y la ecuación la otra.
 * Lo que no cuadra con la ecuación no cuenta.
 */
function knownOf(draft: Draft, answers: NutriAnswers): number | null {
  const known = readNumber(draft.knownText);
  if (draft.trend !== 'up' && draft.trend !== 'down') return known;
  const kg = readNumber(draft.trendKgText);
  // Lo que comía no es su mantenimiento: sin los kilos no dice nada.
  if (known === null || !inRange(kg, LIMITS.trendKg)) return null;
  const gained = draft.trend === 'up' ? kg! : -kg!;
  const value = known - (gained * KCAL_PER_KG) / TREND_DAYS;
  const formula = formulaMaintenance(answers, activityOf(answers).pal);
  const mixed = Math.round((value + formula) / 20) * 10;
  return knownIsPlausible(value, formula) && inRange(mixed, LIMITS.knownMaintenance) ? mixed : null;
}

export function toAnswers(draft: Draft): NutriAnswers {
  const wanted = draft.goal ?? 'maintain';
  // Si prefiere no decir qué siente al contar, no se le recorta comida.
  const goal = draft.counting === 'private' && (wanted === 'lose' || wanted === 'recomp') ? 'maintain' : wanted;
  const quiet = isQuiet(draft);
  const trainingDays = draft.trainingDays ?? 0;
  const trains = trainingDays > 0;
  const goalWeight = readNumber(draft.goalWeightText);
  const sex = draft.sex ?? 'unspecified';
  const heightCm = readNumber(draft.heightText) ?? 0;
  const weightKg = readNumber(draft.weightText) ?? 0;
  const fat = fatOf(draft, sex, heightCm, weightKg);
  const limit = readNumber(draft.meetLimitText);
  const gentle = Boolean(draft.gentle) || quiet;
  const diet = draft.diet ?? 'omnivore';
  const method = draft.method ?? 'flexible';
  const excluded = draft.excluded ?? [];
  const unavailable = draft.unavailable ?? [];
  const answers: NutriAnswers = checkedFat({
    goal,
    pace: draft.pace ?? 'normal',
    goalWeightKg: goal === 'lose' || goal === 'gain' ? goalWeight : null,
    meet: goal !== 'gain' && draft.meetDate && limit ? { date: draft.meetDate, limitKg: limit } : null,
    sex,
    age: Math.floor(readNumber(draft.ageText) ?? 0),
    heightCm,
    weightKg,
    bodyFat: draft.bodyFat ?? 'unknown',
    fat,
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
    // «Menú fijo» no cabe en un plan sin menú.
    method:
      methodBlock(method, { diet, gentle }) || (method === 'structured' && goesWithoutMenu(draft)) ? 'flexible' : method,
    diet,
    allergens: draft.allergens ?? [],
    // También el «No»: así se sabe que ya se preguntó.
    ...(asksSevere(draft.allergens) && draft.noMenu !== undefined && { noMenu: draft.noMenu }),
    ...(draft.counting === 'private' && { noCut: true }),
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
    tracking: quiet ? 'portions' : (draft.tracking ?? 'macros'),
    knownMaintenance: null,
    dietedWeeks: goal === 'lose' || goal === 'recomp' ? (draft.dietedWeeks ?? 0) : 0,
    obstacles: draft.obstacles ?? [],
    sugaryDrinks: draft.sugaryDrinks ?? 'none',
    alcohol: draft.alcohol ?? 'none',
    caffeine: draft.caffeine ?? 'none',
    bedtime: draft.bedtime ?? 23,
    supplements: draft.supplements ?? [],
    gentle,
    lowSodium: draft.lowSodium ?? false,
  });
  return quiet ? answers : { ...answers, knownMaintenance: knownOf(draft, answers) };
}

const text = (value: number | null) => (value === null ? '' : String(value));

/** Respuestas guardadas de vuelta a borrador, para rehacer el plan. */
export function fromAnswers(answers: NutriAnswers): Draft {
  // La grasa se vuelve a medir; queda el nivel.
  const { age, heightCm, weightKg, goalWeightKg, knownMaintenance, meet, fat: _fat, ...rest } =
    answers;
  // La salud se vuelve a preguntar cada vez: pudo cambiar.
  const { gentle: _gentle, lowSodium: _lowSodium, noCut: _noCut, ...draft } = rest;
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

/**
 * Su plan de hoy sin números ni recorte, para quien ya no debe seguir así y no puede armar otro.
 * null si ya va así.
 */
export function softened(a: NutriAnswers): NutriAnswers | null {
  if (a.tracking === 'portions' && a.goal !== 'lose' && a.goal !== 'recomp' && a.noCut) return null;
  return {
    ...a,
    goal: a.goal === 'gain' ? 'gain' : 'maintain',
    goalWeightKg: null,
    meet: null,
    pace: 'slow',
    method: methodBlock(a.method, { diet: a.diet, gentle: true }) ? 'flexible' : a.method,
    tracking: 'portions',
    knownMaintenance: null,
    gentle: true,
    noCut: true,
  };
}

/** Los planes de antes no contestaron esto, y puede cambiar lo que les conviene. */
export function newQuestions(a: NutriAnswers, startedOn: string): ('allergy' | 'cardio')[] {
  // Hasta el 31 dic 2026, «más de 5 horas» incluía más de 10.
  const cuts = a.goal === 'lose' || a.goal === 'recomp';
  return [
    ...(asksSevere(a.allergens) && a.noMenu === undefined ? (['allergy'] as const) : []),
    ...(a.cardio === 'high' && cuts && startedOn < '2027-01-01' ? (['cardio'] as const) : []),
  ];
}
