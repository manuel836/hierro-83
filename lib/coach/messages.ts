/**
 * Mensajes entre el coach y quien entrena. La base (`messages read/send own
 * link`) solo deja a las dos partes, y enviar solo con el vínculo activo. Quien
 * llama resuelve antes el vínculo, y el `sender_id` sale de la sesión.
 */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import type { Message } from './types';

type Row = Record<string, unknown>;

const SHOWN = 50;
const COLUMNS = 'id,sender_id,body,created_at';

const toMessage = (row: Row, userId: string): Message => ({
  id: String(row.id),
  mine: row.sender_id === userId,
  body: String(row.body),
  at: new Date(String(row.created_at)).toISOString(),
});

/** Los 50 más nuevos, en orden cronológico. */
export async function listLinkMessages(db: DbClient, userId: string, linkId: string): Promise<Message[]> {
  const { data, error } = await db
    .from('coach_messages')
    .select(COLUMNS)
    .eq('coach_client_id', linkId)
    .order('created_at', { ascending: false })
    .limit(SHOWN);
  if (error) throw new NutritionError(500, 'server_error');
  return ((data ?? []) as Row[]).map((row) => toMessage(row, userId)).reverse();
}

export async function sendMessage(
  db: DbClient,
  userId: string,
  linkId: string,
  { id, body }: { id: string; body: string },
): Promise<Message> {
  const { data, error } = await db
    .from('coach_messages')
    .insert({ id, coach_client_id: linkId, sender_id: userId, body })
    .select(COLUMNS)
    .single();
  if (error?.code === '23505') {
    // Ya había llegado y se perdió la respuesta.
    const { data: sent } = await db.from('coach_messages').select(COLUMNS).eq('id', id).eq('sender_id', userId);
    const [row] = (sent ?? []) as unknown as Row[];
    if (row) return toMessage(row, userId);
  }
  // 42501: la conexión terminó mientras escribía.
  if (error?.code === '42501') throw new NutritionError(403, 'forbidden');
  if (error || !data) throw new NutritionError(500, 'server_error');
  return toMessage(data as unknown as Row, userId);
}
