/**
 * Check-ins estructurados — Hierro 83 (T11, F07).
 *
 * El cliente de datos es inyectable (patrón T0/T10). RLS en
 * la base de datos (`check_ins read own link` / `client
 * answers` / `coach creates`); el store además comprueba el
 * vínculo antes de leer o escribir, para devolver 403/404/409
 * con código tipado.
 *
 * Reglas duras:
 * - Un check-in vencido se marca `missed`, nunca cero: un día
 *   sin check-in no es un cero en ninguna media ni total.
 *   `completed` nunca vuelve a `missed`.
 * - Solo el coach activo crea check-ins para su cliente; solo
 *   el cliente responde el suyo, y solo mientras está
 *   `pending` (responder uno perdido → 409).
 * - Respuestas estructuradas: peso, sueño, energía, agujetas,
 *   estrés (1–5) y foto opcional (DESIGN.md, CheckInCard).
 */
import { ApiError } from '../sessions/store';
import { isActiveCoach, type CoachStoreClient } from './store';
import type {
  CheckInAnswerInput,
  CheckInAnswers,
  CheckInCreateInput,
} from '../validation/coach';

type Row = Record<string, unknown>;

export type CheckInStoreClient = CoachStoreClient;

export type CheckInStatus = 'pending' | 'completed' | 'missed';

export interface CheckIn {
  id: string;
  coachClientId: string;
  clientId: string;
  coachId: string;
  dueDate: string;
  answers: CheckInAnswers;
  photoPath: string | null;
  status: CheckInStatus;
}

export interface CheckInInput {
  dueDate: string;
  status: CheckInStatus;
}

/** Estado derivado: vencido y sin responder es perdido, nunca cero. */
export function checkInStatusFor(
  checkIn: CheckInInput,
  today: string,
): CheckInStatus {
  if (checkIn.status === 'completed') return 'completed';
  if (checkIn.status === 'missed') return 'missed';
  return checkIn.dueDate < today ? 'missed' : 'pending';
}

/** Fecha local de hoy (America/Mexico_City), `YYYY-MM-DD`. */
export function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
}

export function checkInStatusLabel(status: CheckInStatus): string {
  if (status === 'completed') return 'Completado';
  if (status === 'missed') return 'Perdido — no se cuenta como cero';
  return 'Pendiente';
}

function toCheckIn(row: Row): CheckIn {
  return {
    id: row.id as string,
    coachClientId: row.coach_client_id as string,
    clientId: row.client_id as string,
    coachId: row.coach_id as string,
    dueDate: row.due_date as string,
    answers: (row.answers as CheckInAnswers) ?? {},
    photoPath: (row.photo_path as string | null) ?? null,
    status: row.status as CheckInStatus,
  };
}

/** El coach activo crea un check-in para su cliente. 403 sin vínculo. */
export async function createCheckIn(
  client: CheckInStoreClient,
  coachId: string,
  clientId: string,
  input: Pick<CheckInCreateInput, 'dueDate'>,
): Promise<CheckIn> {
  const { data: link, error: linkError } = await client
    .from('coach_clients')
    .select('id')
    .eq('coach_id', coachId)
    .eq('client_id', clientId)
    .eq('status', 'active')
    .single();
  if (linkError || !link) throw new ApiError(403, 'forbidden');
  const { data, error } = await client
    .from('check_ins')
    .insert({
      coach_client_id: (link as Row).id as string,
      client_id: clientId,
      coach_id: coachId,
      due_date: input.dueDate,
      answers: {},
      status: 'pending',
    })
    .select()
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return toCheckIn(data as Row);
}

async function fetchCheckIn(
  client: CheckInStoreClient,
  checkInId: string,
): Promise<Row> {
  const { data, error } = await client
    .from('check_ins')
    .select(
      'id, coach_client_id, client_id, coach_id, due_date, answers, photo_path, status',
    )
    .eq('id', checkInId)
    .single();
  if (error || !data) throw new ApiError(404, 'not_found');
  return data as Row;
}

/** Un check-in, con su estado derivado; si venció, se persiste `missed`. */
export async function getCheckIn(
  client: CheckInStoreClient,
  viewerId: string,
  checkInId: string,
  today: string,
): Promise<CheckIn> {
  const row = await fetchCheckIn(client, checkInId);
  if (row.client_id !== viewerId && row.coach_id !== viewerId) {
    throw new ApiError(403, 'forbidden');
  }
  const derived = checkInStatusFor(
    { dueDate: row.due_date as string, status: row.status as CheckInStatus },
    today,
  );
  if (derived === 'missed' && row.status === 'pending') {
    await client
      .from('check_ins')
      .update({ status: 'missed' })
      .eq('id', checkInId);
    row.status = 'missed';
  }
  return toCheckIn(row);
}

/** Check-ins de un cliente, con estado derivado. Solo él o su coach activo. */
export async function listCheckInsForClient(
  client: CheckInStoreClient,
  viewerId: string,
  clientId: string,
  today: string,
): Promise<CheckIn[]> {
  if (viewerId !== clientId && !(await isActiveCoach(client, viewerId, clientId))) {
    throw new ApiError(403, 'forbidden');
  }
  const { data, error } = await client
    .from('check_ins')
    .select(
      'id, coach_client_id, client_id, coach_id, due_date, answers, photo_path, status',
    )
    .eq('client_id', clientId)
    .order('due_date', { ascending: true });
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Row[]).map((row) => {
    const derived = checkInStatusFor(
      { dueDate: row.due_date as string, status: row.status as CheckInStatus },
      today,
    );
    return toCheckIn({ ...row, status: derived });
  });
}

/**
 * El cliente responde su check-in: guarda las respuestas y lo
 * marca `completed`. Solo mientras está `pending`; responder
 * uno perdido → 409. Solo el propio cliente (403 para otros).
 */
export async function answerCheckIn(
  client: CheckInStoreClient,
  userId: string,
  checkInId: string,
  answers: CheckInAnswers,
  today: string = todayLocal(),
): Promise<CheckIn> {
  const row = await fetchCheckIn(client, checkInId);
  if (row.client_id !== userId) throw new ApiError(403, 'forbidden');
  const derived = checkInStatusFor(
    { dueDate: row.due_date as string, status: row.status as CheckInStatus },
    today,
  );
  if (derived !== 'pending') throw new ApiError(409, 'check_in_closed');
  const photoPath =
    answers.photoPath ?? (row.photo_path as string | null) ?? null;
  const { data, error } = await client
    .from('check_ins')
    .update({ answers, photo_path: photoPath, status: 'completed' })
    .eq('id', checkInId)
    .select()
    .single();
  // La base no deja contestarle a quien ya no es su coach (migración 0015).
  if (error?.code === '42501') throw new ApiError(409, 'check_in_closed');
  if (error || !data) throw new ApiError(500, 'server_error');
  return toCheckIn(data as Row);
}

export type { CheckInAnswerInput, CheckInCreateInput };
