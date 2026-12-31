/** Aparta una petición en la base antes de hacerla. */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import type { RequestKind } from './kinds';

/**
 * Al llegar al tope, 429 `too_many`. Si la base no puede contar (falta la
 * migración, por ejemplo), se deja pasar y se anota: el tope protege, no estorba.
 */
export async function takeRequest(client: Pick<DbClient, 'rpc'>, kind: RequestKind): Promise<void> {
  let code: string | undefined;
  try {
    const { error } = await client.rpc('take_request', { p_kind: kind });
    if (!error) return;
    code = error.code;
  } catch {
    code = 'sin_respuesta';
  }
  if (code === 'PT429') throw new NutritionError(429, 'too_many');
  console.error('limits: no se pudo contar', kind, code);
}
