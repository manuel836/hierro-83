import { z } from 'zod';

/** Validación zod en el borde — historial y estadísticas. */
export const historyQuerySchema = z.object({
  month: z
    .string()
    .regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/)
    .optional(),
});

export const statsQuerySchema = z.object({
  weeks: z.coerce.number().int().min(1).max(52).default(8),
});
