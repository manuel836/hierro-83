/**
 * Lo que la IA puede contestar de cada cuestionario, con las mismas opciones que
 * ve la persona. Lo delicado va con `always`: se marca, pero la pregunta se hace.
 * El conteo de calorías y las señales de salud no están: solo las contesta ella.
 */
import * as Nutri from '../../components/nutriplan/options';
import * as Plan from '../../components/planner/options';
import type { Option } from '../../components/planner/OptionList';
import { METHOD_ORDER, METHODS as EATING } from '../nutriplan/methods';
import type { MuscleGroup } from '../exercises/muscles';
import { ARMS } from '../planner/focus';
import { AREA_OPTIONS } from '../planner/labels';
import { SPLITS } from '../planner/methods';
import { STATIONS } from '../planner/pool';

export type CaseValue = string | number | boolean | null;

interface Base {
  /** Campo del borrador. */
  field: string;
  /** Pregunta del cuestionario. */
  step: string;
  /** Como sale en «Lo entendí así». */
  label: string;
}

/** Una sola respuesta. */
export interface OneOf extends Base {
  kind: 'one';
  ask: string;
  options: { value: CaseValue; label: string; hint?: string }[];
  always?: boolean;
  /** Probabilidad desde la que se da por entendido. */
  sure?: number;
  /** Solo se pregunta si el texto, sin acentos, trae alguna de estas palabras. */
  onlyIf?: RegExp;
}

/** Varias respuestas: cada opción es una pregunta de sí o no. */
export interface AnyOf extends Base {
  kind: 'any';
  /** «Dice que le cuesta…»; se completa con la opción. */
  ask: string;
  /** `all`: un nombre que junta varias, como «las piernas». */
  options: { value: string | number; label: string; all?: { value: string; label: string }[] }[];
  max?: number;
  always?: boolean;
}

/** Un número que dijo. Su pantalla lo revisa, así que siempre se pregunta. */
export interface Figure extends Base {
  kind: 'number';
  ask: string;
  unit: string;
  low: number;
  high: number;
  whole?: boolean;
}

export type CaseQuestion = OneOf | AnyOf | Figure;

const plain = <T extends string | number>(options: readonly Option<T>[], skip: readonly T[] = []) =>
  options
    .filter(({ value }) => !skip.includes(value))
    .map(({ value, label, hint }) => ({ value, label, ...(hint && { hint }) }));

const together = (groups: MuscleGroup[]) => groups.map((value) => ({ value, label: value }));

const one = (
  field: string,
  step: string,
  label: string,
  ask: string,
  options: OneOf['options'],
  extra: Pick<OneOf, 'always' | 'sure' | 'onlyIf'> = {},
): OneOf => ({ kind: 'one', field, step, label, ask, options, ...extra });

const any = (
  field: string,
  step: string,
  label: string,
  ask: string,
  options: AnyOf['options'],
  extra: Pick<AnyOf, 'always' | 'max'> = {},
): AnyOf => ({ kind: 'any', field, step, label, ask, options, ...extra });

const figure = (
  field: string,
  step: string,
  label: string,
  ask: string,
  unit: string,
  [low, high]: readonly [number, number],
  whole = false,
): Figure => ({ kind: 'number', field, step, label, ask, unit, low, high, whole });

export const EATING_CASE: CaseQuestion[] = [
  one('goal', 'goal', 'Objetivo', '¿Qué quiere lograr con su cuerpo?', plain(Nutri.GOALS)),
  one('sex', 'sex', 'Sexo', '¿Dice si es hombre o mujer?', plain(Nutri.SEXES, ['unspecified']), {
    sure: 0.9,
    // «Mi esposa» no dice si es hombre o mujer, y el modelo lo da por hecho.
    onlyIf: /\b(hombre|mujer|varon|masculino|femenin[oa]|chav[oa]|muchach[oa]|chic[oa]|senora?)\b/,
  }),
  figure('ageText', 'body', 'Edad', 'Edad de la persona', 'años', [14, 95], true),
  figure(
    'heightText',
    'body',
    'Estatura',
    'Estatura de la persona en centímetros (1.74 m son 174)',
    'cm',
    [130, 220],
    true,
  ),
  figure(
    'weightText',
    'body',
    'Peso',
    'Peso corporal de hoy, en kilos. No los kilos que levanta',
    'kg',
    [35, 250],
  ),
  figure(
    'goalWeightText',
    'goal-weight',
    'Peso meta',
    'Peso corporal al que quiere llegar, en kilos',
    'kg',
    [35, 250],
  ),
  one(
    'experience',
    'experience',
    'Experiencia con pesas',
    '¿Cuánto tiempo lleva entrenando con pesas?',
    plain(Nutri.EXPERIENCE),
  ),
  one(
    'trainingDays',
    'training-days',
    'Días de entreno',
    '¿Cuántos días por semana entrena ahora?',
    plain(Nutri.TRAINING_DAYS),
  ),
  one(
    'trainingMinutes',
    'training-minutes',
    'Duración del entreno',
    '¿Cuánto dura su entreno?',
    plain(Nutri.TRAINING_MINUTES),
  ),
  one('trainTime', 'train-time', 'Hora de entreno', '¿A qué hora entrena?', plain(Nutri.TRAIN_TIMES)),
  one(
    'cardio',
    'cardio',
    'Cardio',
    '¿Cuánto cardio u otro deporte hace, aparte de las pesas?',
    plain(Nutri.CARDIO),
  ),
  one('job', 'job', 'Tu día', '¿Cómo es su trabajo o su día normal?', plain(Nutri.JOBS)),
  one('steps', 'steps', 'Pasos al día', '¿Cuántos pasos da al día?', plain(Nutri.STEPS, ['unknown'])),
  one('sleep', 'sleep', 'Sueño', '¿Cuántas horas duerme?', plain(Nutri.SLEEP)),
  one(
    'dietedWeeks',
    'dieted',
    'Dieta reciente',
    '¿Viene de una dieta? ¿Cuánto tiempo seguido lleva comiendo de menos?',
    plain(Nutri.DIETED),
  ),
  one(
    'diet',
    'diet',
    'Tipo de dieta',
    '¿Dice que es vegetariana, vegana o que come de todo?',
    plain(Nutri.DIETS),
  ),
  one(
    'method',
    'method',
    'Forma de comer',
    '¿Nombra una forma de comer que quiere seguir?',
    METHOD_ORDER.map((value) => ({ value, label: EATING[value].name })),
    { always: true },
  ),
  any(
    'allergens',
    'allergens',
    'Alergias',
    'Dice que tiene alergia o intolerancia a',
    plain(Nutri.ALLERGENS),
    { always: true },
  ),
  one('meals', 'meals', 'Comidas al día', '¿Cuántas veces come al día?', plain(Nutri.MEALS)),
  one('hungry', 'hungry', 'Más hambre', '¿A qué hora le da más hambre?', plain(Nutri.HUNGRY)),
  one('cooking', 'cooking', 'Cocina', '¿Cuánto cocina o le cocinan?', plain(Nutri.COOKING)),
  one('budget', 'budget', 'Presupuesto', '¿Cómo anda de dinero para la comida?', plain(Nutri.BUDGETS)),
  one(
    'eatingOut',
    'eating-out',
    'Comer fuera',
    '¿Qué tan seguido come en la calle o en restaurantes?',
    plain(Nutri.EATING_OUT),
  ),
  one(
    'tracking',
    'tracking',
    'Cómo llevar la cuenta',
    '¿Dice si quiere contar calorías y proteína, o no contar nada?',
    plain(Nutri.TRACKING),
    // Si contar le angustia, eso manda: se confirma después de esa pregunta.
    { sure: 0.7, always: true },
  ),
  any(
    'obstacles',
    'obstacles',
    'Lo que más te cuesta',
    'Dice que para comer bien se le complica por',
    plain(Nutri.OBSTACLES),
    { max: 3 },
  ),
  one(
    'sugaryDrinks',
    'drinks',
    'Bebidas con azúcar',
    '¿Cuántas bebidas con azúcar toma al día? Refresco, jugo, café con azúcar',
    plain(Nutri.DRINKS),
  ),
  one(
    'alcohol',
    'alcohol',
    'Alcohol',
    '¿Cuántas copas o cervezas toma a la semana?',
    plain(Nutri.ALCOHOL),
  ),
  one(
    'caffeine',
    'caffeine',
    'Café',
    '¿Cuántas tazas de café, té negro o bebidas energéticas toma al día?',
    plain(Nutri.CAFFEINE),
  ),
  one('bedtime', 'bedtime', 'Hora de dormir', '¿A qué hora se duerme?', plain(Nutri.BEDTIMES)),
  any(
    'supplements',
    'supplements',
    'Suplementos',
    'Dice que hoy toma',
    plain(Nutri.SUPPLEMENTS),
  ),
];

export const TRAINING_CASE: CaseQuestion[] = [
  one(
    'goal',
    'goal',
    'Objetivo',
    '¿Entrena para verse más musculoso o para levantar más en sentadilla, banca y peso muerto?',
    plain(Plan.GOALS),
  ),
  one(
    'experience',
    'experience',
    'Experiencia',
    '¿Cuánto tiempo constante lleva entrenando con pesas?',
    plain(Plan.EXPERIENCE),
  ),
  figure('squat', 'maxes', 'Sentadilla', 'Máximo a una repetición en sentadilla, en kilos', 'kg', [20, 600]),
  figure(
    'bench-press',
    'maxes',
    'Banca',
    'Máximo a una repetición en press de banca, en kilos',
    'kg',
    [20, 600],
  ),
  figure(
    'deadlift',
    'maxes',
    'Peso muerto',
    'Máximo a una repetición en peso muerto, en kilos',
    'kg',
    [20, 600],
  ),
  one(
    'deadliftStyle',
    'deadlift-style',
    'Peso muerto',
    '¿Hace el peso muerto convencional o sumo?',
    plain(Plan.DEADLIFT_STYLES),
  ),
  one('focus', 'focus', 'Quieres subir más', '¿Cuál levantamiento quiere subir más?', [
    { value: 'squat', label: 'Sentadilla' },
    { value: 'bench-press', label: 'Press de banca' },
    { value: 'deadlift', label: 'Peso muerto' },
    { value: null, label: 'Los tres por igual' },
  ]),
  any(
    'priorities',
    'priorities',
    'Músculos primero',
    'Dice que quiere hacer crecer más, o que es lo que más le gusta entrenar',
    [
      ...Plan.PRIORITIES.map((value) => ({ value, label: value })),
      { value: 'pierna', label: 'las piernas', all: together(['cuádriceps', 'isquiotibiales', 'glúteos']) },
      { value: 'brazos', label: 'los brazos', all: together(ARMS) },
    ],
    { max: 3 },
  ),
  one(
    'currentVolume',
    'volume',
    'Series que haces hoy',
    '¿Cuántas series pesadas hace por músculo a la semana?',
    plain(Plan.VOLUMES, ['unknown']),
    { sure: 0.8 },
  ),
  one('phase', 'phase', 'Tu peso', '¿Está subiendo, bajando o manteniendo su peso?', plain(Plan.PHASES)),
  one(
    'daysPerWeek',
    'days',
    'Días por semana',
    '¿Cuántos días por semana puede entrenar ahora?',
    plain(Plan.DAYS),
  ),
  any(
    'weekdays',
    'weekdays',
    'Qué días',
    'Dice que entrena o puede entrenar el',
    Plan.WEEKDAYS.map((label, value) => ({ value, label: label.toLowerCase() })),
  ),
  one(
    'minutes',
    'minutes',
    'Tiempo por entreno',
    '¿Cuánto tiempo tiene para cada entreno?',
    plain(Plan.MINUTES),
  ),
  one('equipment', 'equipment', 'Dónde entrenas', '¿Dónde y con qué entrena?', plain(Plan.EQUIPMENT)),
  any(
    'missingStations',
    'stations',
    'No hay en tu gimnasio',
    'Dice que en su gimnasio NO hay',
    STATIONS.map(({ value, label }) => ({ value, label: label.toLowerCase() })),
    { always: true },
  ),
  one(
    'tools',
    'tools',
    'Te gusta más',
    '¿Prefiere peso libre, máquinas o un poco de todo?',
    plain(Plan.TOOLS),
  ),
  one(
    'split',
    'split',
    'División',
    '¿Cómo quiere repartir los músculos en la semana?',
    Plan.SPLIT_IDS.map((value) => ({ value, label: SPLITS[value].name, hint: SPLITS[value].pitch })),
    { sure: 0.7 },
  ),
  one(
    'reps',
    'reps',
    'Series que disfrutas',
    '¿Le gustan más las series pesadas y cortas o las largas y ligeras?',
    plain(Plan.REPS),
  ),
  one('supersets', 'supersets', 'Superseries', '¿Quiere usar superseries?', [
    { value: true, label: 'Sí, cuando ahorren tiempo' },
    { value: false, label: 'No' },
  ]),
  one('sleep', 'sleep', 'Sueño', '¿Cuántas horas duerme?', plain(Plan.SLEEP)),
  one(
    'stress',
    'stress',
    'Tus días',
    '¿Qué tan pesados son sus días, por estrés o por trabajo?',
    plain(Plan.STRESS),
    { sure: 0.7 },
  ),
  one(
    'otherSport',
    'sport',
    'Otro deporte',
    '¿Hace cardio u otro deporte aparte de las pesas?',
    plain(Plan.SPORT),
  ),
  any('soreAreas', 'sore', 'Molestias', 'Dice que le duele o le molesta', AREA_OPTIONS, {
    always: true,
  }),
  figure('age', 'age', 'Edad', 'Edad de la persona', 'años', [10, 99], true),
];
