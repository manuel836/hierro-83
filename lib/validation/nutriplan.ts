import { z } from 'zod';
import { AWAY_SLUGS } from '../nutriplan/away';
import { LIMITS } from '../nutriplan/draft';
import { POOL_BY_SLUG } from '../nutriplan/pool';
import type { NutriAnswers, NutriWeekAnswers } from '../nutriplan/types';
import { mealSchema } from './nutrition';

/**
 * Validación zod en el borde — plan de alimentación y sus revisiones.
 * El user_id nunca viene del cliente.
 */
const unique = (values: string[]) => new Set(values).size === values.length;
const between = ([min, max]: readonly [number, number]) => z.number().min(min).max(max);

const localDate = z.iso.date();
const slug = z.string().refine((value) => POOL_BY_SLUG.has(value), 'Alimento desconocido');
const slugs = z.array(slug).max(120).refine(unique);
/** Lo que se registra puede ser también algo de «Más o menos», que no sale en los menús. */
const eatenSlug = z
  .string()
  .refine((value) => POOL_BY_SLUG.has(value) || AWAY_SLUGS.has(value), 'Alimento desconocido');
const obstacle = z.enum([
  'hunger',
  'cravings',
  'weekends',
  'time',
  'eating-out',
  'protein',
  'money',
]);

export const nutriAnswersSchema = z.strictObject({
  goal: z.enum(['lose', 'recomp', 'maintain', 'gain']),
  pace: z.enum(['slow', 'normal', 'fast']),
  goalWeightKg: between(LIMITS.goalWeightKg).nullable(),
  meet: z.strictObject({ date: localDate, limitKg: between(LIMITS.meetLimitKg) }).nullable(),

  sex: z.enum(['male', 'female', 'unspecified']),
  age: between(LIMITS.age).int(),
  heightCm: between(LIMITS.heightCm),
  weightKg: between(LIMITS.weightKg),
  bodyFat: z.enum(['unknown', 'lean', 'average', 'high']),

  experience: z.enum(['none', 'new', 'mid', 'advanced']),
  job: z.enum(['sitting', 'standing', 'moving', 'heavy']),
  steps: z.enum(['unknown', 'under-5k', '5-8k', '8-12k', 'over-12k']),
  trainingDays: z.literal([0, 1, 2, 3, 4, 5, 6, 7]),
  trainingMinutes: z.literal([0, 30, 45, 60, 75, 90, 120]),
  cardio: z.enum(['none', 'light', 'medium', 'high']),
  trainTime: z.enum(['fasted', 'morning', 'midday', 'evening', 'night', 'varies']),
  sleep: z.enum(['less-6', '6-7', '7-plus']),
  dayPattern: z.enum(['same', 'training-more']),

  method: z.enum([
    'flexible',
    'structured',
    'mexican',
    'mediterranean',
    'dash',
    'high-carb',
    'low-carb',
    'keto',
    'time-restricted',
  ]),
  diet: z.enum(['omnivore', 'pescatarian', 'vegetarian', 'vegan']),
  allergens: z
    .array(
      z.enum([
        'milk',
        'lactose',
        'gluten',
        'egg',
        'fish',
        'shellfish',
        'peanut',
        'tree-nut',
        'soy',
      ]),
    )
    .refine(unique),
  excluded: slugs,
  unavailable: slugs,
  favorites: slugs,
  meals: z.literal([3, 4, 5, 6]),
  hungry: z.enum(['morning', 'afternoon', 'night', 'even']),
  cooking: z.enum(['none', 'quick', 'cook']),
  budget: z.enum(['tight', 'normal', 'free']),
  eatingOut: z.enum(['rarely', 'some', 'often']),

  tracking: z.enum(['macros', 'protein', 'portions']),
  knownMaintenance: between(LIMITS.knownMaintenance).nullable(),
  dietedWeeks: z.literal([0, 4, 12, 20]),
  obstacles: z.array(obstacle).refine(unique),
  sugaryDrinks: z.enum(['none', 'one', 'many']),
  alcohol: z.enum(['none', 'few', 'some', 'many']),
  caffeine: z.enum(['none', 'some', 'many']),
  bedtime: z.literal([21, 22, 23, 24, 25]),
  supplements: z
    .array(
      z.enum(['protein', 'creatine', 'creatine-new', 'pre-workout', 'fat-burner', 'bcaa']),
    )
    .refine(unique),

  gentle: z.boolean(),
  lowSodium: z.boolean(),
}) satisfies z.ZodType<NutriAnswers>;

export const nutriCreateSchema = z.object({
  /** Lo genera la pantalla: repetir la petición no crea otro plan. */
  id: z.uuid(),
  answers: nutriAnswersSchema,
  startedOn: localDate,
  /** Archiva el plan que esté activo. */
  replace: z.boolean().default(false),
});

export const nutriStopSchema = z.object({ planId: z.uuid() });

export const nutriMarkSchema = z.object({
  planId: z.uuid(),
  slug,
  list: z.enum(['unavailable', 'excluded', 'favorites']),
  on: z.boolean(),
});

export const nutriMealLogSchema = z.object({
  date: localDate,
  meal: mealSchema,
  items: z
    .array(z.object({ slug: eatenSlug, grams: z.number().min(1).max(3000) }))
    .min(1)
    .max(12),
  requestId: z.uuid(),
});

export const nutriWeekAnswersSchema = z.strictObject({
  adherence: z.enum(['most', 'half', 'little']),
  hunger: z.enum(['low', 'ok', 'high']),
  energy: z.enum(['good', 'fair', 'poor']),
  strength: z.enum(['up', 'same', 'down', 'no-training']),
  obstacle: z.enum([...obstacle.options, 'none']),
  waterShift: z.boolean(),
  signs: z.array(z.enum(['dizzy', 'binge', 'anxiety', 'no-period'])).refine(unique),
}) satisfies z.ZodType<NutriWeekAnswers>;

const week = z.number().int().min(1).max(520);

export const nutriReviewSubmitSchema = z.object({ week, answers: nutriWeekAnswersSchema });

export const nutriReviewDecideSchema = z.object({
  week,
  accepted: z.array(z.string().min(1).max(120)).max(12),
  /** La huella que llegó con las sugerencias. */
  seen: z.string().max(5000),
});

export const nutriPlanIdSchema = z.object({ id: z.uuid() });

export type NutriCreateInput = z.infer<typeof nutriCreateSchema>;
export type NutriMarkInput = z.infer<typeof nutriMarkSchema>;
export type NutriMealLogInput = z.infer<typeof nutriMealLogSchema>;
