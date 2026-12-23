import { z } from 'zod';
import { dateParamSchema } from './nutrition';

/**
 * Validación zod en el borde — progreso de peso (T7, S16, F05).
 * La fecha es la fecha local America/Mexico_City (`date`), no
 * un instante UTC. El user_id nunca viene del cliente: lo pone
 * el servidor desde la sesión (auth.uid()). Errores genéricos
 * al cliente. Límites = checks de replica/schema.sql (peso
 * 30–300 kg; medida 10–300 cm; métricas en lista cerrada).
 */

export const weightLogSchema = z.object({
  logDate: dateParamSchema,
  weightKg: z.number().min(30).max(300),
  source: z.enum(['manual', 'import']).default('manual'),
});

export const weightQuerySchema = z.object({
  from: dateParamSchema.optional(),
  to: dateParamSchema.optional(),
});

export const measurementMetricSchema = z.enum([
  'cintura',
  'cadera',
  'pecho',
  'brazo',
  'muslo',
  'cuello',
]);

export const measurementSchema = z.object({
  logDate: dateParamSchema,
  metric: measurementMetricSchema,
  valueCm: z.number().min(10).max(300),
});

export const photoSideSchema = z.enum(['front', 'side', 'back']);

export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/** Permiso para subir una foto: JPG o PNG de hasta 5 MB. */
export const photoUploadSchema = z.object({
  logDate: dateParamSchema,
  side: photoSideSchema,
  contentType: z.enum(['image/jpeg', 'image/png']),
  sizeBytes: z.number().int().min(1).max(PHOTO_MAX_BYTES),
});

export const photoSchema = z.object({
  logDate: dateParamSchema,
  side: photoSideSchema,
  storagePath: z.string().min(1).max(500),
});

/**
 * Tipo de ENTRADA (z.input): `source` tiene default ('manual'),
 * así que quien llama no tiene que pasarlo; z.infer sería el
 * tipo de salida, donde el default ya está aplicado y el campo
 * es obligatorio. Mismo patrón que T3 (lib/validation/set.ts).
 */
export type WeightLogInput = z.input<typeof weightLogSchema>;
export type WeightQueryInput = z.infer<typeof weightQuerySchema>;
export type MeasurementInput = z.infer<typeof measurementSchema>;
export type MeasurementMetric = z.infer<typeof measurementMetricSchema>;
export type PhotoInput = z.infer<typeof photoSchema>;
export type PhotoSide = z.infer<typeof photoSideSchema>;
