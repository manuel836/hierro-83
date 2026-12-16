/**
 * Validación de la ruta GET /api/calculators — Hierro 83 (T12).
 * Cálculo puro, sin sesión: los parámetros llegan como texto
 * en la query y se convierten con zod (coerce).
 */
import { z } from 'zod';

export const calculatorsQuerySchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('plates'),
    weightKg: z.coerce.number().positive(),
    barKg: z.coerce.number().min(0).max(50).optional(),
  }),
  z.object({
    type: z.literal('tdee'),
    sex: z.enum(['male', 'female']).optional(),
    age: z.coerce.number().int().min(10).max(100),
    heightCm: z.coerce.number().min(100).max(250),
    weightKg: z.coerce.number().min(30).max(300),
    activity: z
      .enum(['sedentary', 'light', 'moderate', 'active', 'veryActive'])
      .optional(),
  }),
  z.object({
    type: z.literal('1rm'),
    weightKg: z.coerce.number().positive(),
    reps: z.coerce.number().int().min(1).max(10),
  }),
  z.object({
    type: z.literal('warmup'),
    oneRmKg: z.coerce.number().positive(),
  }),
]);

export type CalculatorsQuery = z.infer<typeof calculatorsQuerySchema>;
