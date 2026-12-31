import { z } from 'zod';
import { LABEL_PARTS, MAX_BAND_CHARS, MAX_BANDS } from '../ai/photo';
import { MAX_SHOPS, MAX_SOUGHT } from '../ai/prices';
import { AI_NOTICE } from '../ai/store';
import { GOOD_BY_ID } from '../market/goods';
import { STORE_ORDER, type StoreId } from '../market/types';

/** Lo que cabe en una consulta sin gastar de más. */
export const MAX_FOOD_TEXT = 500;
export const MAX_CASE_TEXT = 1500;
export const MAX_QUESTION = 400;

const text = (max: number) => z.string().trim().min(2).max(max);

/** Para aceptar hay que decir qué aviso se vio; para apagar, no. */
export const aiAccessSchema = z.discriminatedUnion('allowed', [
  z.strictObject({ allowed: z.literal(true), notice: z.literal(AI_NOTICE) }),
  z.strictObject({ allowed: z.literal(false) }),
]);

export const aiFoodSchema = z.strictObject({ text: text(MAX_FOOD_TEXT) });

const photo = z
  .string()
  .max(MAX_BAND_CHARS)
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/);

export const aiTicketSchema = z.strictObject({ photos: z.array(photo).min(1).max(MAX_BANDS) });

/** Una sola foto, entera: con acercamientos se pierde el tamaño del plato. */
export const aiPlateSchema = z.strictObject({ photo });

export const aiLabelSchema = z.strictObject({ photos: z.array(photo).min(1).max(LABEL_PARTS.length) });

const unique = (values: string[]) => new Set(values).size === values.length;
/** El mercado no tiene página donde buscar. */
const shops = STORE_ORDER.filter((id) => id !== 'mercado') as [StoreId, ...StoreId[]];

/** Solo ids: los nombres que se mandan los pone el servidor, nunca texto del cliente. */
export const aiPricesSchema = z.strictObject({
  goods: z
    .array(z.string().refine((id) => GOOD_BY_ID.has(id), 'Producto desconocido'))
    .min(1)
    .max(MAX_SOUGHT)
    .refine(unique),
  stores: z.array(z.enum(shops)).min(1).max(MAX_SHOPS).refine(unique),
});

export const aiCaseSchema = z.strictObject({
  kind: z.enum(['comida', 'entreno']),
  text: text(MAX_CASE_TEXT),
});

export const aiAskSchema = z.strictObject({
  question: text(MAX_QUESTION),
  /** La duda anterior, para entender «¿y si entreno de noche?». */
  before: z
    .strictObject({ question: text(MAX_QUESTION), answer: z.string().trim().max(2000) })
    .optional(),
});

/** El disco: la imagen, el toque relativo a ella y el tamaño de la imagen de trabajo. */
const tap = z.number().min(0).max(1.1);
const workSide = z.number().int().min(100).max(4000);
export const aiDiscSchema = z.strictObject({ photo, x: tap, y: tap, width: workSide, height: workSide });

/** La segunda mirada: lo medido de cada repetición y unas imágenes de la primera y la última. */
export const aiSetSchema = z
  .strictObject({
    lift: z.enum(['squat', 'deadlift']),
    reps: z
      .array(z.strictObject({ cm: z.number().min(0).max(150), up: z.number().min(0).max(3), stick: z.number().min(0).max(100).nullable() }))
      .min(1)
      .max(30),
    shots: z
      .array(z.strictObject({ rep: z.number().int().min(1), moment: z.enum(['low', 'mid', 'top']), photo }))
      .min(3)
      .max(6),
  })
  .refine(({ reps, shots }) => shots.every(({ rep }) => rep <= reps.length));

/** Explicar el plan: sale del servidor, la persona no manda nada. */
export const aiExplainSchema = z.strictObject({});
