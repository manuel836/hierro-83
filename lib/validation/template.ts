import { z } from 'zod';

/**
 * Validación zod en el borde — plantillas (T2).
 * El user_id nunca viene del cliente: lo pone el servidor desde
 * la sesión (auth.uid()). Errores genéricos al cliente.
 * Límites = replica/schema.sql (checks de template_exercises).
 */

export const templateExerciseSchema = z
  .object({
    exercise_id: z.string().uuid(),
    position: z.number().int().min(0),
    target_sets: z.number().int().min(1).max(20).optional(),
    target_rep_min: z.number().int().min(1).max(100).optional(),
    target_rep_max: z.number().int().min(1).max(100).optional(),
    target_rir: z.number().int().min(0).max(10).optional(),
    target_rest_s: z.number().int().min(0).max(900).optional(),
    superset: z.number().int().min(1).max(20).nullable().optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .refine(
    (v) =>
      v.target_rep_min == null ||
      v.target_rep_max == null ||
      v.target_rep_min <= v.target_rep_max,
    { message: 'target_rep_min debe ser <= target_rep_max' },
  );

export const templateCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  folder: z.string().trim().max(50).optional().default(''),
  exercises: z.array(templateExerciseSchema).max(30),
});

export const templateQuerySchema = z.object({
  folder: z.string().trim().max(50).optional(),
  q: z.string().trim().max(100).optional(),
});

export type TemplateCreateInput = z.infer<typeof templateCreateSchema>;
export type TemplateQueryInput = z.infer<typeof templateQuerySchema>;
