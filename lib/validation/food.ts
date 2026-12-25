import { z } from 'zod';

/**
 * Validación zod en el borde — alimentos y objetivos (T5).
 * El user_id nunca viene del cliente: lo pone el servidor desde
 * la sesión (auth.uid()). Errores genéricos al cliente.
 * Límites = checks de replica/schema.sql (kcal de objetivo
 * entre 500 y 10000; porción > 0).
 */

/** Un UPC-A (12 dígitos) es el mismo producto que su EAN-13 con un cero delante. */
const padUpc = (code: string) => (/^\d{12}$/.test(code) ? `0${code}` : code);

/** El tope cuenta caracteres, como char_length en la base, no unidades UTF-16. */
const chars = (max: number) =>
  z
    .string()
    .trim()
    .refine((value) => Array.from(value).length <= max);

export const foodCreateSchema = z.object({
  /** Lo genera el cliente: reintentar no duplica. */
  id: z.string().uuid().optional(),
  name: chars(100).refine((value) => value !== ''),
  serving_g: z.number().positive().max(10000),
  kcal: z.number().min(0).max(10000),
  protein_g: z.number().min(0).max(1000),
  carbs_g: z.number().min(0).max(1000),
  fat_g: z.number().min(0).max(1000),
  barcode: z.string().trim().max(100).transform(padUpc).nullable().optional(),
  brand: chars(120).optional(),
  category: z.string().trim().max(60).optional(),
  portions: z
    .array(
      z.object({
        label: chars(60).refine((value) => value !== ''),
        grams: z.number().positive().max(10000),
      }),
    )
    .max(20)
    .optional(),
  micronutrients: z
    .record(z.string().max(40), z.number().min(0).max(100000))
    .refine((value) => Object.keys(value).length <= 40)
    .optional(),
});

/** Sin `serving_g`: el diario y las comidas guardadas cuentan en porciones de ese tamaño. */
export const foodPatchSchema = foodCreateSchema
  .omit({ id: true, barcode: true, serving_g: true })
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined));

export const foodIdSchema = z.string().uuid();

export const barcodeSchema = z
  .string()
  .regex(/^\d{8,14}$/)
  .transform(padUpc);

export const foodQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
});

export const appliesToSchema = z.enum(['default', 'training', 'rest']);

export const targetUpsertSchema = z.object({
  appliesTo: appliesToSchema,
  kcal: z.number().min(500).max(10000),
  proteinG: z.number().min(0).max(1000),
  carbsG: z.number().min(0).max(1000),
  fatG: z.number().min(0).max(1000),
});

export const targetQuerySchema = z.object({
  applies_to: appliesToSchema.optional(),
});

export type FoodCreateInput = z.infer<typeof foodCreateSchema>;
export type FoodPatchInput = z.infer<typeof foodPatchSchema>;
export type FoodQueryInput = z.infer<typeof foodQuerySchema>;
export type AppliesTo = z.infer<typeof appliesToSchema>;
export type TargetUpsertInput = z.infer<typeof targetUpsertSchema>;
export type TargetQueryInput = z.infer<typeof targetQuerySchema>;
