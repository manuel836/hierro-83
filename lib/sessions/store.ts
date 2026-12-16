/**
 * Acceso a datos de sesiones y series — Hierro 83 (T3, F01).
 *
 * El cliente Supabase es inyectable (patrón T0/T1/T2): las
 * rutas pasan getSupabaseClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos
 * (user_id propio); el store nunca amplía lo que RLS permite.
 *
 * Reglas duras (en base de datos, no en pantalla):
 * - Una sola sesión activa por usuario: índice parcial
 *   `sessions_one_active_per_user` (status = 'active'). Aquí
 *   también se comprueba antes de insertar para devolver 409
 *   con código tipado en vez de un error de índice; una sesión
 *   pausada también bloquea una nueva, porque es una sesión
 *   en curso que se puede reanudar.
 * - Serie idempotente por `client_id`: un reintento con el
 *   mismo client_id devuelve la serie existente (`deduped`),
 *   nunca duplica.
 * - Peso 0 o reps 0 no se guardan: 400 con `fieldErrors`
 *   vinculado al campo (ver lib/validation/set.ts).
 * - El calentamiento nunca alimenta autofill, PRs ni volumen.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { recomputePrs } from '../prs/recompute';
import { getTemplateDetail } from '../templates/store';
import type { TemplateDetail } from '../templates/types';
import {
  setCreateSchema,
  type FinishInput,
  type PauseInput,
  type SessionCreateInput,
  type SetCreateInput,
} from '../validation/set';

/** Mínimo que el store necesita del cliente Supabase. */
export type SessionStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

export type SessionStatus = 'active' | 'paused' | 'completed' | 'abandoned';
export type SetSide = 'both' | 'left' | 'right';

export interface SessionRow {
  id?: string;
  client_id: string;
  user_id: string;
  template_id?: string | null;
  program_day_id?: string | null;
  started_at: string;
  ended_at?: string | null;
  status: SessionStatus;
  notes?: string;
  survey_pre?: Record<string, unknown>;
  survey_post?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface SetRow {
  id?: string;
  client_id: string;
  session_id: string;
  user_id: string;
  exercise_id: string;
  set_index: number;
  side: SetSide;
  weight_kg: number;
  reps: number;
  rir?: number | null;
  is_warmup: boolean;
  notes?: string;
  video_url?: string | null;
  is_pr?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SessionDetail extends SessionRow {
  sets: SetRow[];
  template?: TemplateDetail | null;
  /** Última serie efectiva por ejercicio (de la sesión anterior). */
  lastSets: Record<
    string,
    { weightKg: number; reps: number; rir: number | null }
  >;
  /**
   * Nota del coach para la siguiente sesión (T11): la
   * `next_session_note` de la última revisión del cliente.
   * null sin revisiones. Se muestra en S10.
   */
  coachNote?: string | null;
}

export interface BestSet {
  weightKg: number;
  reps: number;
  rir?: number | null;
}

export interface PerExerciseSummary {
  exerciseId: string;
  exerciseName?: string;
  bestSet: BestSet;
  previousBestSet: BestSet | null;
  /** Diferencia de peso vs la última vez, en kg; null sin historial. */
  deltaKg: number | null;
}

export interface SessionSummary {
  sessionId?: string;
  /** Series efectivas (sin calentamiento). */
  totalSets: number;
  /** Volumen efectivo en kg: suma de peso × reps, sin calentamiento. */
  totalVolumeKg: number;
  /** Duración en minutos entre started_at y ended_at. */
  durationMin: number | null;
  perExercise: PerExerciseSummary[];
}

/** Error con código HTTP, para que las rutas lo traduzcan a JSON. */
export class ApiError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string[]>;
  details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    fieldErrors?: Record<string, string[]>,
    details?: Record<string, unknown>,
  ) {
    super(code);
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.details = details;
  }
}

const SESSION_COLUMNS =
  'id,client_id,user_id,template_id,program_day_id,started_at,ended_at,status,notes,survey_pre,survey_post';
const SET_COLUMNS =
  'id,client_id,session_id,user_id,exercise_id,set_index,side,weight_kg,reps,rir,is_warmup,notes,is_pr';

/** De fila de BD (snake_case) a fila del store (camelCase). */
function toSetRow(row: Record<string, unknown>): SetRow {
  return {
    id: row.id as string | undefined,
    client_id: row.client_id as string,
    session_id: row.session_id as string,
    user_id: row.user_id as string,
    exercise_id: row.exercise_id as string,
    set_index: row.set_index as number,
    side: row.side as SetSide,
    weight_kg: Number(row.weight_kg),
    reps: row.reps as number,
    rir: (row.rir as number | null) ?? null,
    is_warmup: Boolean(row.is_warmup),
    notes: (row.notes as string) ?? '',
    video_url: (row.video_url as string | null) ?? null,
    is_pr: Boolean(row.is_pr),
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
  };
}

function toSessionRow(row: Record<string, unknown>): SessionRow {
  return {
    id: row.id as string | undefined,
    client_id: row.client_id as string,
    user_id: row.user_id as string,
    template_id: (row.template_id as string | null) ?? null,
    program_day_id: (row.program_day_id as string | null) ?? null,
    started_at: row.started_at as string,
    ended_at: (row.ended_at as string | null) ?? null,
    status: row.status as SessionStatus,
    notes: (row.notes as string) ?? '',
    survey_pre: (row.survey_pre as Record<string, unknown>) ?? {},
    survey_post: (row.survey_post as Record<string, unknown>) ?? {},
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
  };
}

/** Sesiones en curso del usuario (activa o pausada). */
async function listOpenSessions(
  client: SessionStoreClient,
  userId: string,
): Promise<SessionRow[]> {
  const { data, error } = await client
    .from('workout_sessions')
    .select(SESSION_COLUMNS)
    .eq('user_id', userId)
    .in('status', ['active', 'paused']);
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Record<string, unknown>[]).map(toSessionRow);
}

/** Series de una sesión, ordenadas por set_index. */
async function listSessionSets(
  client: SessionStoreClient,
  sessionId: string,
): Promise<SetRow[]> {
  const { data, error } = await client
    .from('sets')
    .select(SET_COLUMNS)
    .eq('session_id', sessionId)
    .order('set_index');
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Record<string, unknown>[]).map(toSetRow);
}

/**
 * Última sesión terminada antes que `session` (misma plantilla
 * si la tiene). null sin historial previo.
 */
async function findPreviousCompletedSession(
  client: SessionStoreClient,
  userId: string,
  session: SessionRow,
): Promise<SessionRow | null> {
  const { data, error } = await client
    .from('workout_sessions')
    .select('id,client_id,user_id,template_id,started_at,ended_at,status')
    .eq('user_id', userId)
    .eq('status', 'completed')
    .order('started_at', { ascending: false });
  if (error) throw new ApiError(500, 'server_error');
  const rows = ((data ?? []) as Record<string, unknown>[])
    .filter((row) => row.id !== session.id)
    .filter(
      (row) =>
        !session.template_id || row.template_id === session.template_id,
    )
    .sort((a, b) =>
      String(b.started_at).localeCompare(String(a.started_at)),
    );
  const row = rows[0];
  return row ? toSessionRow(row) : null;
}

/** Empieza una sesión. 409 si ya hay una en curso (activa o pausada). */
export async function startSession(
  client: SessionStoreClient,
  userId: string,
  input: SessionCreateInput,
): Promise<SessionRow> {
  const open = await listOpenSessions(client, userId);
  if (open.length > 0) {
    throw new ApiError(409, 'active_session_exists', undefined, {
      sessionId: open[0].id,
    });
  }
  const now = new Date().toISOString();
  const { data, error } = await client
    .from('workout_sessions')
    .insert({
      client_id: input.clientId,
      user_id: userId,
      template_id: input.templateId ?? null,
      status: 'active',
      started_at: now,
      notes: '',
      survey_pre: {},
      survey_post: {},
    })
    .select(SESSION_COLUMNS)
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return toSessionRow(data as Record<string, unknown>);
}

/** Una sesión propia con sus series y su plantilla; si no es suya, 404. */
export async function getSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
): Promise<SessionDetail> {
  const { data, error } = await client
    .from('workout_sessions')
    .select(SESSION_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .single();
  if (error || !data) throw new ApiError(404, 'session_not_found');
  const session = toSessionRow(data as Record<string, unknown>);
  const sets = await listSessionSets(client, session.id!);
  // T11: nota del coach para la siguiente sesión, de la última
  // revisión del cliente. Sin revisiones, null. Si la consulta
  // falla, la sesión se devuelve igual, sin nota.
  let coachNote: string | null = null;
  try {
    const { data: reviews } = await client
      .from('session_reviews')
      .select('next_session_note')
      .eq('client_id', userId)
      .order('created_at', { ascending: false })
      .limit(1);
    const note = ((reviews ?? []) as Record<string, unknown>[])[0]
      ?.next_session_note as string | undefined;
    coachNote = note && note.length > 0 ? note : null;
  } catch {
    coachNote = null;
  }
  let template: TemplateDetail | null = null;
  if (session.template_id) {
    try {
      template = await getTemplateDetail(client, userId, session.template_id);
    } catch {
      template = null;
    }
  }
  // Última serie efectiva por ejercicio, de la sesión anterior:
  // es lo que autocompleta la primera serie de cada ejercicio.
  const lastSets: SessionDetail['lastSets'] = {};
  const previous = await findPreviousCompletedSession(client, userId, session);
  if (previous) {
    const prevSets = await listSessionSets(client, previous.id!);
    const byExercise = new Map<string, SetRow>();
    for (const s of prevSets) {
      if (s.is_warmup) continue;
      const current = byExercise.get(s.exercise_id);
      if (
        !current ||
        (s.created_at ?? '') >= (current.created_at ?? '')
      ) {
        byExercise.set(s.exercise_id, s);
      }
    }
    for (const [exerciseId, s] of byExercise) {
      lastSets[exerciseId] = {
        weightKg: s.weight_kg,
        reps: s.reps,
        rir: s.rir ?? null,
      };
    }
  }
  return { ...session, sets, template, lastSets, coachNote };
}

/** Cuenta las series del usuario (todas sus sesiones). */
export async function countSets(
  client: SessionStoreClient,
  userId: string,
): Promise<number> {
  const { data, error } = await client
    .from('sets')
    .select('id')
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'server_error');
  return (data ?? []).length;
}

/**
 * Guarda una serie en una sesión activa propia.
 * Idempotente por client_id: un reintento devuelve la serie
 * existente con `deduped: true`, sin duplicar.
 */
export async function saveSet(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  input: SetCreateInput,
): Promise<{ set: SetRow; deduped: boolean }> {
  const parsed = setCreateSchema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError(400, 'invalid_input', parsed.error.flatten().fieldErrors);
  }
  const value = parsed.data;

  const session = await getSession(client, userId, sessionId);
  if (session.status !== 'active') {
    throw new ApiError(409, 'session_not_active');
  }

  const { data: existing } = await client
    .from('sets')
    .select(SET_COLUMNS)
    .eq('client_id', value.clientId);
  if (existing && existing.length > 0) {
    return {
      set: toSetRow(existing[0] as Record<string, unknown>),
      deduped: true,
    };
  }

  const { data, error } = await client
    .from('sets')
    .insert({
      client_id: value.clientId,
      session_id: sessionId,
      user_id: userId,
      exercise_id: value.exerciseId,
      set_index: value.setIndex,
      side: value.side,
      weight_kg: value.weightKg,
      reps: value.reps,
      rir: value.rir ?? null,
      is_warmup: value.isWarmup,
      notes: value.notes ?? '',
      is_pr: false,
    })
    .select(SET_COLUMNS)
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  const saved = toSetRow(data as Record<string, unknown>);
  // T4: una serie efectiva recalcula los PRs del ejercicio en
  // servidor (personal_records). El calentamiento nunca crea PR.
  if (!value.isWarmup) {
    try {
      await recomputePrs(client, userId, value.exerciseId);
    } catch {
      throw new ApiError(500, 'server_error');
    }
  }
  return { set: saved, deduped: false };
}

/**
 * Pausa o reanuda una sesión propia.
 * Pausar solo desde active; reanudar solo desde paused.
 */
export async function pauseSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
  input: PauseInput,
): Promise<SessionRow> {
  const session = await getSession(client, userId, id);
  const target: SessionStatus =
    input.action === 'pause' ? 'paused' : 'active';
  const allowedFrom: SessionStatus =
    input.action === 'pause' ? 'active' : 'paused';
  if (session.status !== allowedFrom) {
    throw new ApiError(409, 'invalid_session_transition');
  }
  const { data, error } = await client
    .from('workout_sessions')
    .update({ status: target, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .select(SESSION_COLUMNS)
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return toSessionRow(data as Record<string, unknown>);
}

/** Mejor serie efectiva de un grupo: más peso, desempate a más reps. */
function bestOf(sets: SetRow[]): BestSet | null {
  const effective = sets.filter((s) => !s.is_warmup);
  if (effective.length === 0) return null;
  const best = effective.reduce((a, b) =>
    b.weight_kg > a.weight_kg ||
    (b.weight_kg === a.weight_kg && b.reps > a.reps)
      ? b
      : a,
  );
  return { weightKg: best.weight_kg, reps: best.reps, rir: best.rir ?? null };
}

/**
 * Resumen de una sesión vs la anterior (puro, testeable).
 * `current` son las series de esta sesión; `previous`, las de
 * la última sesión terminada antes que esta. El calentamiento
 * no cuenta en volumen, totales ni mejores.
 */
export function summarizeSession(
  current: Array<Pick<SetRow, 'exercise_id' | 'weight_kg' | 'reps' | 'is_warmup'>>,
  previous: Array<Pick<SetRow, 'exercise_id' | 'weight_kg' | 'reps' | 'is_warmup'>>,
  exerciseNames: Map<string, string> = new Map(),
): SessionSummary {
  const effective = current.filter((s) => !s.is_warmup);
  const totalVolumeKg = effective.reduce(
    (sum, s) => sum + s.weight_kg * s.reps,
    0,
  );
  const byExercise = new Map<string, SetRow[]>();
  for (const s of effective) {
    const list = byExercise.get(s.exercise_id) ?? [];
    list.push(s as SetRow);
    byExercise.set(s.exercise_id, list);
  }
  const prevByExercise = new Map<string, SetRow[]>();
  for (const s of previous.filter((p) => !p.is_warmup)) {
    const list = prevByExercise.get(s.exercise_id) ?? [];
    list.push(s as SetRow);
    prevByExercise.set(s.exercise_id, list);
  }
  const perExercise: PerExerciseSummary[] = [...byExercise.entries()].map(
    ([exerciseId, sets]) => {
      const bestSet = bestOf(sets)!;
      const prev = bestOf(prevByExercise.get(exerciseId) ?? []);
      return {
        exerciseId,
        exerciseName: exerciseNames.get(exerciseId),
        bestSet,
        previousBestSet: prev,
        deltaKg: prev ? bestSet.weightKg - prev.weightKg : null,
      };
    },
  );
  return {
    totalSets: effective.length,
    totalVolumeKg,
    durationMin: null,
    perExercise,
  };
}

/**
 * Termina una sesión propia activa o pausada y devuelve el
 * resumen vs la última sesión terminada antes que esta.
 */
export async function finishSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
  input: FinishInput,
): Promise<{ session: SessionRow; summary: SessionSummary }> {
  const session = await getSession(client, userId, id);
  if (session.status === 'completed' || session.status === 'abandoned') {
    throw new ApiError(409, 'session_already_finished');
  }
  const endedAt = new Date().toISOString();
  const { data, error } = await client
    .from('workout_sessions')
    .update({
      status: 'completed',
      ended_at: endedAt,
      survey_post: input.surveyPost ?? {},
      updated_at: endedAt,
    })
    .eq('id', id)
    .eq('user_id', userId)
    .select(SESSION_COLUMNS)
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  const done = toSessionRow(data as Record<string, unknown>);

  // Última sesión terminada antes que esta (misma plantilla si la hay).
  const previous = await findPreviousCompletedSession(client, userId, done);
  let previousSets: SetRow[] = [];
  if (previous) {
    previousSets = await listSessionSets(client, previous.id!);
  }
  const names = new Map<string, string>();
  for (const s of [...session.sets, ...previousSets]) {
    names.set(s.exercise_id, s.exercise_id);
  }
  // Nombres legibles desde la plantilla, cuando la hay.
  if (done.template_id && session.template) {
    for (const ex of session.template.exercises) {
      names.set(ex.exercise_id, ex.exercise_name ?? ex.exercise_id);
    }
  }
  const summary = summarizeSession(session.sets, previousSets, names);
  const started = Date.parse(done.started_at);
  const ended = Date.parse(endedAt);
  summary.sessionId = done.id;
  summary.durationMin =
    Number.isFinite(started) && Number.isFinite(ended)
      ? Math.max(0, Math.round((ended - started) / 60000))
      : null;
  return { session: done, summary };
}

/**
 * Autofill: última serie efectiva (no calentamiento) de un
 * ejercicio para el usuario. null sin historial.
 */
export async function autofillFor(
  client: SessionStoreClient,
  userId: string,
  exerciseId: string,
): Promise<{ weightKg: number; reps: number; rir: number | null } | null> {
  const { data, error } = await client
    .from('sets')
    .select(SET_COLUMNS)
    .eq('user_id', userId)
    .eq('exercise_id', exerciseId)
    .eq('is_warmup', false)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new ApiError(500, 'server_error');
  const row = (data ?? [])[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const set = toSetRow(row);
  return { weightKg: set.weight_kg, reps: set.reps, rir: set.rir ?? null };
}
