import { z } from 'zod';
import { MUSCLE_GROUPS } from '../exercises/muscles';
import type {
  HypertrophyMethod,
  PlannerAnswers,
  PowerliftingMethod,
  SessionFeedback,
  Station,
  WeeklyAnswers,
} from '../planner/types';

/**
 * Validación zod en el borde — rutinas personalizadas y revisiones.
 * El user_id nunca viene del cliente.
 */
const max = z.number().min(20).max(600);
const localDate = z.iso.date();
const recovery = z.enum(['good', 'fair', 'poor']);
const level3 = z.enum(['low', 'medium', 'high']);
const soreArea = z.enum(['shoulder', 'elbow', 'wrist', 'lower-back', 'hip', 'knee']);
const group = z.enum(MUSCLE_GROUPS);
const slugs = z.array(z.string().min(1).max(80)).max(120);
const station = z.enum([
  'rack',
  'bench',
  'cable',
  'lat-pulldown',
  'leg-press',
  'hack-squat',
  'leg-extension',
  'leg-curl',
  'calf-machine',
  'chest-machine',
  'shoulder-machine',
  'row-machine',
  'smith',
  'ez-bar',
  'pull-up-bar',
  'dip-bars',
  'preacher',
  'hip-machine',
]) satisfies z.ZodType<Station>;
const HYPERTROPHY_METHODS = [
  'balanced',
  'high-volume',
  'low-volume-hard',
  'top-set-backoff',
] as const satisfies readonly HypertrophyMethod[];
const POWERLIFTING_METHODS = [
  'undulating',
  'block',
  'linear',
  'rpe-top-set',
] as const satisfies readonly PowerliftingMethod[];
const pain = z.object({ area: soreArea, level: z.number().int().min(0).max(10) });

export const plannerAnswersSchema = z
  .object({
    goal: z.enum(['hypertrophy', 'powerlifting']),
    experience: z.enum(['new', 'early', 'intermediate', 'advanced']),
    daysPerWeek: z.union([z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
    minutes: z.union([z.literal(30), z.literal(45), z.literal(60), z.literal(75), z.literal(90)]),
    equipment: z.enum(['gym', 'home-barbell', 'dumbbells', 'bodyweight']),
    age: z.enum(['under-18', '18-39', '40-59', '60-plus']),
    recovery,
    currentVolume: z.enum(['none', '1-4', '5-10', '11-18', '19-plus']).nullable(),
    priorities: z.array(group).max(3),
    soreAreas: z.array(soreArea).max(6),
    excluded: slugs,
    unavailable: slugs,
    missingStations: z.array(station).max(18),
    favorites: slugs,
    weekdays: z.array(z.number().int().min(0).max(6)).max(6),
    split: z.enum(['auto', 'full-body', 'upper-lower', 'push-pull-legs', 'body-part']),
    dayFocus: z
      .array(
        z.object({
          day: z.number().int().min(0).max(6),
          groups: z.array(group).min(1).max(MUSCLE_GROUPS.length),
        }),
      )
      .max(6)
      .optional(),
    method: z.enum(['auto', ...HYPERTROPHY_METHODS, ...POWERLIFTING_METHODS]),
    reps: z.enum(['mixed', 'low', 'high']),
    tools: z.enum(['mixed', 'free-weights', 'machines']),
    supersets: z.boolean(),
    phase: z.enum(['surplus', 'maintenance', 'deficit']),
    otherSport: z.enum(['none', 'light', 'hard']),
    volumePreference: z.enum(['less', 'normal', 'more']),
    powerlifting: z
      .object({
        maxes: z.object({ squat: max, 'bench-press': max, deadlift: max }),
        focus: z.enum(['squat', 'bench-press', 'deadlift']).nullable(),
        stickingPoint: z.enum(['bottom', 'middle', 'lockout']).nullable(),
        deadliftStyle: z.enum(['conventional', 'sumo']),
        meetDate: localDate.nullable(),
      })
      .optional(),
  })
  .refine((v) => v.goal === 'hypertrophy' || v.powerlifting !== undefined, {
    path: ['powerlifting'],
    message: 'Faltan tus máximos',
  })
  .refine((v) => v.weekdays.length === 0 || new Set(v.weekdays).size === v.daysPerWeek, {
    path: ['weekdays'],
    message: 'Los días elegidos no coinciden',
  })
  .refine(
    ({ dayFocus = [], weekdays }) =>
      new Set(dayFocus.map((f) => f.day)).size === dayFocus.length &&
      dayFocus.every((f) => weekdays.includes(f.day)),
    { path: ['dayFocus'], message: 'Lo que toca cada día no coincide con tus días' },
  )
  .refine(
    (v) =>
      v.method === 'auto' ||
      (v.goal === 'hypertrophy' ? HYPERTROPHY_METHODS : POWERLIFTING_METHODS).some(
        (m) => m === v.method,
      ),
    { path: ['method'], message: 'Esa metodología es de otro objetivo' },
  ) satisfies z.ZodType<PlannerAnswers>;

export const plannerCreateSchema = z.object({
  /** Lo genera la pantalla: repetir la petición no crea otro programa. */
  id: z.uuid(),
  answers: plannerAnswersSchema,
  roundTo: z.number().min(0.5).max(10).default(2.5),
  startedOn: localDate,
  /** Archiva el programa propio que esté activo. */
  replace: z.boolean().default(false),
});

export const weeklyAnswersSchema = z.object({
  recovery,
  sleep: recovery,
  motivation: level3,
  stillSore: z.array(group).max(MUSCLE_GROUPS.length),
  pain: z.array(pain).max(6),
  timeOk: z.boolean(),
}) satisfies z.ZodType<WeeklyAnswers>;

export const sessionFeedbackSchema = z.object({
  feedback: z.object({
    effort: z.enum(['easy', 'right', 'hard']),
    energy: recovery,
    pain: pain.nullable(),
  }) satisfies z.ZodType<SessionFeedback>,
});

export const programSwapSchema = z
  .object({
    programDayId: z.uuid(),
    fromExerciseId: z.uuid(),
    toExerciseId: z.uuid(),
    /** unavailable = no lo hay en su gimnasio. */
    reason: z.enum(['unavailable', 'dislike']),
  })
  .refine((v) => v.fromExerciseId !== v.toExerciseId);

export type ProgramSwapInput = z.infer<typeof programSwapSchema>;
export type PlannerCreateInput = z.infer<typeof plannerCreateSchema>;
