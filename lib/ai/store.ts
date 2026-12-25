/** Permiso para usar la IA y uso del día. Lo que se escribe nunca se guarda. */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';

/** Topes por persona y día; los mismos que `take_ai_use` (0010). */
export const AI_LIMITS = { food: 30, ticket: 8, case: 6, ask: 25 } as const;
export type AiTask = keyof typeof AI_LIMITS;
/** Cada ayuda y en qué tope cuenta: leer una etiqueta es otra forma de escribir la comida. */
export const AI_HELPS = { food: 'food', label: 'food', ticket: 'ticket', case: 'case', ask: 'ask' } as const satisfies Record<string, AiTask>;
export type AiHelp = keyof typeof AI_HELPS;

export async function hasAiAccess(client: DbClient, userId: string): Promise<boolean> {
  const { data, error } = await client.from('ai_access').select('user_id').eq('user_id', userId);
  if (error) throw new NutritionError(500, 'server_error');
  return ((data ?? []) as unknown[]).length > 0;
}

export async function setAiAccess(
  client: DbClient,
  userId: string,
  allowed: boolean,
): Promise<void> {
  const { error } = allowed
    ? await client
        .from('ai_access')
        .upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true })
    : await client.from('ai_access').delete().eq('user_id', userId);
  if (error) throw new NutritionError(500, 'server_error');
}

/** Aparta un uso y dice cuántos quedan hoy. Sin permiso o sin usos, lanza. */
export async function takeAiUse(client: DbClient, task: AiTask): Promise<number> {
  const { data, error } = await client.rpc('take_ai_use', { p_task: task });
  if (error?.code === 'PT403') throw new NutritionError(403, 'ai_not_allowed');
  if (error?.code === 'PT429') throw new NutritionError(429, 'ai_limit');
  if (error || typeof data !== 'number') throw new NutritionError(500, 'server_error');
  return data;
}
