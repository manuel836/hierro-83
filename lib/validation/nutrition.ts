import { z } from 'zod';

/**
 * Validación zod en el borde — diario de nutrición (T6, F02).
 * La fecha es la fecha local America/Mexico_City (`date`), no
 * un instante UTC. El user_id nunca viene del cliente: lo pone
 * el servidor desde la sesión (auth.uid()). Errores genéricos
 * al cliente. Límites = checks de replica/schema.sql (porción
 * > 0; comida en la lista cerrada).
 */

export const mealSchema = z.enum([
  'desayuno',
  'comida',
  'pre-entreno',
  'cena',
  'snack',
  'otro',
]);

export const dateParamSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  });

/** Dos decimales, como la columna: los macros cuadran con la porción guardada. */
const servingsSchema = z
  .number()
  .positive()
  .max(100)
  .transform((value) => Math.round(value * 100) / 100)
  .refine((value) => value >= 0.01);

export const logCreateSchema = z.object({
  foodId: z.string().uuid(),
  logDate: dateParamSchema,
  meal: mealSchema,
  servings: servingsSchema,
  clientId: z.string().uuid().optional(),
});

/** Varios alimentos de una misma comida. */
export const logBatchSchema = z.strictObject({
  logDate: dateParamSchema,
  meal: mealSchema,
  items: z
    .array(z.strictObject({ foodId: z.uuid(), servings: servingsSchema }))
    .min(1)
    .max(25),
  /** El mismo al reintentar: así no se duplica nada. */
  requestId: z.uuid(),
});

export const logPatchSchema = z
  .object({
    servings: servingsSchema.optional(),
    meal: mealSchema.optional(),
  })
  .refine((value) => value.servings !== undefined || value.meal !== undefined);

export const logIdParamSchema = z.string().uuid();

export const copySchema = z
  .object({
    fromDate: dateParamSchema,
    toDate: dateParamSchema,
    meal: mealSchema.optional(),
    requestId: z.string().uuid().optional(),
  })
  .refine((value) => value.fromDate !== value.toDate);

export const summaryQuerySchema = z.object({ date: dateParamSchema });

export type Meal = z.infer<typeof mealSchema>;
export type LogCreateInput = z.infer<typeof logCreateSchema>;
export type LogPatchInput = z.infer<typeof logPatchSchema>;
export type CopyInput = z.infer<typeof copySchema>;
