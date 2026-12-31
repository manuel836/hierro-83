/** La copia como archivo: JSON comprimido con gzip. */
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';
import { NutritionError } from '../nutrition/errors';
import { backupCopySchema } from '../validation/backup';
import type { Copy } from './plan';

/** Vercel no deja subir más de 4.5 MB. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Un archivo chico puede inflarse hasta llenar la memoria. */
const MAX_OPEN_BYTES = 30 * 1024 * 1024;
/** Las que hizo la app no engañan: aquí solo importa poder abrir todo lo que se guardó. */
const MAX_OWN_BYTES = 120 * 1024 * 1024;
/** `{},{},…` pesa poco como texto y muchísimo ya leído. Una fila usa de 1 a 3. */
const MAX_OBJECTS = 400_000;

function tooMany(text: Uint8Array): boolean {
  let count = 0;
  for (const byte of text) {
    if ((byte === 0x7b || byte === 0x5b) && (count += 1) > MAX_OBJECTS) return true;
  }
  return false;
}

export async function packCopy(copy: Copy): Promise<Uint8Array> {
  return promisify(gzip)(JSON.stringify(copy));
}

/** 400 si no es una copia. `own`: la guardó la app, no la subió la persona. */
export async function openCopy(bytes: Uint8Array, own = false): Promise<Copy> {
  let content: unknown;
  try {
    const open = promisify<Uint8Array, { maxOutputLength: number }, Buffer>(gunzip);
    const text = await open(bytes, { maxOutputLength: own ? MAX_OWN_BYTES : MAX_OPEN_BYTES });
    if (!own && tooMany(text)) throw new Error('too_many');
    content = JSON.parse(text.toString('utf8'));
  } catch {
    throw new NutritionError(400, 'invalid_input');
  }
  const copy = backupCopySchema.safeParse(content);
  if (!copy.success) throw new NutritionError(400, 'invalid_input');
  return copy.data;
}
