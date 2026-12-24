import { z } from 'zod';

/**
 * Validación zod en el borde — sync (T8).
 * El user_id nunca viene del cliente: lo pone el servidor
 * desde la sesión (auth.uid()). Errores genéricos al cliente.
 * clientId es uuid en la API (columna uuid en schema.sql);
 * el guardado local acepta cualquier id, pero el push por
 * API exige uuid, como el resto de rutas (T3/T6).
 */

export const syncEntitySchema = z.enum(['sets', 'foodLogs', 'weightLogs']);

export const syncChangeSchema = z.object({
  entity: syncEntitySchema,
  clientId: z.string().uuid(),
  operation: z.enum(['create', 'update', 'delete']).default('create'),
  payload: z.record(z.string(), z.unknown()),
  updatedAt: z.string().datetime({ offset: true }),
});

export const pushBodySchema = z.object({
  changes: z.array(syncChangeSchema).min(1).max(500),
});

export const pullQuerySchema = z.object({
  since: z.string().datetime({ offset: true }).optional(),
});

export type SyncChangeInput = z.input<typeof syncChangeSchema>;
export type PushBodyInput = z.input<typeof pushBodySchema>;
