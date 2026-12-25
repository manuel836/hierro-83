import { z } from 'zod';
import { sessionFeedbackSchema } from './planner';
import { setCreateSchema } from './set';

/**
 * Validación zod en el borde — igualar un entreno (SessionUpload).
 * El user_id nunca viene del teléfono.
 */
const stamp = z.iso.datetime({ offset: true });

const uploadedSet = setCreateSchema.safeExtend({
  rir: z.number().int().min(0).max(10).nullable().default(null),
  createdAt: stamp,
  updatedAt: stamp,
});

const plannedSet = z.object({
  reps: z.number().int().min(0).max(1000),
  repsMax: z.number().int().min(0).max(1000).nullish(),
  weightKg: z.number().min(0).max(1000).nullable(),
  pct: z.number().nullish(),
  rir: z.number().min(0).max(10).nullish(),
  amrap: z.boolean().optional(),
  deload: z.boolean().optional(),
});

/** Un objetivo: los topes son los `check` de session_exercises. */
const target = (min: number, max: number) =>
  z.number().int().min(min).max(max).nullish();

const exercise = z.object({
  exercise_id: z.uuid(),
  position: z.number().int().min(0).max(1000),
  superset: target(1, 20),
  target_sets: target(1, 20),
  target_rep_min: target(1, 100),
  target_rep_max: target(1, 100),
  target_rir: target(0, 10),
  target_rest_s: target(0, 900),
  notes: z.string().max(500).optional(),
  planned_sets: z.array(plannedSet).max(40).optional(),
});

export const sessionUploadSchema = z.object({
  start: z
    .object({
      templateId: z.uuid().nullable(),
      programDayId: z.uuid().nullable(),
      startedAt: stamp,
      exercises: z.array(exercise).max(40),
      notes: z.string().max(600).optional(),
    })
    .nullable()
    .default(null),
  sets: z.array(uploadedSet).max(300).default([]),
  removed: z.array(z.uuid()).max(300).default([]),
  status: z
    .object({
      to: z.enum(['active', 'paused', 'completed', 'abandoned']),
      at: stamp,
    })
    .nullable()
    .default(null),
  feedback: sessionFeedbackSchema.shape.feedback.nullable().default(null),
});
