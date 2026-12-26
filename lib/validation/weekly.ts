import { z } from 'zod';
import type { WeekAnswers } from '../weekly/types';
import { nutriWeekAnswersSchema } from './nutriplan';
import { weeklyAnswersSchema } from './planner';

const training = weeklyAnswersSchema.shape;
const food = nutriWeekAnswersSchema.shape;

export const weekAnswersSchema = z.strictObject({
  energy: food.energy,
  sleep: training.sleep.optional(),
  motivation: training.motivation.optional(),
  strength: food.strength.optional(),
  stillSore: training.stillSore.optional(),
  pain: training.pain.optional(),
  timeOk: training.timeOk.optional(),
  adherence: food.adherence.optional(),
  hunger: food.hunger.optional(),
  obstacle: food.obstacle.optional(),
  waterShift: food.waterShift.optional(),
  signs: food.signs.optional(),
}) satisfies z.ZodType<WeekAnswers>;

const half = z.object({ id: z.uuid(), week: z.number().int().min(1).max(520) });
const decision = half.extend({
  accepted: z.array(z.string().min(1).max(120)).max(12),
  /** La huella que llegó con las sugerencias. */
  seen: z.string().max(5000),
});
const some = (input: { training: unknown; nutrition: unknown }) =>
  input.training !== null || input.nutrition !== null;

export const weekSubmitSchema = z
  .object({ training: half.nullable(), nutrition: half.nullable(), answers: weekAnswersSchema })
  .refine(some);
export const weekDecideSchema = z
  .object({ training: decision.nullable(), nutrition: decision.nullable() })
  .refine(some);

export type WeekSubmitInput = z.infer<typeof weekSubmitSchema>;
export type WeekDecideInput = z.infer<typeof weekDecideSchema>;
