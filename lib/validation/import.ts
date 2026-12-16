import { z } from 'zod';

/**
 * Validación zod en el borde — importar Strong, exportar y
 * eliminar cuenta (T9, F06, S21).
 * El user_id nunca viene del cliente: lo pone el servidor desde
 * la sesión (auth.uid()). Errores genéricos al cliente.
 * Límites = plan T9 y schema.sql (CSV ≤ 5 MB; borrar exige
 * confirmación explícita).
 */

/** Tamaño máximo del CSV de Strong: 5 MB. */
export const MAX_CSV_BYTES = 5 * 1024 * 1024;

export const weightUnitSchema = z.enum(['kg', 'lb']);

export const importBodySchema = z.object({
  csv: z.string().min(1).max(MAX_CSV_BYTES),
  weightUnit: weightUnitSchema,
});

export const deleteConfirmSchema = z.object({
  confirm: z.literal(true),
});

export const profilePatchSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    units: z.enum(['kg', 'lb']).optional(),
    language: z.enum(['es', 'en']).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'nothing_to_update',
  });

export type WeightUnit = z.infer<typeof weightUnitSchema>;
export type ImportBodyInput = z.infer<typeof importBodySchema>;
export type DeleteConfirmInput = z.infer<typeof deleteConfirmSchema>;
export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;
