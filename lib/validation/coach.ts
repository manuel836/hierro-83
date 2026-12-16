import { z } from 'zod';

/**
 * Validación zod en el borde — coaching (T10, S18, F07).
 * El coach_id y el client_id nunca vienen del body: el coach
 * lo pone el servidor desde la sesión (auth.uid()) y el
 * cliente va en la ruta. Límites = checks de
 * replica/schema.sql (programa 1–52 semanas; objetivo
 * 500–10000 kcal; applies_to en lista cerrada).
 */

export const coachClientIdSchema = z.string().uuid();

const programAssignSchema = z.object({
  name: z.string().min(1).max(200),
  weeks: z.number().int().min(1).max(52),
});

const targetAssignSchema = z.object({
  applies_to: z.enum(['default', 'training', 'rest']).default('default'),
  kcal: z.number().min(500).max(10000),
  protein_g: z.number().min(0),
  carbs_g: z.number().min(0),
  fat_g: z.number().min(0),
});

/** Asignar programa y/o objetivo: al menos uno de los dos. */
export const assignBodySchema = z
  .object({
    program: programAssignSchema.optional(),
    target: targetAssignSchema.optional(),
  })
  .refine((value) => value.program !== undefined || value.target !== undefined);

export type AssignInput = z.infer<typeof assignBodySchema>;
export type ProgramAssignInput = z.infer<typeof programAssignSchema>;
export type TargetAssignInput = z.infer<typeof targetAssignSchema>;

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

/** Mensaje coach↔cliente: 1–5000 caracteres (check de schema.sql). */
export const messageBodySchema = z.object({
  body: z.string().min(1).max(5000),
});

export type MessageInput = z.infer<typeof messageBodySchema>;

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [y, m, d] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(y, m - 1, d));
    return (
      parsed.getUTCFullYear() === y &&
      parsed.getUTCMonth() === m - 1 &&
      parsed.getUTCDate() === d
    );
  });

/** Crear un check-in (T11): el coach fija el cliente y la fecha límite. */
export const checkInCreateSchema = z.object({
  clientId: z.string().uuid(),
  dueDate: dateStringSchema,
});

export type CheckInCreateInput = z.infer<typeof checkInCreateSchema>;

/** Respuestas estructuradas del check-in (T11, DESIGN.md). */
const checkInAnswersSchema = z
  .object({
    weightKg: z.number().min(30).max(300).optional(),
    sleepHours: z.number().min(0).max(24).optional(),
    energy: z.number().int().min(1).max(5).optional(),
    soreness: z.number().int().min(1).max(5).optional(),
    stress: z.number().int().min(1).max(5).optional(),
    photoPath: z.string().max(500).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export const checkInAnswerSchema = z.object({
  answers: checkInAnswersSchema,
});

export type CheckInAnswerInput = z.infer<typeof checkInAnswerSchema>;
export type CheckInAnswers = z.infer<typeof checkInAnswersSchema>;
