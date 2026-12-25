import { z } from 'zod';
import { addDays, toLocalDate } from '../stats/calendar';
import { dateParamSchema } from './nutrition';

export const liftSchema = z.enum(['squat', 'bench', 'deadlift']);

/** La tabla de comparación llega a dos años, y la fuerza no se planea más lejos. */
export const FARTHEST_DAYS = 730;

export const goalSchema = z.strictObject({
  lift: liftSchema,
  targetKg: z.number().positive().max(1000).multipleOf(0.5),
  dueOn: dateParamSchema.refine((day) => {
    const today = toLocalDate(new Date());
    return day > today && day <= addDays(today, FARTHEST_DAYS);
  }),
});
