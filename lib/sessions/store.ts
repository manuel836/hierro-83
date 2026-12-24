/**
 * Acceso a datos de sesiones y series — Hierro 83 (T3, F01).
 *
 * El cliente de datos es inyectable (patrón T0/T1/T2): las
 * rutas pasan getServerClient(); los tests pasan un cliente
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
import type { PlannedSet } from '../programs/types';
import type { DbClient } from '../db/client';
import type { SessionFeedback } from '../planner/types';
import { recomputePrs } from '../prs/recompute';
import { getTemplateDetail } from '../templates/store';
import type { TemplateDetail } from '../templates/types';
import {
  setCreateSchema,
  type FinishInput,
  setUpdateSchema,
  type PauseInput,
  type SessionCreateInput,
  type SetCreateInput,
  type SetUpdateInput,
} from '../validation/set';
import {
  copyTemplateExercises,
  describeExercises,
  listSessionExerciseRows,
  listTemplateExerciseRows,
  type SessionExerciseRow,
} from './exercises';

export type { SessionExerciseRow } from './exercises';

/** Mínimo que el store necesita del cliente de datos. */
export type SessionStoreClient = DbClient;

export type SessionStatus = 'active' | 'paused' | 'completed' | 'abandoned';
export type SetSide = 'both' | 'left' | 'right';
export type SetType = 'normal' | 'drop' | 'failure';

export interface PreviousSet {
  weightKg: number;
  reps: number;
  rir: number | null;
  side: SetSide;
  setType: SetType;
}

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
  set_type?: SetType;
  notes?: string;
  video_url?: string | null;
  is_pr?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SessionDetail extends SessionRow {
  /** Nombre del día, si viene de un programa. */
  programDayTitle?: string | null;
  sets: SetRow[];
  template?: TemplateDetail | null;
  exercises: SessionExerciseRow[];
  /**
   * Series efectivas por ejercicio en la última sesión terminada
   * que lo incluye, sea cual sea la plantilla.
   */
  previous: Record<string, PreviousSet[]>;
  /** Última serie efectiva por ejercicio (de `previous`). */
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
  'id,client_id,session_id,user_id,exercise_id,set_index,side,weight_kg,reps,rir,is_warmup,set_type,notes,is_pr,created_at,deleted_at';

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
    set_type: (row.set_type as SetType) ?? 'normal',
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
  return ((data ?? []) as Record<string, unknown>[])
    .filter((row) => !row.deleted_at)
    .map(toSetRow)
    .sort(bySetOrder);
}

function bySetOrder(a: SetRow, b: SetRow): number {
  return (
    a.set_index - b.set_index ||
    (a.created_at ?? '').localeCompare(b.created_at ?? '')
  );
}

/** Series efectivas de la última sesión terminada, por ejercicio. */
async function listPreviousSets(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  exerciseIds: string[],
): Promise<Map<string, SetRow[]>> {
  const found = new Map<string, SetRow[]>();
  if (exerciseIds.length === 0) return found;
  const { data, error } = await client
    .from('workout_sessions')
    .select('id,started_at')
    .eq('user_id', userId)
    .eq('status', 'completed')
    .order('started_at', { ascending: false });
  if (error) throw new ApiError(500, 'server_error');
  const startedAt = new Map(
    ((data ?? []) as Record<string, unknown>[])
      .filter((row) => row.id !== sessionId)
      .map((row) => [row.id as string, String(row.started_at)]),
  );
  const doneBy = new Map<string, SetRow[]>();
  await Promise.all(
    exerciseIds.map(async (exerciseId) => {
      const { data: rows, error: setsError } = await client
        .from('sets')
        .select(SET_COLUMNS)
        .eq('user_id', userId)
        .eq('exercise_id', exerciseId)
        .eq('is_warmup', false)
        .order('created_at', { ascending: false })
        .limit(200);
      if (setsError) throw new ApiError(500, 'server_error');
      const done = ((rows ?? []) as Record<string, unknown>[])
        .filter((row) => !row.deleted_at)
        .map(toSetRow)
        .filter((set) => startedAt.has(set.session_id));
      if (done.length > 0) doneBy.set(exerciseId, done);
    }),
  );
  // Las 3 últimas de cada ejercicio: una descarga no es referencia para
  // progresar, porque ahí se pidió hacer menos.
  const recent = new Map(
    [...doneBy].map(([exerciseId, done]) => [
      exerciseId,
      [...new Set(done.map((set) => set.session_id))]
        .sort((x, y) => startedAt.get(y)!.localeCompare(startedAt.get(x)!))
        .slice(0, 3),
    ]),
  );
  const ids = [...new Set([...recent.values()].flat())];
  if (ids.length === 0) return found;
  const { data: plans, error: plansError } = await client
    .from('session_exercises')
    .select('session_id,exercise_id,planned_sets')
    .in('session_id', ids);
  if (plansError) throw new ApiError(500, 'server_error');
  const deloads = new Set(
    ((plans ?? []) as Record<string, unknown>[])
      .filter((row) =>
        ((row.planned_sets ?? []) as PlannedSet[]).some((set) => set.deload),
      )
      .map((row) => `${row.session_id}:${row.exercise_id}`),
  );
  for (const [exerciseId, sessions] of recent) {
    const latest =
      sessions.find((id) => !deloads.has(`${id}:${exerciseId}`)) ?? sessions[0];
    found.set(
      exerciseId,
      doneBy
        .get(exerciseId)!
        .filter((set) => set.session_id === latest)
        .sort(bySetOrder),
    );
  }
  return found;
}

/** La fila de una sesión propia; si no es suya, 404. */
async function loadSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
): Promise<SessionRow> {
  const { data, error } = await client
    .from('workout_sessions')
    .select(SESSION_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .single();
  if (error || !data) throw new ApiError(404, 'session_not_found');
  return toSessionRow(data as Record<string, unknown>);
}

/**
 * ¿Sin filas significa «usar la plantilla»? No si el usuario quitó
 * todos los ejercicios: se anota en survey_pre para que no reaparezcan.
 */
function usesTemplatePlan(session: SessionRow): boolean {
  return Boolean(session.template_id) && !session.survey_pre?.sin_ejercicios;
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
  const session = toSessionRow(data as Record<string, unknown>);
  if (input.templateId) {
    try {
      await copyTemplateExercises(client, session.id!, input.templateId);
    } catch {
      await client
        .from('workout_sessions')
        .delete()
        .eq('id', session.id!)
        .eq('user_id', userId);
      throw new ApiError(500, 'server_error');
    }
  }
  return session;
}

/** Una sesión propia con sus series y su plantilla; si no es suya, 404. */
export async function getSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
): Promise<SessionDetail> {
  const session = await loadSession(client, userId, id);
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
  let plan = await listSessionExerciseRows(client, session.id!);
  if (plan.length === 0 && usesTemplatePlan(session)) {
    plan = await listTemplateExerciseRows(client, session.template_id!);
  }
  // Una serie nunca queda oculta porque su ejercicio no esté en la lista.
  const planned = new Set(plan.map((r) => r.exercise_id));
  for (const set of sets) {
    if (planned.has(set.exercise_id)) continue;
    planned.add(set.exercise_id);
    plan.push({
      exercise_id: set.exercise_id,
      position: plan.length ? plan[plan.length - 1].position + 1 : 0,
    });
  }
  const exercises = await describeExercises(client, plan);
  const previousSets = await listPreviousSets(client, userId, session.id!, [
    ...planned,
  ]);
  // La última serie de la vez anterior autocompleta la primera.
  const previous: SessionDetail['previous'] = {};
  const lastSets: SessionDetail['lastSets'] = {};
  for (const [exerciseId, list] of previousSets) {
    previous[exerciseId] = list.map((s) => ({
      weightKg: s.weight_kg,
      reps: s.reps,
      rir: s.rir ?? null,
      side: s.side,
      setType: s.set_type ?? 'normal',
    }));
    const last = previous[exerciseId][list.length - 1];
    lastSets[exerciseId] = {
      weightKg: last.weightKg,
      reps: last.reps,
      rir: last.rir,
    };
  }
  let programDayTitle: string | null = null;
  if (session.program_day_id) {
    // Solo es el nombre: si falla, la pantalla usa uno genérico.
    const { data } = await client
      .from('program_days')
      .select('title')
      .eq('id', session.program_day_id);
    programDayTitle = ((data ?? []) as { title?: string }[])[0]?.title || null;
  }
  return {
    ...session,
    sets,
    template,
    exercises,
    previous,
    lastSets,
    coachNote,
    programDayTitle,
  };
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

  const session = await loadSession(client, userId, sessionId);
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
      set_type: value.setType,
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
    } catch (error) {
      // La serie ya está guardada: un 500 haría repetirla. El récord se
      // rehace con la siguiente serie.
      console.error('recompute_prs_failed', error);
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
  const session = await loadSession(client, userId, id);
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
 * la última vez de cada ejercicio. El calentamiento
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
 * resumen vs la última vez de cada ejercicio.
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

  const previousSets = Object.entries(session.previous).flatMap(
    ([exerciseId, list]) =>
      list.map((p) => ({
        exercise_id: exerciseId,
        weight_kg: p.weightKg,
        reps: p.reps,
        is_warmup: false,
      })),
  );
  const names = new Map<string, string>(
    session.exercises.map((ex) => [
      ex.exercise_id,
      ex.exercise_name ?? ex.exercise_id,
    ]),
  );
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

/** Sesión propia en curso (activa o pausada). */
async function loadOpenSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
): Promise<SessionRow> {
  const session = await loadSession(client, userId, id);
  if (session.status !== 'active' && session.status !== 'paused') {
    throw new ApiError(409, 'session_finished');
  }
  return session;
}

/** Filas de la sesión; en una sesión antigua copia antes la plantilla. */
async function ensureSessionExercises(
  client: SessionStoreClient,
  session: SessionRow,
): Promise<SessionExerciseRow[]> {
  const rows = await listSessionExerciseRows(client, session.id!);
  if (rows.length > 0 || !usesTemplatePlan(session)) return rows;
  await copyTemplateExercises(client, session.id!, session.template_id!);
  return listSessionExerciseRows(client, session.id!);
}

async function assertExerciseExists(
  client: SessionStoreClient,
  exerciseId: string,
): Promise<void> {
  const { data, error } = await client
    .from('exercises')
    .select('id')
    .eq('id', exerciseId);
  if (error) throw new ApiError(500, 'server_error');
  if ((data ?? []).length === 0) {
    throw new ApiError(404, 'exercise_not_found');
  }
}

/** Fila de un ejercicio que se puede quitar o cambiar (sin series). */
async function loadEditableExercise(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  exerciseId: string,
): Promise<{ session: SessionRow; rows: SessionExerciseRow[] }> {
  const session = await loadOpenSession(client, userId, sessionId);
  const rows = await ensureSessionExercises(client, session);
  if (!rows.some((r) => r.exercise_id === exerciseId)) {
    throw new ApiError(404, 'exercise_not_in_session');
  }
  const sets = await listSessionSets(client, sessionId);
  if (sets.some((s) => s.exercise_id === exerciseId)) {
    throw new ApiError(409, 'has_sets');
  }
  return { session, rows };
}

/** Añade un ejercicio al final de la sesión. */
export async function addSessionExercise(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  exerciseId: string,
): Promise<SessionExerciseRow> {
  const session = await loadOpenSession(client, userId, sessionId);
  const rows = await ensureSessionExercises(client, session);
  if (rows.some((r) => r.exercise_id === exerciseId)) {
    throw new ApiError(409, 'already_added');
  }
  await assertExerciseExists(client, exerciseId);
  const row = {
    session_id: sessionId,
    exercise_id: exerciseId,
    position: rows.reduce((max, r) => Math.max(max, r.position + 1), 0),
  };
  const { error } = await client.from('session_exercises').insert(row);
  if (error) throw new ApiError(500, 'server_error');
  return row;
}

export async function removeSessionExercise(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  exerciseId: string,
): Promise<void> {
  const { session, rows } = await loadEditableExercise(
    client,
    userId,
    sessionId,
    exerciseId,
  );
  if (rows.length === 1 && session.template_id) {
    const { error } = await client
      .from('workout_sessions')
      .update({
        survey_pre: { ...session.survey_pre, sin_ejercicios: true },
        updated_at: new Date().toISOString(),
      })
      .eq('id', sessionId)
      .eq('user_id', userId);
    if (error) throw new ApiError(500, 'server_error');
  }
  const { error } = await client
    .from('session_exercises')
    .delete()
    .eq('session_id', sessionId)
    .eq('exercise_id', exerciseId);
  if (error) throw new ApiError(500, 'server_error');
}

/** Cambia un ejercicio por otro conservando posición y objetivos. */
export async function replaceSessionExercise(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  exerciseId: string,
  replaceWith: string,
): Promise<void> {
  const { rows } = await loadEditableExercise(
    client,
    userId,
    sessionId,
    exerciseId,
  );
  if (rows.some((r) => r.exercise_id === replaceWith)) {
    throw new ApiError(409, 'already_added');
  }
  await assertExerciseExists(client, replaceWith);
  const { error } = await client
    .from('session_exercises')
    // Los pesos previstos eran del ejercicio anterior: no valen para este.
    .update({ exercise_id: replaceWith, planned_sets: [] })
    .eq('session_id', sessionId)
    .eq('exercise_id', exerciseId);
  if (error) throw new ApiError(500, 'server_error');
}

/** Una serie propia de una sesión que aún admite correcciones. */
async function loadCorrectableSet(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  setId: string,
): Promise<SetRow> {
  const session = await loadSession(client, userId, sessionId);
  if (session.status === 'abandoned') {
    throw new ApiError(409, 'session_finished');
  }
  const sets = await listSessionSets(client, sessionId);
  const set = sets.find((s) => s.id === setId && s.user_id === userId);
  if (!set) throw new ApiError(404, 'set_not_found');
  return set;
}

async function rebuildPrs(
  client: SessionStoreClient,
  userId: string,
  exerciseId: string,
): Promise<void> {
  try {
    await recomputePrs(client, userId, exerciseId);
  } catch {
    throw new ApiError(500, 'server_error');
  }
}

export async function updateSet(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  setId: string,
  input: SetUpdateInput,
): Promise<SetRow> {
  const parsed = setUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError(400, 'invalid_input', parsed.error.flatten().fieldErrors);
  }
  const value = parsed.data;
  const before = await loadCorrectableSet(client, userId, sessionId, setId);
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (value.weightKg !== undefined) patch.weight_kg = value.weightKg;
  if (value.reps !== undefined) patch.reps = value.reps;
  if (value.rir !== undefined) patch.rir = value.rir;
  if (value.isWarmup !== undefined) patch.is_warmup = value.isWarmup;
  if (value.setType !== undefined) patch.set_type = value.setType;
  if (value.notes !== undefined) patch.notes = value.notes;
  const { data, error } = await client
    .from('sets')
    .update(patch)
    .eq('id', setId)
    .eq('user_id', userId)
    .select(SET_COLUMNS)
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  const saved = toSetRow(data as Record<string, unknown>);
  await rebuildPrs(client, userId, before.exercise_id);
  return saved;
}

export async function deleteSet(
  client: SessionStoreClient,
  userId: string,
  sessionId: string,
  setId: string,
): Promise<void> {
  const before = await loadCorrectableSet(client, userId, sessionId, setId);
  const { error } = await client
    .from('sets')
    .delete()
    .eq('id', setId)
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'server_error');
  await rebuildPrs(client, userId, before.exercise_id);
}

/**
 * Descarta un entreno en curso: queda 'abandoned', sin borrar nada.
 * Repetirlo rehace los récords, por si la primera vez se cortó.
 */
export async function discardSession(
  client: SessionStoreClient,
  userId: string,
  id: string,
): Promise<SessionRow> {
  let session = await loadSession(client, userId, id);
  if (session.status === 'completed') throw new ApiError(409, 'session_finished');
  if (session.status !== 'abandoned') {
    const endedAt = new Date().toISOString();
    const { data, error } = await client
      .from('workout_sessions')
      .update({ status: 'abandoned', ended_at: endedAt, updated_at: endedAt })
      .eq('id', id)
      .eq('user_id', userId)
      .select(SESSION_COLUMNS)
      .single();
    if (error || !data) throw new ApiError(500, 'server_error');
    session = toSessionRow(data as Record<string, unknown>);
  }
  const sets = await listSessionSets(client, id);
  for (const exerciseId of new Set(sets.map((set) => set.exercise_id))) {
    await rebuildPrs(client, userId, exerciseId);
  }
  return session;
}

/** Guarda cómo se sintió un entreno propio y terminado. */
export async function saveSessionFeedback(
  client: SessionStoreClient,
  userId: string,
  id: string,
  feedback: SessionFeedback,
): Promise<void> {
  const session = await loadSession(client, userId, id);
  if (session.status !== 'completed') throw new ApiError(409, 'session_not_finished');
  // En su propia tabla: el coach lee las sesiones, pero no las molestias.
  const { error } = await client.from('session_feedback').upsert(
    {
      session_id: id,
      user_id: userId,
      feedback,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'session_id' },
  );
  if (error) throw new ApiError(500, 'server_error');
}
