/** Borrador del cuestionario: qué se pregunta y cómo se vuelve un perfil. Puro. */
import { addDays } from '../stats/calendar';
import { focusFor } from './focus';
import type { CompLift, PlannerAnswers, Recovery, StickingPoint } from './types';

export const COMP_LIFTS: CompLift[] = ['squat', 'bench-press', 'deadlift'];

export type SleepHours = 'less-6' | '6-7' | '7-plus';
export type StressLevel = 'low' | 'medium' | 'high';

export type Draft = Partial<Omit<PlannerAnswers, 'powerlifting' | 'recovery'>> & {
  /** Texto mientras se escribe. */
  maxes?: Partial<Record<CompLift, string>>;
  deadliftStyle?: 'conventional' | 'sumo';
  focus?: CompLift | null;
  stickingPoint?: StickingPoint;
  meetDate?: string;
  sleep?: SleepHours;
  stress?: StressLevel;
};

export type StepId =
  | 'goal'
  | 'experience'
  | 'maxes'
  | 'deadlift-style'
  | 'focus'
  | 'sticking'
  | 'meet'
  | 'priorities'
  | 'volume'
  | 'phase'
  | 'days'
  | 'weekdays'
  | 'minutes'
  | 'equipment'
  | 'stations'
  | 'tools'
  | 'method'
  | 'split'
  | 'reps'
  | 'supersets'
  | 'exercises'
  | 'sleep'
  | 'stress'
  | 'sport'
  | 'sore'
  | 'age'
  | 'safety'
  | 'plan';

export type SectionId = 'goal' | 'time' | 'gym' | 'style' | 'body' | 'plan';

export const SECTION_LABELS: Record<SectionId, string> = {
  goal: 'Tu objetivo',
  time: 'Tu tiempo',
  gym: 'Tu gimnasio',
  style: 'Tu estilo',
  body: 'Tu cuerpo',
  plan: 'Tu rutina',
};

/** Preguntas en orden; cambian con las respuestas. */
export function stepsFor(draft: Draft): { id: StepId; section: SectionId }[] {
  const powerlifting = draft.goal === 'powerlifting';
  const hasMachines = draft.equipment === 'gym' || draft.equipment === undefined;
  const list: [SectionId, StepId, boolean][] = [
    ['goal', 'goal', true],
    ['goal', 'experience', true],
    ['goal', 'maxes', powerlifting],
    ['goal', 'deadlift-style', powerlifting],
    ['goal', 'focus', powerlifting],
    ['goal', 'sticking', powerlifting && Boolean(draft.focus)],
    ['goal', 'meet', powerlifting],
    ['goal', 'priorities', !powerlifting],
    ['goal', 'volume', !powerlifting],
    ['goal', 'phase', true],
    ['time', 'days', true],
    ['time', 'weekdays', true],
    ['time', 'minutes', true],
    ['gym', 'equipment', true],
    ['gym', 'stations', draft.equipment !== 'dumbbells'],
    ['gym', 'tools', hasMachines],
    ['style', 'method', true],
    ['style', 'split', !powerlifting],
    ['style', 'reps', true],
    ['style', 'supersets', true],
    ['style', 'exercises', true],
    ['body', 'sleep', true],
    ['body', 'stress', true],
    ['body', 'sport', true],
    ['body', 'sore', true],
    ['body', 'age', true],
    ['body', 'safety', true],
    ['plan', 'plan', true],
  ];
  return list.filter(([, , on]) => on).map(([section, id]) => ({ id, section }));
}

export const maxesReady = (draft: Draft) =>
  COMP_LIFTS.every((lift) => {
    const kg = Number(draft.maxes?.[lift]);
    return kg >= 20 && kg <= 600;
  });

/**
 * Lo indispensable para una rutina que le sirva y que todavía no se sabe. Lo demás
 * tiene una respuesta razonable, que se le enseña para que la cambie si quiere.
 */
export function missingSteps(draft: Draft): StepId[] {
  const { goal, daysPerWeek: days, weekdays = [], dayFocus = [], equipment } = draft;
  const missing: Partial<Record<StepId, boolean>> = {
    goal: !goal,
    experience: !draft.experience,
    maxes: !maxesReady(draft),
    days: !days,
    // Fijó o repartió algunos y no cuadran con cuántos son, o falta uno que repartió.
    weekdays:
      weekdays.length + dayFocus.length > 0 &&
      (weekdays.length !== days || dayFocus.some((f) => !weekdays.includes(f.day))),
    minutes: !draft.minutes,
    // Powerlifting necesita barra, rack y banco.
    equipment:
      !equipment || (goal === 'powerlifting' && equipment !== 'gym' && equipment !== 'home-barbell'),
    sore: !draft.soreAreas,
    age: !draft.age,
  };
  return stepsFor(draft).flatMap(({ id }) => (missing[id] ? [id] : []));
}

/** Sueño y estrés juntos; el peor manda. */
export function recoveryOf(sleep?: SleepHours, stress?: StressLevel): Recovery {
  if (sleep === 'less-6' || (stress === 'high' && sleep !== '7-plus')) return 'poor';
  if (sleep === '7-plus' && stress === 'low') return 'good';
  if (sleep === '7-plus' && stress === 'medium') return 'good';
  return 'fair';
}

const HYPERTROPHY = ['balanced', 'high-volume', 'low-volume-hard', 'top-set-backoff'];

export function toAnswers(draft: Draft): PlannerAnswers {
  const powerlifting = draft.goal === 'powerlifting';
  const days = draft.daysPerWeek ?? 3;
  const weekdays = [...new Set(draft.weekdays ?? [])].sort((a, b) => a - b);
  const dayFocus = focusFor(draft.dayFocus, weekdays.length === days ? weekdays : []);
  const method = draft.method ?? 'auto';
  const kg = (lift: CompLift) => Number(draft.maxes?.[lift] ?? 0);
  return {
    goal: draft.goal ?? 'hypertrophy',
    experience: draft.experience ?? 'early',
    daysPerWeek: days,
    minutes: draft.minutes ?? 60,
    equipment: draft.equipment ?? 'gym',
    age: draft.age ?? '18-39',
    recovery: recoveryOf(draft.sleep, draft.stress),
    currentVolume: powerlifting ? null : (draft.currentVolume ?? null),
    priorities: powerlifting ? [] : (draft.priorities ?? []),
    soreAreas: draft.soreAreas ?? [],
    excluded: draft.excluded ?? [],
    unavailable: draft.unavailable ?? [],
    missingStations: draft.missingStations ?? [],
    favorites: (draft.favorites ?? []).filter(
      (slug) => !draft.excluded?.includes(slug) && !draft.unavailable?.includes(slug),
    ),
    weekdays: weekdays.length === days ? weekdays : [],
    split: powerlifting ? 'auto' : (draft.split ?? 'auto'),
    ...(dayFocus.length > 0 && { dayFocus }),
    // Al cambiar de objetivo, la metodología del otro deja de valer.
    method:
      method !== 'auto' && HYPERTROPHY.includes(method) === powerlifting ? 'auto' : method,
    reps: draft.reps ?? 'mixed',
    tools: draft.tools ?? 'mixed',
    supersets: draft.supersets ?? true,
    phase: draft.phase ?? 'maintenance',
    otherSport: draft.otherSport ?? 'none',
    volumePreference: draft.volumePreference ?? 'normal',
    ...(powerlifting && {
      powerlifting: {
        maxes: {
          squat: kg('squat'),
          'bench-press': kg('bench-press'),
          deadlift: kg('deadlift'),
        },
        focus: draft.focus ?? null,
        stickingPoint: draft.focus ? (draft.stickingPoint ?? null) : null,
        deadliftStyle: draft.deadliftStyle ?? 'conventional',
        meetDate: draft.meetDate || null,
      },
    }),
  };
}

/** Lo menos que falta para que valga la pena prepararse para una competencia. */
export const MEET_DAYS = 14;

/** Respuestas guardadas de vuelta a borrador, para el bloque siguiente. */
export function fromAnswers(answers: PlannerAnswers, today: string): Draft {
  const { powerlifting, recovery, ...rest } = answers;
  return {
    ...rest,
    volumePreference: 'normal',
    ...(recovery === 'good' && { sleep: '7-plus' as const, stress: 'low' as const }),
    ...(powerlifting && {
      maxes: Object.fromEntries(
        COMP_LIFTS.map((lift) => [lift, String(powerlifting.maxes[lift])]),
      ) as Draft['maxes'],
      focus: powerlifting.focus,
      stickingPoint: powerlifting.stickingPoint,
      deadliftStyle: powerlifting.deadliftStyle,
      // La competencia de antes, solo si todavía no pasa y da tiempo.
      ...(powerlifting.meetDate &&
        powerlifting.meetDate >= addDays(today, MEET_DAYS) && { meetDate: powerlifting.meetDate }),
    }),
  };
}
