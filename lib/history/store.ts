/**
 * Historial de entrenos. Solo sesiones terminadas y propias, sin
 * filas borradas. Sin embebidos de PostgREST: consultas separadas.
 */
import type { DbClient } from '../db/client';
import { exerciseImageUrl } from '../exercises/images';
import { isMeetNote } from '../meet/note';
import { ApiError } from '../sessions/store';
import { shiftMonth, toLocalDate, weekStreak, addDays } from '../stats/calendar';

type Row = Record<string, unknown>;

const PAGE = 500;
const BATCH = 150;
const SESSION_COLUMNS = 'id,template_id,program_day_id,started_at,ended_at,status,notes';
const SET_COLUMNS =
  'id,client_id,session_id,exercise_id,set_index,side,weight_kg,reps,rir,is_warmup,set_type,is_pr,created_at';

/** Todas las filas de una consulta: el Data API puede recortar la respuesta. */
export async function fetchAll(
  query: () => {
    range(from: number, to: number): PromiseLike<{ data: unknown; error: unknown }>;
  },
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query().range(from, from + PAGE - 1);
    if (error) throw new ApiError(500, 'server_error');
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < PAGE) return rows;
  }
}

/** Parte una lista de ids para que `.in()` no desborde la URL. */
export async function inBatches(
  ids: string[],
  run: (batch: string[]) => Promise<Row[]>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    rows.push(...(await run(ids.slice(i, i + BATCH))));
  }
  return rows;
}

export interface HistorySession {
  id: string;
  name: string;
  date: string;
  startedAt: string;
  durationMin: number | null;
  totalSets: number;
  volumeKg: number;
  prCount: number;
  exercises: string[];
}

export interface HistorySet {
  id: string;
  clientId: string;
  setIndex: number;
  side: 'both' | 'left' | 'right';
  weightKg: number;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  setType: 'normal' | 'drop' | 'failure';
  isPr: boolean;
}

export interface HistoryExercise {
  id: string;
  name: string;
  imageUrl: string | null;
  sets: HistorySet[];
}

export interface HistoryDetail extends Omit<HistorySession, 'exercises'> {
  templateId: string | null;
  notes: string;
  exercises: HistoryExercise[];
}

export function listSets(db: DbClient, userId: string, sessionIds: string[]) {
  return inBatches(sessionIds, (batch) =>
    fetchAll(() =>
      db
        .from('sets')
        .select(SET_COLUMNS)
        .eq('user_id', userId)
        .in('session_id', batch)
        .is('deleted_at', null)
        .order('id'),
    ),
  );
}

/** Nombre de la rutina o del día del programa de cada sesión. */
export async function sessionNames(db: DbClient, userId: string, sessions: Row[]) {
  const ids = [
    ...new Set(sessions.flatMap((s) => (s.template_id ? [String(s.template_id)] : []))),
  ];
  const rows = await inBatches(ids, (batch) =>
    fetchAll(() =>
      db
        .from('workout_templates')
        .select('id,name')
        .eq('user_id', userId)
        .in('id', batch)
        .order('id'),
    ),
  );
  const days = await inBatches(
    [
      ...new Set(
        sessions.flatMap((s) => (s.program_day_id ? [String(s.program_day_id)] : [])),
      ),
    ],
    (batch) =>
      fetchAll(() =>
        db.from('program_days').select('id,title').in('id', batch).order('id'),
      ),
  );
  return new Map([
    ...rows.map((r): [string, string] => [String(r.id), String(r.name)]),
    ...days.flatMap((d): [string, string][] =>
      d.title ? [[String(d.id), String(d.title)]] : [],
    ),
  ]);
}

export async function exerciseRows(db: DbClient, ids: string[]) {
  const rows = await inBatches(ids, (batch) =>
    fetchAll(() =>
      db.from('exercises').select('id,name,image_start').in('id', batch).order('id'),
    ),
  );
  return new Map(rows.map((r) => [String(r.id), r]));
}

/**
 * Ids de ejercicios con series, en el orden de la sesión. Las sesiones
 * sin session_exercises usan el orden en que se hicieron las series.
 */
export function orderedExerciseIds(sets: Row[], positions: Row[]): string[] {
  const position = new Map(
    positions.map((p) => [String(p.exercise_id), Number(p.position)]),
  );
  const performed = [...sets]
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((s) => String(s.exercise_id));
  return [...new Set(performed)].sort(
    (a, b) =>
      (position.get(a) ?? Number.MAX_SAFE_INTEGER) -
      (position.get(b) ?? Number.MAX_SAFE_INTEGER),
  );
}

export function listPositions(db: DbClient, sessionIds: string[]) {
  return inBatches(sessionIds, (batch) =>
    fetchAll(() =>
      db
        .from('session_exercises')
        .select('id,session_id,exercise_id,position')
        .in('session_id', batch)
        .order('id'),
    ),
  );
}

export function totals(session: Row, sets: Row[], names: Map<string, string>) {
  const effective = sets.filter((s) => !s.is_warmup);
  const startedAt = String(session.started_at);
  const minutes = session.ended_at
    ? Math.round((Date.parse(String(session.ended_at)) - Date.parse(startedAt)) / 60000)
    : NaN;
  return {
    id: String(session.id),
    name:
      names.get(String(session.template_id ?? session.program_day_id)) ??
      (session.program_day_id
        ? 'Entreno del programa'
        : isMeetNote(session.notes)
          ? 'Competencia'
          : 'Entreno libre'),
    date: toLocalDate(startedAt),
    startedAt,
    durationMin: Number.isFinite(minutes) ? Math.max(0, minutes) : null,
    totalSets: effective.length,
    volumeKg: Math.round(
      effective.reduce((sum, s) => sum + Number(s.weight_kg) * Number(s.reps), 0),
    ),
    prCount: effective.filter((s) => s.is_pr).length,
  };
}

/** Sesiones de un mes local, la más reciente primero, y la racha actual. */
export async function listHistory(
  db: DbClient,
  userId: string,
  month?: string,
  now: Date = new Date(),
): Promise<{ sessions: HistorySession[]; streakWeeks: number }> {
  const today = toLocalDate(now);
  const target = month ?? today.slice(0, 7);
  const dates = await fetchAll(() =>
    db
      .from('workout_sessions')
      .select('id,started_at')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .order('id'),
  );
  const streakWeeks = weekStreak(
    dates.map((s) => toLocalDate(String(s.started_at))),
    today,
  );

  // Margen de un día en UTC; el mes exacto se decide con la fecha local.
  const from = `${addDays(`${target}-01`, -1)}T00:00:00Z`;
  const to = `${addDays(`${shiftMonth(target, 1)}-01`, 1)}T00:00:00Z`;
  const found = await fetchAll(() =>
    db
      .from('workout_sessions')
      .select(SESSION_COLUMNS)
      .eq('user_id', userId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .gte('started_at', from)
      .lt('started_at', to)
      .order('id'),
  );
  const sessions = found
    .filter((s) => toLocalDate(String(s.started_at)).startsWith(target))
    .sort((a, b) => Date.parse(String(b.started_at)) - Date.parse(String(a.started_at)));
  const ids = sessions.map((s) => String(s.id));
  const sets = await listSets(db, userId, ids);
  const positions = await listPositions(db, ids);
  const names = await sessionNames(db, userId, sessions);
  const exercises = await exerciseRows(db, [
    ...new Set(sets.map((s) => String(s.exercise_id))),
  ]);

  return {
    streakWeeks,
    sessions: sessions.map((session) => {
      const own = sets.filter((s) => s.session_id === session.id);
      const order = orderedExerciseIds(
        own,
        positions.filter((p) => p.session_id === session.id),
      );
      return {
        ...totals(session, own, names),
        exercises: order.slice(0, 4).map((id) => String(exercises.get(id)?.name ?? 'Ejercicio')),
      };
    }),
  };
}

/** Una sesión terminada propia; si no, 404. */
export async function getHistoryDetail(
  db: DbClient,
  userId: string,
  id: string,
): Promise<HistoryDetail> {
  const { data, error } = await db
    .from('workout_sessions')
    .select(SESSION_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId)
    .eq('status', 'completed')
    .is('deleted_at', null)
    .limit(1);
  if (error) throw new ApiError(500, 'server_error');
  const session = ((data ?? []) as unknown as Row[])[0];
  if (!session) throw new ApiError(404, 'session_not_found');

  const sets = await listSets(db, userId, [id]);
  const positions = await listPositions(db, [id]);
  const names = await sessionNames(db, userId, [session]);
  const order = orderedExerciseIds(sets, positions);
  const exercises = await exerciseRows(db, order);
  const templateId = String(session.template_id);

  return {
    ...totals(session, sets, names),
    templateId: names.has(templateId) ? templateId : null,
    notes: String(session.notes ?? ''),
    exercises: order.map((exerciseId) => {
      const exercise = exercises.get(exerciseId);
      return {
        id: exerciseId,
        name: String(exercise?.name ?? 'Ejercicio'),
        imageUrl: exerciseImageUrl(exercise?.image_start as string | null),
        sets: sets
          .filter((s) => s.exercise_id === exerciseId)
          .sort(
            (a, b) =>
              Number(a.set_index) - Number(b.set_index) ||
              String(a.created_at).localeCompare(String(b.created_at)),
          )
          .map((s) => ({
            id: String(s.id),
            clientId: String(s.client_id),
            setIndex: Number(s.set_index),
            side: s.side as HistorySet['side'],
            weightKg: Number(s.weight_kg),
            reps: Number(s.reps),
            rir: s.rir === null || s.rir === undefined ? null : Number(s.rir),
            isWarmup: Boolean(s.is_warmup),
            setType: (s.set_type as HistorySet['setType']) ?? 'normal',
            isPr: Boolean(s.is_pr),
          })),
      };
    }),
  };
}
