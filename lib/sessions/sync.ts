/**
 * Igualar un entreno con lo que trae el teléfono (modo gimnasio). El
 * teléfono manda cómo debe quedar, no una lista de pasos: repetir la
 * petición, o reintentarla tras un corte a medias, no duplica ni falla.
 */
import type { DbClient } from '../db/client';
import { recomputePrs } from '../prs/recompute';
import type { SessionUpload, SetUpload } from './contract';
import {
  ApiError,
  getSession,
  saveSessionFeedback,
  type SessionDetail,
  type SessionStatus,
} from './store';

type Row = Record<string, unknown>;
type Start = NonNullable<SessionUpload['start']>;

interface Session {
  status: SessionStatus;
  startedAt: string;
}

/** Postgres: ya hay una fila con esa clave única. */
const DUPLICATE = '23505';

const isClosed = (status: SessionStatus) =>
  status === 'completed' || status === 'abandoned';

/** Sin datos de la persona en el registro: solo el código. */
function fail(error: { code?: string }): never {
  console.error('session_sync_failed', error.code);
  throw new ApiError(500, 'server_error');
}

/** El reloj del teléfono puede ir adelantado: nada queda en el futuro. */
const notFuture = (iso: string, now: number) =>
  new Date(Math.min(Date.parse(iso), now)).toISOString();

/** Entre el inicio del entreno y ahora. */
function endedAt(startedAt: string, at: string, now: number): string {
  const end = notFuture(at, now);
  // Se devuelve el texto de la base: trae microsegundos, y redondeado
  // quedaría antes que él.
  return Date.parse(end) > Date.parse(startedAt) ? end : startedAt;
}

async function findSession(
  client: DbClient,
  userId: string,
  id: string,
): Promise<Session | null> {
  const { data, error } = await client
    .from('workout_sessions')
    .select('status,started_at')
    .eq('id', id)
    .eq('user_id', userId);
  if (error) fail(error);
  const row = ((data ?? []) as Row[])[0];
  return row
    ? { status: row.status as SessionStatus, startedAt: String(row.started_at) }
    : null;
}

async function openSessionId(
  client: DbClient,
  userId: string,
  except: string,
): Promise<string | null> {
  const { data, error } = await client
    .from('workout_sessions')
    .select('id')
    .eq('user_id', userId)
    .in('status', ['active', 'paused']);
  if (error) fail(error);
  const other = ((data ?? []) as Row[]).find((row) => row.id !== except);
  return (other?.id as string | undefined) ?? null;
}

const alreadyOpen = (sessionId: string) =>
  new ApiError(409, 'active_session_exists', undefined, { sessionId });

/** ¿La rutina sigue existiendo y es suya? Si no, el entreno va sin ella. */
async function ownTemplate(
  client: DbClient,
  userId: string,
  id: string | null,
): Promise<string | null> {
  if (!id) return null;
  const { data, error } = await client
    .from('workout_templates')
    .select('id')
    .eq('id', id)
    .eq('user_id', userId);
  if (error) fail(error);
  return (data ?? []).length > 0 ? id : null;
}

async function ownDay(
  client: DbClient,
  userId: string,
  id: string | null,
): Promise<string | null> {
  if (!id) return null;
  const { data, error } = await client
    .from('program_days')
    .select('program_id')
    .eq('id', id);
  if (error) fail(error);
  const day = ((data ?? []) as Row[])[0];
  if (!day) return null;
  // Un coach también ve los programas que escribió para otros.
  const { data: programs, error: programError } = await client
    .from('programs')
    .select('id')
    .eq('id', day.program_id as string)
    .eq('user_id', userId);
  if (programError) fail(programError);
  return (programs ?? []).length > 0 ? id : null;
}

/** Crea el entreno que se empezó sin señal, ya en su estado final. */
async function createSession(
  client: DbClient,
  userId: string,
  id: string,
  start: Start,
  status: SessionUpload['status'],
  now: number,
): Promise<Session> {
  const to = status?.to ?? 'active';
  if (!isClosed(to)) {
    const other = await openSessionId(client, userId, id);
    if (other) throw alreadyOpen(other);
  }
  const startedAt = notFuture(start.startedAt, now);
  const { error } = await client.from('workout_sessions').insert({
    id,
    client_id: id,
    user_id: userId,
    template_id: await ownTemplate(client, userId, start.templateId),
    program_day_id: await ownDay(client, userId, start.programDayId),
    status: to,
    started_at: startedAt,
    ended_at: status && isClosed(to) ? endedAt(startedAt, status.at, now) : null,
    notes: start.notes ?? '',
    survey_pre: {},
    survey_post: {},
  });
  if (!error) return { status: to, startedAt };
  if (error.code !== DUPLICATE) fail(error);
  // Otra petición ganó la carrera: se sigue con lo que ella creó.
  const created = await findSession(client, userId, id);
  if (created) return created;
  // Si no, chocó con «una sola sesión activa».
  const other = await openSessionId(client, userId, id);
  if (other) throw alreadyOpen(other);
  return fail(error);
}

/** Cuáles de estos ejercicios existen (y el usuario puede ver). */
async function existingExercises(
  client: DbClient,
  ids: string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await client
      .from('exercises')
      .select('id')
      .in('id', ids.slice(i, i + 150));
    if (error) fail(error);
    for (const row of (data ?? []) as Row[]) found.add(row.id as string);
  }
  return found;
}

async function planExerciseIds(
  client: DbClient,
  sessionId: string,
): Promise<string[]> {
  const { data, error } = await client
    .from('session_exercises')
    .select('exercise_id')
    .eq('session_id', sessionId);
  if (error) fail(error);
  return ((data ?? []) as Row[]).map((row) => row.exercise_id as string);
}

/** Copia los ejercicios que mandó el teléfono, si aún no hay ninguno. */
async function insertPlan(
  client: DbClient,
  sessionId: string,
  exercises: Start['exercises'],
): Promise<void> {
  if (exercises.length === 0) return;
  if ((await planExerciseIds(client, sessionId)).length > 0) return;
  const found = await existingExercises(
    client,
    exercises.map((e) => e.exercise_id),
  );
  const rows = [...new Map(exercises.map((e) => [e.exercise_id, e])).values()]
    .filter((e) => found.has(e.exercise_id))
    // Todas con las mismas claves (insert múltiple de PostgREST).
    .map((e) => ({
      session_id: sessionId,
      exercise_id: e.exercise_id,
      position: e.position,
      superset: e.superset ?? null,
      target_sets: e.target_sets ?? null,
      target_rep_min: e.target_rep_min ?? null,
      target_rep_max: e.target_rep_max ?? null,
      target_rir: e.target_rir ?? null,
      target_rest_s: e.target_rest_s ?? null,
      notes: e.notes ?? '',
      planned_sets: e.planned_sets ?? [],
    }));
  if (rows.length === 0) return;
  // Dos peticiones a la vez no chocan: la segunda no hace nada.
  const { error } = await client.from('session_exercises').upsert(rows, {
    onConflict: 'session_id,exercise_id',
    ignoreDuplicates: true,
  });
  if (error) fail(error);
}

/**
 * Borra y guarda las series. Devuelve los ejercicios cuyos récords hay
 * que rehacer.
 */
async function applySets(
  client: DbClient,
  userId: string,
  sessionId: string,
  sets: SetUpload[],
  removed: string[],
  now: number,
): Promise<Set<string>> {
  const touched = new Set<string>();
  const gone = new Set(removed);
  // La misma serie dos veces en un upsert es un error: gana la última.
  const wanted = [...new Map(sets.map((s) => [s.clientId, s])).values()].filter(
    (s) => !gone.has(s.clientId),
  );
  const ids = [...gone, ...wanted.map((s) => s.clientId)];
  if (ids.length === 0) return touched;

  const existing = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await client
      .from('sets')
      .select('client_id,session_id,exercise_id,is_warmup,created_at,updated_at')
      .in('client_id', ids.slice(i, i + 150));
    if (error) fail(error);
    for (const row of (data ?? []) as Row[]) {
      existing.set(row.client_id as string, row);
    }
  }
  const touch = (row: Row) => {
    if (!row.is_warmup) touched.add(row.exercise_id as string);
  };

  if (gone.size > 0) {
    const { error } = await client
      .from('sets')
      .delete()
      .eq('session_id', sessionId)
      .eq('user_id', userId)
      .in('client_id', [...gone]);
    if (error) fail(error);
    let unknown = false;
    for (const clientId of gone) {
      const row = existing.get(clientId);
      if (!row) unknown = true;
      else if (row.session_id === sessionId) touch(row);
    }
    // Quizá se borró en un intento que se cortó antes de rehacer los
    // récords, y ya no se sabe de qué ejercicio era: se rehacen todos.
    if (unknown) {
      for (const id of await planExerciseIds(client, sessionId)) touched.add(id);
    }
  }

  const rows = wanted.flatMap((set) => {
    const before = existing.get(set.clientId);
    if (
      before &&
      (before.session_id !== sessionId ||
        Date.parse(String(before.updated_at)) > Date.parse(set.updatedAt))
    ) {
      return [];
    }
    if (before) touch(before);
    if (!set.isWarmup) touched.add(set.exerciseId);
    return [
      {
        client_id: set.clientId,
        session_id: sessionId,
        user_id: userId,
        exercise_id: set.exerciseId,
        set_index: set.setIndex,
        side: set.side,
        weight_kg: set.weightKg,
        reps: set.reps,
        rir: set.rir,
        is_warmup: set.isWarmup,
        set_type: set.setType,
        notes: set.notes,
        created_at: before
          ? String(before.created_at)
          : notFuture(set.createdAt, now),
        updated_at: notFuture(set.updatedAt, now),
      },
    ];
  });
  if (rows.length === 0) return touched;

  // Una serie no se omite en silencio: el teléfono la conserva y avisa.
  const exerciseIds = [...new Set(rows.map((row) => row.exercise_id))];
  const found = await existingExercises(client, exerciseIds);
  const missing = exerciseIds.filter((id) => !found.has(id));
  if (missing.length > 0) {
    throw new ApiError(409, 'exercise_missing', undefined, {
      exerciseIds: missing,
    });
  }
  const { error } = await client
    .from('sets')
    .upsert(rows, { onConflict: 'client_id' });
  if (error) fail(error);
  return touched;
}

async function changeStatus(
  client: DbClient,
  userId: string,
  id: string,
  session: Session,
  status: NonNullable<SessionUpload['status']>,
  now: number,
): Promise<SessionStatus> {
  if (isClosed(session.status) || status.to === session.status) {
    return session.status;
  }
  const { error } = await client
    .from('workout_sessions')
    .update({
      status: status.to,
      ...(isClosed(status.to)
        ? { ended_at: endedAt(session.startedAt, status.at, now) }
        : {}),
      updated_at: new Date(now).toISOString(),
    })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) {
    // Reanudar con otro entreno activo lo impide la base.
    const other =
      error.code === DUPLICATE ? await openSessionId(client, userId, id) : null;
    if (other) throw alreadyOpen(other);
    fail(error);
  }
  return status.to;
}

/** Deja el entreno como lo tiene el teléfono y lo devuelve completo. */
export async function syncSession(
  client: DbClient,
  userId: string,
  id: string,
  input: SessionUpload,
): Promise<SessionDetail> {
  const now = Date.now();
  let session = await findSession(client, userId, id);
  // Recién creado como descartado, sus series sí se guardan.
  const wasDiscarded = session?.status === 'abandoned';
  if (!session) {
    if (!input.start) throw new ApiError(404, 'session_not_found');
    session = await createSession(
      client,
      userId,
      id,
      input.start,
      input.status,
      now,
    );
  }
  if (input.start) await insertPlan(client, id, input.start.exercises);

  const touched = wasDiscarded
    ? new Set<string>()
    : await applySets(client, userId, id, input.sets, input.removed, now);

  const status = input.status
    ? await changeStatus(client, userId, id, session, input.status, now)
    : session.status;

  // Al descartar dejan de contar todas sus series, no solo las de hoy.
  if (status === 'abandoned') {
    const { data, error } = await client
      .from('sets')
      .select('exercise_id')
      .eq('session_id', id)
      .eq('user_id', userId);
    if (error) fail(error);
    for (const row of (data ?? []) as Row[]) {
      touched.add(row.exercise_id as string);
    }
  }
  for (const exerciseId of touched) {
    try {
      await recomputePrs(client, userId, exerciseId);
    } catch (error) {
      // Las series ya están guardadas; el récord se rehace con la siguiente.
      console.error('recompute_prs_failed', error);
    }
  }

  if (input.feedback && status === 'completed') {
    await saveSessionFeedback(client, userId, id, input.feedback);
  }
  return getSession(client, userId, id);
}
