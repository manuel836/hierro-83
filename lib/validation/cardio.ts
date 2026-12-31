/** Un cardio anotado, tal como llega del teléfono. */
import { z } from 'zod';
import { EFFORTS, KINDS, MAX_KM, MAX_MINUTES, type CardioLog } from '../cardio/cardio';
import { writeDateSchema } from './wellbeing';

// `guid` y no `uuid`: el de uno recuperado de un respaldo en otra cuenta puede no llevar la versión.
export const cardioIdSchema = z.guid();

export const cardioLogSchema = z.strictObject({
  id: cardioIdSchema,
  day: writeDateSchema,
  kind: z.enum(KINDS),
  minutes: z.number().int().min(1).max(MAX_MINUTES),
  effort: z.enum(EFFORTS),
  at: z.iso.datetime(),
  // La columna guarda dos decimales: con más, lo que vuelve no sería lo que se mandó.
  km: z.number().positive().max(MAX_KM).refine((km) => Math.round(km * 100) / 100 === km).nullable(),
}) satisfies z.ZodType<CardioLog>;
