import { z } from 'zod';

/**
 * Validación zod en el borde — ejercicios (T1).
 * El user_id nunca viene del cliente: lo pone el servidor desde
 * la sesión (auth.uid()). Errores genéricos al cliente.
 */

export const exerciseCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  muscle_groups: z
    .array(z.string().trim().min(1).max(50))
    .min(1)
    .max(20),
  equipment: z
    .array(z.string().trim().min(1).max(50))
    .max(20),
  unilateral: z.boolean(),
});

export const exerciseQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  muscle: z.string().trim().max(50).optional(),
  equipment: z.string().trim().max(50).optional(),
  gym: z.enum(['infinity', 'all']).optional(),
});

export const exerciseIdSchema = z.string().uuid();

export type ExerciseCreateInput = z.infer<typeof exerciseCreateSchema>;
export type ExerciseQueryInput = z.infer<typeof exerciseQuerySchema>;
