import { z } from 'zod';
import { CODE_LENGTH, MAX_NOTE, cleanCode } from '../coach/week';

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
