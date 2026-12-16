/**
 * Mensajería coach↔cliente — Hierro 83 (T11, F07).
 *
 * El cliente Supabase es inyectable (patrón T0/T10). RLS en
 * la base de datos (`messages read/send own link`) solo deja
 * leer y enviar a las dos partes de la relación; el store
 * además resuelve el vínculo antes de leer o escribir, para
 * devolver 403 con código tipado.
 *
 * Reglas duras:
 * - Solo coach y cliente de una relación `coach_clients`
 *   activa pueden enviarse mensajes. Un tercero → 403
 *   `forbidden`, sin distinguir "sin relación" de "sin acceso".
 * - El `sender_id` lo pone el servidor desde la sesión,
 *   nunca viene del body.
 */
import { ApiError } from '../sessions/store';
import type { CoachStoreClient } from './store';

type Row = Record<string, unknown>;

export interface CoachMessage {
  id: string;
  senderId: string;
  body: string;
  createdAt: string | null;
}

function toMessage(row: Row): CoachMessage {
  return {
    id: row.id as string,
    senderId: row.sender_id as string,
    body: row.body as string,
    createdAt: (row.created_at as string | null) ?? null,
  };
}

/**
 * Vínculo activo entre dos usuarios, en cualquier sentido:
 * `userId` es el coach y `otherId` el cliente, o al revés.
 * null sin vínculo activo.
 */
export async function resolveLink(
  client: CoachStoreClient,
  userId: string,
  otherId: string,
): Promise<{ id: string; coachId: string; clientId: string } | null> {
  const { data, error } = await client
    .from('coach_clients')
    .select('id, coach_id, client_id')
    .eq('status', 'active');
  if (error) throw new ApiError(500, 'server_error');
  const row = ((data ?? []) as Row[]).find(
    (r) =>
      (r.coach_id === userId && r.client_id === otherId) ||
      (r.coach_id === otherId && r.client_id === userId),
  );
  if (!row) return null;
  return {
    id: row.id as string,
    coachId: row.coach_id as string,
    clientId: row.client_id as string,
  };
}

/** Envía un mensaje dentro de una relación activa. 403 si no la hay. */
export async function sendMessage(
  client: CoachStoreClient,
  senderId: string,
  otherId: string,
  body: string,
): Promise<CoachMessage> {
  const link = await resolveLink(client, senderId, otherId);
  if (!link) throw new ApiError(403, 'forbidden');
  const { data, error } = await client
    .from('coach_messages')
    .insert({
      coach_client_id: link.id,
      sender_id: senderId,
      body,
    })
    .select()
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return toMessage(data as Row);
}

/** Mensajes de una relación activa, en orden cronológico. 403 si no la hay. */
export async function listMessages(
  client: CoachStoreClient,
  userId: string,
  otherId: string,
): Promise<CoachMessage[]> {
  const link = await resolveLink(client, userId, otherId);
  if (!link) throw new ApiError(403, 'forbidden');
  const { data, error } = await client
    .from('coach_messages')
    .select('id, sender_id, body, created_at')
    .eq('coach_client_id', link.id)
    .order('created_at', { ascending: true });
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Row[]).map(toMessage);
}
