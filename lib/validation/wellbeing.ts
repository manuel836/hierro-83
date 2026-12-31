/**
 * Validación de agua y sueño en el borde — Hierro 83 (T12).
 * Agua: un total por usuario y día (tabla water_logs, añadida
 * en schema.sql en T12). Sueño: tabla sleep_logs del schema.
 */
import { z } from 'zod';
import { addDays, toLocalDate } from '../stats/calendar';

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
