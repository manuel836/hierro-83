import { z } from 'zod';

/**
 * Validación zod en el borde — alimentos y objetivos (T5).
 * El user_id nunca viene del cliente: lo pone el servidor desde
 * la sesión (auth.uid()). Errores genéricos al cliente.
 * Límites = checks de replica/schema.sql (kcal de objetivo
 * entre 500 y 10000; porción > 0).
 */

export const foodCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  serving_g: z.number().positive().max(10000),
  kcal: z.number().min(0).max(10000),
  protein_g: z.number().min(0).max(1000),
  carbs_g: z.number().min(0).max(1000),
  fat_g: z.number().min(0).max(1000),
  barcode: z.string().trim().max(100).nullable().optional(),
  brand: z.string().trim().max(120).optional(),
  category: z.string().trim().max(60).optional(),
  portions: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(60),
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

export const foodPatchSchema = foodCreateSchema
  .omit({ barcode: true })
  .partial()
  .refine((value) => Object.values(value).some((v) => v !== undefined));

export const foodIdSchema = z.string().uuid();

export const barcodeSchema = z.string().regex(/^\d{8,14}$/);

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
