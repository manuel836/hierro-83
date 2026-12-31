/** Validación de las copias. El archivo que sube la persona viene de fuera. */
import { z } from 'zod';
import { GROUPS, TABLES, type Field, type Row } from '../backup/tables';
import { dateParamSchema } from './nutrition';

export const backupDaySchema = z.strictObject({ day: dateParamSchema });

/** «entrenos,comida» */
export const backupGroupsSchema = z
  .string()
  .transform((value) => value.split(','))
  .pipe(z.array(z.enum(GROUPS)).min(1));

const MAX_ROWS = 200_000;
/** Lo más hondo que guarda la app no pasa de 10; más adentro es un archivo hecho para tumbarla. */
const MAX_DEPTH = 50;

function isShallow(value: unknown, left = MAX_DEPTH): boolean {
  if (!value || typeof value !== 'object') return true;
  return left > 0 && Object.values(value).every((inner) => isShallow(inner, left - 1));
}

/** Los nombres de columna viajan en la URL; así tampoco pasa «__proto__». */
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).every((column) => /^[a-z][a-z0-9_]*$/.test(column)) &&
  isShallow(value);

const rowsSchema = z.array(z.custom<Row>(isRow)).max(MAX_ROWS).default([]);
const librarySchema = z
  .array(z.object({ id: z.string(), slug: z.string().nullish().transform((slug) => slug ?? null), name: z.string() }))
  .max(MAX_ROWS);

export const backupCopySchema = z
  .object({
    userId: z.uuid(),
    exportedAt: z.string().refine((at) => !Number.isNaN(Date.parse(at))),
    library: z.object({ exercises: librarySchema, foods: librarySchema }).optional(),
    profile: z.custom<Row>(isRow).nullish().transform((profile) => profile ?? null),
    ...(Object.fromEntries(TABLES.map(({ field }) => [field, rowsSchema])) as Record<Field, typeof rowsSchema>),
  })
  .refine((copy) => TABLES.reduce((sum, { field }) => sum + copy[field].length, 0) <= MAX_ROWS);
