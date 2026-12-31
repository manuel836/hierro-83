import { z } from 'zod';

/**
 * Validación zod en el borde — sesiones y series (T3).
 * El user_id nunca viene del cliente: lo pone el servidor desde
 * la sesión (auth.uid()). Errores genéricos al cliente, con
 * `fieldErrors` vinculado al campo cuando el error es de un
 * campo concreto (peso 0 o reps 0).
 *
 * Regla del plan: el schema admite `weight_kg >= 0` y
 * `reps 0–1000`, pero una serie con peso 0 o reps 0 no se
 * guarda: es 400 con error vinculado al campo. Por eso el
 * refine: el rango es del schema, el rechazo de 0 es de
 * negocio y se reporta por campo.
 */

export const setCreateSchema = z
  .object({
    exerciseId: z.string().uuid(),
    setIndex: z.number().int().min(0),
    side: z.enum(['both', 'left', 'right']).default('both'),
    weightKg: z.number().min(0).max(1000),
    reps: z.number().int().min(0).max(1000),
    rir: z.number().int().min(0).max(10).nullable().optional(),
    isWarmup: z.boolean().default(false),
    setType: z.enum(['normal', 'drop', 'failure']).default('normal'),
    notes: z.string().max(500).default(''),
    /** Ejercicio sin carga: solo entonces se admite 0 kg. */
    bodyweight: z.boolean().default(false),
    clientId: z.string().uuid(),
  })
  .superRefine((v, ctx) => {
    if (v.weightKg <= 0 && !v.bodyweight) {
      ctx.addIssue({
        code: 'custom',
        path: ['weightKg'],
        message: 'El peso debe ser mayor que 0 kg',
      });
    }
    if (v.reps <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['reps'],
        message: 'Las repeticiones deben ser mayores que 0',
      });
    }
  });

/** Corrección de una serie: solo los campos que cambian. */
export const setUpdateSchema = z
  .object({
    weightKg: z.number().min(0).max(1000).optional(),
    bodyweight: z.boolean().optional(),
    reps: z
      .number()
      .int()
      .gt(0, 'Las repeticiones deben ser mayores que 0')
      .max(1000)
      .optional(),
    rir: z.number().int().min(0).max(10).nullable().optional(),
    isWarmup: z.boolean().optional(),
    setType: z.enum(['normal', 'drop', 'failure']).optional(),
    notes: z.string().max(500).optional(),
  })
  .refine((v) =>
    Object.entries(v).some(([k, value]) => k !== 'bodyweight' && value !== undefined),
  )
  .refine((v) => v.weightKg !== 0 || v.bodyweight === true, {
    path: ['weightKg'],
    message: 'El peso debe ser mayor que 0 kg',
  });

export const sessionExerciseSchema = z.object({
  exerciseId: z.string().uuid(),
});

export const exerciseReplaceSchema = z.object({
  replaceWith: z.string().uuid(),
});

export const sessionCreateSchema = z.object({
  templateId: z.string().uuid().optional(),
  clientId: z.string().uuid(),
});

export const pauseSchema = z.object({
  action: z.enum(['pause', 'resume']).default('pause'),
});

export const finishSchema = z.object({
  // Son tres toques: con esto sobra, y nadie llena la base.
  surveyPost: z
    .record(z.string().max(40), z.unknown())
    .refine((value) => JSON.stringify(value).length <= 2000)
    .optional(),
});

/**
 * Tipos de ENTRADA (z.input): los defaults (side, isWarmup,
 * notes, action) no hay que pasarlos; z.infer daría el tipo de
 * salida, donde esos campos son obligatorios.
 */
export type SetCreateInput = z.input<typeof setCreateSchema>;
export type SetUpdateInput = z.input<typeof setUpdateSchema>;
export type SessionCreateInput = z.input<typeof sessionCreateSchema>;
export type PauseInput = z.input<typeof pauseSchema>;
export type FinishInput = z.input<typeof finishSchema>;
