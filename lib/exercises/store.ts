/**
 * Acceso a datos de ejercicios — Hierro 83 (T1).
 *
 * El cliente de datos es inyectable (patrón T0):
 * las rutas pasan getServerClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos
 * (user_id null o propio); el filtro en memoria solo ordena y
 * recorta por búsqueda, nunca amplía lo que RLS permite.
 */
import type { DbClient } from '../db/client';
import { estimateWithReserve } from '../prs/brzycki';
import { listPlans } from '../stats/lifts';
import { withReserve } from '../stats/reserve';
import { exerciseImageUrl } from './images';
import type { ExerciseDetail, ExerciseHistory, ExerciseRow } from './search';
import type { ExerciseCreateInput } from '../validation/exercise';

/** Mínimo que el store necesita del cliente de datos. */
export type ExerciseStoreClient = DbClient;

// Sin instructions ni demás textos largos: la lista trae cientos de filas.
const COLUMNS =
  'id,user_id,name,muscle_groups,equipment,unilateral,category,mechanic,is_bodyweight,primary_muscles,secondary_muscles,image_start';
const DETAIL_COLUMNS = `${COLUMNS},difficulty,description,instructions,tips,image_end`;
const HISTORY_SET_COLUMNS =
  'id,session_id,exercise_id,set_index,weight_kg,reps,rir,is_warmup,is_pr,set_type,created_at,deleted_at';

const PAGE_SIZE = 500;
const ID_BATCH = 150;
const HISTORY_SESSIONS = 20;

type Row = Record<string, unknown>;

interface PagedQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  range?: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>;
}

/**
 * PostgREST limita las filas por respuesta: pide de PAGE_SIZE en
 * PAGE_SIZE hasta agotar. `build` crea una consulta nueva cada vez.
 */
async function fetchAll(build: () => PagedQuery, code: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const query = build();
    const paged = typeof query.range === 'function';
    const { data, error } = await (paged
      ? query.range!(from, from + PAGE_SIZE - 1)
      : query);
    if (error) throw new Error(code);
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (!paged || page.length < PAGE_SIZE) return rows;
  }
}

/** De fila de BD a fila de lista: la clave de imagen se vuelve URL. */
function toExerciseRow(row: Row): ExerciseRow {
  const { image_start, ...rest } = row;
  return {
    ...(rest as unknown as ExerciseRow),
    imageUrl: exerciseImageUrl(image_start as string | null | undefined),
  };
}

/** Biblioteca visible para un usuario: semilla + sus propios. */
export async function listExercises(
  client: ExerciseStoreClient,
  userId: string,
): Promise<ExerciseRow[]> {
  const rows = await fetchAll(
    () =>
      client
        .from('exercises')
        .select(COLUMNS)
        .or(`user_id.is.null,user_id.eq.${userId}`)
        .order('name')
        .order('id'),
    'exercise_list_failed',
  );
  return rows.map(toExerciseRow);
}

/** Ficha completa de un ejercicio visible; null si no existe o es de otro. */
export async function getExercise(
  client: ExerciseStoreClient,
  userId: string,
  id: string,
): Promise<ExerciseDetail | null> {
  const { data, error } = await client
    .from('exercises')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .or(`user_id.is.null,user_id.eq.${userId}`)
    .limit(1);
  if (error) throw new Error('exercise_get_failed');
  const row = ((data ?? []) as unknown as Row[])[0];
  if (!row) return null;
  const { image_end, ...rest } = row;
  const base = toExerciseRow(rest);
  return {
    ...base,
    difficulty: (row.difficulty as ExerciseDetail['difficulty']) ?? null,
    description: (row.description as string | null) ?? '',
    instructions: (row.instructions as string[] | null) ?? [],
    tips: (row.tips as string[] | null) ?? [],
    imageStartUrl: base.imageUrl ?? null,
    imageEndUrl: exerciseImageUrl(image_end as string | null | undefined),
  };
}

export interface HistorySetInput {
  session_id: string;
  set_index: number;
  weight_kg: number | string;
  reps: number;
  rir?: number | null;
  is_warmup?: boolean;
  is_pr?: boolean;
  set_type?: string | null;
  created_at?: string | null;
  deleted_at?: string | null;
}

export interface HistorySessionInput {
  id: string;
  started_at: string;
  status: string;
  deleted_at?: string | null;
}

/** Fecha local (America/Mexico_City) de un instante, YYYY-MM-DD. */
function localDate(instant: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date(instant));
}

/**
 * Historial de un ejercicio (puro). Solo cuentan las sesiones
 * terminadas y las series efectivas (sin calentamiento ni borradas).
 * El 1RM estimado y los récords usan todo el historial; la lista, las
 * últimas 20 sesiones.
 */
export function buildHistory(
  sets: HistorySetInput[],
  sessions: HistorySessionInput[],
  /** Lo que pedía cada sesión: dice la reserva de las series en que no la anotó. */
  plans: readonly object[] = [],
): ExerciseHistory {
  const bySession = new Map<string, HistorySetInput[]>();
  for (const set of sets) {
    if (set.is_warmup || set.deleted_at || set.reps <= 0) continue;
    const list = bySession.get(set.session_id) ?? [];
    list.push(set);
    bySession.set(set.session_id, list);
  }
  const done = sessions
    .filter((s) => s.status === 'completed' && !s.deleted_at && bySession.has(s.id))
    .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));

  const e1rm: ExerciseHistory['e1rm'] = [];
  let bestE1rm: number | null = null;
  let bestWeight = 0;
  let bestVolume = 0;
  const all = done.map((session) => {
    const date = localDate(session.started_at);
    const own = bySession.get(session.id)!.sort(
      (a, b) =>
        a.set_index - b.set_index ||
        String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')),
    );
    let sessionE1rm: number | null = null;
    for (const { row, reserve } of withReserve(own, plans)) {
      const estimate = estimateWithReserve(Number(row.weight_kg), row.reps, reserve.rir);
      if (estimate !== null) sessionE1rm = Math.max(sessionE1rm ?? 0, estimate);
    }
    let volume = 0;
    for (const set of own) {
      const weight = Number(set.weight_kg);
      volume += weight * set.reps;
      bestWeight = Math.max(bestWeight, weight);
    }
    bestVolume = Math.max(bestVolume, volume);
    if (sessionE1rm !== null) {
      const kg = Math.round(sessionE1rm * 10) / 10;
      bestE1rm = Math.max(bestE1rm ?? 0, kg);
      e1rm.push({ date, kg });
    }
    return {
      sessionId: session.id,
      date,
      sets: own.map((set) => ({
        weightKg: Number(set.weight_kg),
        reps: set.reps,
        rir: set.rir ?? null,
        isPr: Boolean(set.is_pr),
        setType: (set.set_type ?? 'normal') as 'normal' | 'drop' | 'failure',
      })),
    };
  });

  return {
    sessions: all.slice(0, HISTORY_SESSIONS),
    e1rm: e1rm.reverse(),
    best:
      all.length === 0
        ? null
        : { e1rmKg: bestE1rm, weightKg: bestWeight, volumeKg: bestVolume },
  };
}

/** Historial propio de un ejercicio. El coach ve filas ajenas por RLS: se filtra user_id. */
export async function getExerciseHistory(
  client: ExerciseStoreClient,
  userId: string,
  exerciseId: string,
): Promise<ExerciseHistory> {
  const sets = (await fetchAll(
    () =>
      client
        .from('sets')
        .select(HISTORY_SET_COLUMNS)
        .eq('user_id', userId)
        .eq('exercise_id', exerciseId)
        .eq('is_warmup', false)
        .order('created_at', { ascending: false })
        .order('id'),
    'exercise_history_failed',
  )) as unknown as HistorySetInput[];

  const ids = [...new Set(sets.map((s) => s.session_id))];
  const sessions: HistorySessionInput[] = [];
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const { data, error } = await client
      .from('workout_sessions')
      .select('id,started_at,status,deleted_at')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .in('id', ids.slice(i, i + ID_BATCH));
    if (error) throw new Error('exercise_history_failed');
    sessions.push(...((data ?? []) as HistorySessionInput[]));
  }
  const plans = await listPlans(client, sessions.map(({ id }) => id), exerciseId);
  return buildHistory(sets, sessions, plans);
}

/** Crea un ejercicio propio: user_id siempre es el de la sesión. */
export async function createExercise(
  client: ExerciseStoreClient,
  userId: string,
  input: ExerciseCreateInput,
): Promise<ExerciseRow> {
  const { data, error } = await client
    .from('exercises')
    .insert({ user_id: userId, ...input })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error('exercise_create_failed');
  return toExerciseRow(data as unknown as Row);
}
