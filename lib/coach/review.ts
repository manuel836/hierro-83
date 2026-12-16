/**
 * Revisión de sesión por el coach — Hierro 83 (T11, F07).
 *
 * El cliente Supabase es inyectable (patrón T0/T10): las
 * rutas pasan getSupabaseClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos
 * (`reviews coach writes` / `reviews client reads`); el store
 * además comprueba la relación activa antes de escribir, para
 * devolver 403 con código tipado.
 *
 * Reglas duras:
 * - Solo el coach activo revisa una sesión de su cliente.
 *   Sin relación activa → 403 `forbidden`; sesión inexistente
 *   o de otro cliente → 404 `not_found`, sin distinguir.
 * - La nota para la siguiente sesión vive en `session_reviews`
 *   (`next_session_note`); la última revisión del cliente es
 *   la que ve al empezar su siguiente sesión (S10, vía
 *   `getSession().coachNote` en lib/sessions/store.ts).
 */
import { ApiError } from '../sessions/store';
import { isActiveCoach, type CoachStoreClient } from './store';
import type { ReviewInput } from '../validation/coach';

type Row = Record<string, unknown>;

export interface SessionReview {
  id: string;
  sessionId: string;
  coachId: string;
  clientId: string;
  feedback: string;
  nextSessionNote: string;
  createdAt: string | null;
}

function toReview(row: Row): SessionReview {
  return {
    id: row.id as string,
    sessionId: row.session_id as string,
    coachId: row.coach_id as string,
    clientId: row.client_id as string,
    feedback: row.feedback as string,
    nextSessionNote: row.next_session_note as string,
    createdAt: (row.created_at as string | null) ?? null,
  };
}

/**
 * El coach activo deja feedback y nota para la siguiente
 * sesión en una sesión de su cliente. Devuelve la revisión.
 */
export async function reviewSession(
  client: CoachStoreClient,
  coachId: string,
  input: ReviewInput,
): Promise<SessionReview> {
  const { data: session, error: sessionError } = await client
    .from('workout_sessions')
    .select('id,user_id,status')
    .eq('id', input.sessionId)
    .single();
  if (sessionError || !session) throw new ApiError(404, 'not_found');
  const sessionRow = session as Row;
  const clientId = sessionRow.user_id as string;

  if (!(await isActiveCoach(client, coachId, clientId))) {
    throw new ApiError(403, 'forbidden');
  }

  const { data, error } = await client
    .from('session_reviews')
    .insert({
      session_id: input.sessionId,
      coach_id: coachId,
      client_id: clientId,
      feedback: input.feedback,
      next_session_note: input.nextSessionNote ?? '',
    })
    .select()
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return toReview(data as Row);
}

/** Última nota del coach para el cliente; null sin revisiones. */
export async function getNextSessionNote(
  client: CoachStoreClient,
  clientId: string,
): Promise<string | null> {
  const { data, error } = await client
    .from('session_reviews')
    .select('next_session_note')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new ApiError(500, 'server_error');
  const row = (data ?? [])[0] as Row | undefined;
  const note = row?.next_session_note as string | undefined;
  return note && note.length > 0 ? note : null;
}
