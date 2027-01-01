import { z } from 'zod';
import { MAX_DAY_EXERCISES, MAX_ROUTINE_NOTE, MAX_WEEKS } from '../coach/routine';
import { CODE_LENGTH, MAX_NOTE, cleanCode } from '../coach/week';
import { writeDateSchema } from './wellbeing';

/**
 * Validación zod en el borde — coaching (T10, S18, F07).
 * El coach_id, el client_id y el sender_id nunca vienen del
 * body: los pone el servidor desde la sesión (auth.uid()) y
 * la otra persona va en la ruta.
 */

export const coachClientIdSchema = z.string().uuid();

/**
 * Revisión de sesión (T11, F07): feedback obligatorio, nota
 * para la siguiente sesión opcional (puede ir vacía).
 */
export const reviewBodySchema = z.object({
  sessionId: z.string().uuid(),
  feedback: z.string().min(1).max(2000),
  nextSessionNote: z.string().max(2000).default(''),
});

export type ReviewInput = z.infer<typeof reviewBodySchema>;

/** Se recorta antes de contar. */
export const messageBodySchema = z.strictObject({
  /** Lo pone la pantalla: reintentar no manda dos. */
  id: z.uuid(),
  body: z.string().trim().min(1).max(2000),
});

/** El código tal como se escribe o se pega: se limpia antes de medirlo. */
export const codeBodySchema = z.strictObject({
  code: z.string().max(40).transform(cleanCode).pipe(z.string().length(CODE_LENGTH)),
});

export const checkInBodySchema = z.strictObject({
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  answers: z
    .strictObject({
      energy: z.enum(['good', 'fair', 'poor']),
      soreness: z.enum(['none', 'some', 'lots']),
      stress: z.enum(['low', 'medium', 'high']),
      note: z.string().trim().max(MAX_NOTE).optional(),
    })
    // Una nota vacía no se guarda.
    .transform(({ note, ...answers }) => (note ? { ...answers, note } : answers)),
});

export const checkInDaySchema = z.strictObject({
  day: z.number().int().min(0).max(6).nullable(),
});

const whole = (min: number, max: number) => z.number().int().min(min).max(max);

const cellSchema = z
  .strictObject({
    sets: whole(1, 12),
    reps: whole(1, 50),
    repsMax: whole(1, 60).nullable(),
    kg: z.number().min(0).max(600).multipleOf(0.01).nullable(),
    rir: whole(0, 10).nullable(),
    deload: z.boolean(),
  })
  .refine(({ reps, repsMax }) => repsMax === null || repsMax > reps, { path: ['repsMax'] });

const routineDaySchema = z.strictObject({
  weekday: whole(0, 6),
  title: z.string().trim().max(80),
  exercises: z
    .array(
      z.strictObject({
        exerciseId: z.uuid(),
        // Se ignora: el nombre sale de la base.
        name: z.string().max(200),
        restS: whole(0, 900),
        notes: z.string().max(500),
        cells: z.array(cellSchema).min(1).max(MAX_WEEKS),
      }),
    )
    .min(1)
    .max(MAX_DAY_EXERCISES)
    .refine((list) => new Set(list.map((e) => e.exerciseId)).size === list.length),
});

export const routineSendSchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string().trim().min(1).max(80),
    note: z.string().trim().max(MAX_ROUTINE_NOTE),
    weeks: whole(1, MAX_WEEKS),
    days: z
      .array(routineDaySchema)
      .min(1)
      .max(7)
      .refine((days) => new Set(days.map((d) => d.weekday)).size === days.length),
    update: z.strictObject({ programId: z.uuid(), fromWeek: whole(1, MAX_WEEKS) }).nullable(),
  })
  .refine(({ weeks, days }) => days.every((d) => d.exercises.every((e) => e.cells.length === weeks)), { path: ['days'] })
  .refine(({ weeks, update }) => !update || update.fromWeek <= weeks, { path: ['update'] });

export const routineDecisionSchema = z.strictObject({
  id: z.uuid(),
  accept: z.boolean(),
  startedOn: writeDateSchema,
});
