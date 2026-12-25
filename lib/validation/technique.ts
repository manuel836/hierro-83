/** Las medidas de un análisis por video, tal como llegan del teléfono. */
import { z } from 'zod';
import { LIMITS, type LoggedSet } from '../technique/log';
import { dateParamSchema } from './nutrition';

const between = ([min, max]: readonly [number, number]) => z.number().min(min).max(max);

/** El teléfono puede ir un día adelante de UTC. */
const daySchema = dateParamSchema.refine(
  (day) => day >= '2000-01-01' && day <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
);

const repSchema = z.strictObject({
  cm: between(LIMITS.cm),
  up: between(LIMITS.up),
  down: between(LIMITS.seconds).nullable(),
  pause: between(LIMITS.seconds).nullable(),
  drift: between(LIMITS.drift),
  depth: between(LIMITS.depth).nullable(),
  lean: between(LIMITS.lean).nullable(),
  mark: z.enum(['short', 'failed', 'doubt']).nullable(),
});

export const techniqueSetSchema = z.strictObject({
  // `guid` y no `uuid`: el de una serie importada no siempre lleva la versión en su lugar.
  clientId: z.guid(),
  setClientId: z.guid().nullable(),
  lift: z.enum(['squat', 'bench', 'deadlift']),
  kg: z.number().positive().max(1000).nullable(),
  day: daySchema,
  reps: z.array(repSchema).min(1).max(LIMITS.reps),
  thigh: between(LIMITS.thigh).nullable(),
});

export const techniqueClientIdSchema = z.guid();

// Si el esquema y LoggedSet dejan de coincidir, no compila.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
true satisfies Same<z.infer<typeof techniqueSetSchema>, LoggedSet>;
