import { z } from 'zod';

/** Lo que cabe en una consulta sin gastar de más. */
export const MAX_FOOD_TEXT = 500;
export const MAX_CASE_TEXT = 1500;
export const MAX_QUESTION = 400;
/** Bandas de foto por ticket y tamaño de cada una, ya en base64. */
export const MAX_PHOTOS = 8;
export const MAX_PHOTO_CHARS = 450_000;

const text = (max: number) => z.string().trim().min(2).max(max);

export const aiAccessSchema = z.strictObject({ allowed: z.boolean() });

export const aiFoodSchema = z.strictObject({ text: text(MAX_FOOD_TEXT) });

export const aiTicketSchema = z.strictObject({
  photos: z
    .array(
      z
        .string()
        .max(MAX_PHOTO_CHARS)
        .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/),
    )
    .min(1)
    .max(MAX_PHOTOS),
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
