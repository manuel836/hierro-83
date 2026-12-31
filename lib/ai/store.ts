/** Permiso para usar la IA y uso del día. Lo que se escribe nunca se guarda. */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';

/** Topes por persona y día; los mismos que `take_ai_use` (0010). */
export const AI_LIMITS = { food: 30, ticket: 8, case: 6, ask: 25 } as const;
export type AiTask = keyof typeof AI_LIMITS;
/**
 * Cada ayuda y en qué tope cuenta: una foto o una etiqueta son otra forma de escribir la comida, y lo
 * del video de técnica cuenta como una duda. Buscar precios en internet cuenta como una foto de precios.
 */
export const AI_HELPS = { food: 'food', plate: 'food', label: 'food', ticket: 'ticket', case: 'case', ask: 'ask', disc: 'ask', set: 'ask', explain: 'ask', prices: 'ticket' } as const satisfies Record<string, AiTask>;
export type AiHelp = keyof typeof AI_HELPS;

/** El aviso que se enseña hoy. Va con cada permiso: una pestaña vieja enseña otro y no cuenta. */
export const AI_NOTICE = 'google-menu';
/**
 * Desde ese momento el aviso menciona los platillos, ingredientes y tiendas que pueden ir a Google. Quien aceptó antes aceptó otra cosa y se
 * le vuelve a preguntar. Si cambia a quién se manda o qué, mueve esta fecha y cambia `AI_NOTICE`.
 */
const NOTICE_SINCE = Date.parse('2026-12-31T20:26:00Z');

export interface AiAccess {
  /** Aceptó el aviso de hoy. */
  allowed: boolean;
  /** Dijo en su última rutina que tiene menos de 18: Google no permite que use la IA. */
  minor: boolean;
}

export async function getAiAccess(client: DbClient, userId: string): Promise<AiAccess> {
  const [access, programs] = await Promise.all([
    client.from('ai_access').select('allowed_at').eq('user_id', userId),
    client
      .from('programs')
      .select('config')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);
  if (access.error || programs.error) throw new NutritionError(500, 'server_error');
  const accepted = (access.data ?? []) as { allowed_at: string }[];
  const ages = ((programs.data ?? []) as { config: { planner?: { age?: string } } | null }[]).flatMap(
    ({ config }) => config?.planner?.age ?? [],
  );
  const minor = ages[0] === 'under-18';
  return {
    allowed: !minor && accepted.some((row) => Date.parse(row.allowed_at) >= NOTICE_SINCE),
    minor,
  };
}

export async function setAiAccess(
  client: DbClient,
  userId: string,
  allowed: boolean,
): Promise<void> {
  // Un permiso no se corrige: se quita y se da otra vez, con la fecha de hoy.
  const { error } = await client.from('ai_access').delete().eq('user_id', userId);
  if (error) throw new NutritionError(500, 'server_error');
  if (!allowed) return;
  const { error: failed } = await client
    .from('ai_access')
    .upsert(
      { user_id: userId, allowed_at: new Date().toISOString() },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  if (failed) throw new NutritionError(500, 'server_error');
}

/** Aparta un uso y dice cuántos quedan hoy. Sin permiso o sin usos, lanza. */
export async function takeAiUse(client: DbClient, task: AiTask): Promise<number> {
  const { data, error } = await client.rpc('take_ai_use', { p_task: task });
  if (error?.code === 'PT403') throw new NutritionError(403, 'ai_not_allowed');
  if (error?.code === 'PT429') throw new NutritionError(429, 'ai_limit');
  if (error || typeof data !== 'number') throw new NutritionError(500, 'server_error');
  return data;
}
