/** Las medidas de un análisis por video, tal como llegan del teléfono. */
import { z } from 'zod';
import type { LoggedSet } from '../technique/log';
import { dateParamSchema } from './nutrition';

const between = (min: number, max: number) => z.number().min(min).max(max);

/** El teléfono puede ir un día adelante de UTC. */
const daySchema = dateParamSchema.refine(
  (day) => day >= '2000-01-01' && day <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
);

const repSchema = z.strictObject({
  cm: between(0, 300),
  up: between(0, 6),
  down: between(0, 120).nullable(),
  pause: between(0, 120).nullable(),
  drift: between(0, 300),
  depth: between(-120, 120).nullable(),
  lean: between(-60, 150).nullable(),
  mark: z.enum(['short', 'failed', 'doubt']).nullable(),
});

export const techniqueSetSchema = z.strictObject({
  clientId: z.uuid(),
  // El de una serie importada no siempre lleva la versión en su lugar.
  setClientId: z.guid().nullable(),
  lift: z.enum(['squat', 'bench', 'deadlift']),
  kg: z.number().positive().max(1000).nullable(),
  day: daySchema,
  reps: z.array(repSchema).min(1).max(60),
  thigh: between(0.3, 1.5).nullable(),
});

export const techniqueClientIdSchema = z.uuid();

// Si el esquema y LoggedSet dejan de coincidir, no compila.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
true satisfies Same<z.infer<typeof techniqueSetSchema>, LoggedSet>;
