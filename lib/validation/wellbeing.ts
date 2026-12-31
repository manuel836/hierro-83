/**
 * Validación de agua y sueño en el borde — Hierro 83 (T12).
 * Agua: un total por usuario y día (tabla water_logs, añadida
 * en schema.sql en T12). Sueño: tabla sleep_logs del schema.
 */
import { z } from 'zod';
import { addDays, toLocalDate } from '../stats/calendar';
import type { WaterAnswers, WaterBasics } from '../wellbeing/water';
import { nutriAnswersSchema } from './nutriplan';

/** Fecha local YYYY-MM-DD real (no solo con forma válida). */
export const logDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return (
      date.getUTCFullYear() === y &&
      date.getUTCMonth() === m - 1 &&
      date.getUTCDate() === d
    );
  });

/** Para escribir: hasta mañana (hora de México), por si su reloj va adelante. */
export const writeDateSchema = logDateSchema.refine(
  (value) => value <= addDays(toLocalDate(new Date()), 1),
);

export const waterLogSchema = z.object({
  logDate: logDateSchema,
  ml: z.number().int().min(1).max(10000),
});

export type WaterLogInput = z.infer<typeof waterLogSchema>;

/** El total del día, no lo que se suma. */
export const waterSetSchema = z.object({
  logDate: writeDateSchema,
  ml: z.number().int().min(0).max(10000),
});

export type WaterSetInput = z.infer<typeof waterSetSchema>;

export const waterQuerySchema = z.object({
  date: logDateSchema.optional(),
});

/** Lo del plan de comida que cuenta para el agua, con sus mismos valores. */
export const waterPlanSchema = nutriAnswersSchema.pick({
  sex: true,
  age: true,
  job: true,
  steps: true,
  cardio: true,
  trainingDays: true,
  trainingMinutes: true,
}) satisfies z.ZodType<WaterBasics>;

/** Más que esto de diferencia en un entreno es un peso mal anotado. */
const MOST_CHANGE_KG = 6;
const scaleKg = z.number().min(25).max(350);

const sweatTestSchema = z
  .strictObject({
    beforeKg: scaleKg,
    afterKg: scaleKg,
    drankMl: z.number().min(0).max(5000),
    minutes: z.number().min(15).max(300),
  })
  .refine(({ beforeKg, afterKg }) => Math.abs(beforeKg - afterKg) <= MOST_CHANGE_KG);

/** Lo que manda la pantalla; el día (`on`) lo pone el servidor. */
export const waterAnswersSchema = z.strictObject({
  basics: waterPlanSchema.extend({ age: z.number().int().min(18).max(100) }).nullable(),
  heat: z.enum(['cool', 'mild', 'hot', 'very-hot']),
  air: z.enum(['dry', 'normal', 'humid']),
  altitude: z.enum(['sea', 'middle', 'high']),
  food: z.enum(['little', 'some', 'plenty']),
  sweat: z.enum(['little', 'normal', 'plenty']),
  test: sweatTestSchema.nullable(),
  doctor: z.union([z.literal('ask'), z.number().int().min(500).max(6000)]).nullable(),
}) satisfies z.ZodType<Omit<WaterAnswers, 'on'>>;

export type WaterAnswersInput = z.infer<typeof waterAnswersSchema>;

/** Lo que se lee de la base. */
export const savedWaterSchema = waterAnswersSchema.extend({
  on: z.iso.date(),
}) satisfies z.ZodType<WaterAnswers>;

export const sleepLogSchema = z.object({
  logDate: writeDateSchema,
  sleepHours: z.number().min(0).max(24),
  readinessScore: z.number().int().min(0).max(100).optional(),
});

export type SleepLogInput = z.infer<typeof sleepLogSchema>;

export const sleepDeleteSchema = z.object({
  date: writeDateSchema,
});

export const sleepQuerySchema = z.object({
  from: logDateSchema.optional(),
  to: logDateSchema.optional(),
});
