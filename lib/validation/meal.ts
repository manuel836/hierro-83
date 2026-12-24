import { z } from 'zod';
import { dateParamSchema, mealSchema } from './nutrition';

/** Comidas guardadas. El nombre sigue el check de saved_meals. */
const nameSchema = z.string().trim().min(1).max(100);

export const savedMealCreateSchema = z.object({
  /** Lo genera el cliente: reintentar no duplica. */
  id: z.string().uuid().optional(),
  name: nameSchema,
  date: dateParamSchema,
  meal: mealSchema,
});

export const savedMealRenameSchema = z.object({ name: nameSchema });

export const savedMealLogSchema = z.object({
  date: dateParamSchema,
  meal: mealSchema,
  requestId: z.string().uuid().optional(),
});

export const savedMealIdSchema = z.string().uuid();

export type SavedMealCreateInput = z.infer<typeof savedMealCreateSchema>;
export type SavedMealLogInput = z.infer<typeof savedMealLogSchema>;
