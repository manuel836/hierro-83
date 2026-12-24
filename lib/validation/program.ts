import { z } from 'zod';

/**
 * Validación zod en el borde — programas de fuerza.
 * El user_id nunca viene del cliente.
 */
const max = z.number().min(10).max(600);

const maxesSchema = z
  .object({
    squat: max.optional(),
    'bench-press': max.optional(),
    deadlift: max.optional(),
    ohp: max.optional(),
  })
  .strict();

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const time = Date.parse(value);
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
  });

export const programCreateSchema = z.object({
  slug: z.string().min(1).max(60),
  /** 1RM estimado por levantamiento, en kg. */
  maxes: maxesSchema,
  roundTo: z.number().min(0.5).max(10).default(2.5),
  startedOn: date,
});

export const programFinishSchema = z.object({
  status: z.enum(['completed', 'archived']),
});

export const programStartSchema = z.object({ clientId: z.string().uuid() });

/** Sin máximos es una propuesta; con ellos, la confirmación. */
export const nextCycleSchema = z
  .object({ maxes: maxesSchema.optional(), startedOn: date.optional() })
  .refine((v) => (v.maxes === undefined) === (v.startedOn === undefined));

export const programIdSchema = z.object({ id: z.string().uuid() });
export const programDaySchema = z.object({
  id: z.string().uuid(),
  dayId: z.string().uuid(),
});

export type ProgramCreateInput = z.infer<typeof programCreateSchema>;
