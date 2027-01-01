/**
 * El coach y quien entrena: conectar, el check-in y lo que el coach ve.
 *
 * Qué se puede leer y escribir lo decide la base (RLS, 0018); aquí además se
 * comprueba el vínculo activo, para contestar 403 en vez de un vacío. Nada de
 * medidas, agua, fotos ni molestias.
 */
import type { DbClient } from '../db/client';
import {
  exerciseRows,
  fetchAll,
  inBatches,
  listSets,
  orderedExerciseIds,
  sessionNames,
  totals,
} from '../history/store';
import { NutritionError } from '../nutrition/errors';
import { formatSets } from '../programs/format';
import { listRows } from '../programs/store';
import type { PlannedSet } from '../programs/types';
import { ApiError } from '../sessions/store';
import { addDays, toLocalDate } from '../stats/calendar';
import { listLinkMessages } from './messages';
import type { PlannedDay } from './routine';
import type { Athlete, AthleteRow, AthleteSession, AthleteWeek, MyCoach, Review, RoutineOffer } from './types';
import {
  ENERGY,
  dueNow,
  lastWeeks,
  readSchedule,
  type Answered,
  type CheckInAnswers,
} from './week';

/** Mínimo que el store necesita del cliente de datos. */
export type CoachStoreClient = DbClient;

type Row = Record<string, unknown>;

export const failed = () => new NutritionError(500, 'server_error');
const forbidden = () => new NutritionError(403, 'forbidden');

export function rowsOf({ data, error }: { data: unknown; error: unknown }): Row[] {
  if (error) throw failed();
  return (data ?? []) as Row[];
}

/** ¿Existe una relación coach↔cliente activa? (espejo de `is_active_coach`). */
export async function isActiveCoach(db: DbClient, coachId: string, clientId: string): Promise<boolean> {
  const { data, error } = await db
    .from('coach_clients')
    .select('id')
    .eq('coach_id', coachId)
    .eq('client_id', clientId)
    .eq('status', 'active');
  if (error) throw new ApiError(500, 'server_error');
  return (data ?? []).length > 0;
}

/** El vínculo activo del coach con esa persona; sin él, 403. */
export async function athleteLink(db: DbClient, coachId: string, clientId: string) {
  const [link] = rowsOf(
    await db
      .from('coach_clients')
      .select('id,checkin_schedule')
      .eq('coach_id', coachId)
      .eq('client_id', clientId)
      .eq('status', 'active'),
  );
  if (!link) throw forbidden();
  return { id: String(link.id), schedule: readSchedule(link.checkin_schedule) };
}

/** El vínculo activo de quien entrena; null sin coach. */
export async function myLink(db: DbClient) {
  const [row] = rowsOf(await db.rpc('my_coach'));
  if (!row) return null;
  return {
    id: String(row.link_id),
    coachId: String(row.coach_id),
    name: String(row.name ?? ''),
    schedule: readSchedule(row.schedule),
  };
}

// --- Código ---

/** El código propio; la primera vez se crea. `fresh`: uno nuevo, y el anterior deja de servir. */
export async function getCode(db: DbClient, fresh = false): Promise<string> {
  const { data, error } = await db.rpc('coach_code', { p_new: fresh });
  if (error || !data) throw failed();
  return String(data);
}

/** El nombre del dueño de un código, para enseñarlo antes de aceptar. */
export async function peekCoach(db: DbClient, userId: string, code: string): Promise<string> {
  const [name, saved] = await Promise.all([
    db.rpc('coach_name_of', { p_code: code }),
    db.from('coach_codes').select('code').eq('coach_id', userId).then(rowsOf),
  ]);
  if (name.error) throw failed();
  if (saved[0]?.code === code) throw new NutritionError(400, 'own_code');
  if (name.data === null) throw new NutritionError(404, 'code_not_found');
  return String(name.data);
}

const JOIN_ERRORS: Record<string, [number, string]> = {
  PT404: [404, 'code_not_found'],
  PT400: [400, 'own_code'],
  PT409: [409, 'has_coach'],
};

export async function joinCoach(db: DbClient, code: string): Promise<void> {
  const { error } = await db.rpc('join_coach', { p_code: code });
  if (!error) return;
  const known = JOIN_ERRORS[error.code];
  throw known ? new NutritionError(...known) : failed();
}

// --- Quien entrena ---

/** La energía de la revisión de la semana recién contestada, para no preguntarla dos veces. */
async function recentEnergy(db: DbClient, userId: string, now: Date): Promise<CheckInAnswers['energy'] | null> {
  const from = new Date(now.getTime() - 6 * 86_400_000).toISOString();
  const latest = async (table: 'program_reviews' | 'nutrition_reviews', key: 'recovery' | 'energy') =>
    rowsOf(
      await db
        .from(table)
        .select('answers,created_at')
        .eq('user_id', userId)
        .gte('created_at', from)
        .order('created_at', { ascending: false })
        .limit(1),
    ).map((row) => ({ at: Date.parse(String(row.created_at)), value: (row.answers as Row | null)?.[key] }));
  try {
    const found = await Promise.all([
      latest('program_reviews', 'recovery'),
      latest('nutrition_reviews', 'energy'),
    ]);
    const value = found
      .flat()
      .sort((a, b) => b.at - a.at)
      .map((one) => one.value)
      .find((one) => typeof one === 'string' && one in ENERGY);
    return (value as CheckInAnswers['energy'] | undefined) ?? null;
  } catch {
    // Es una ayuda: sin ella el check-in se contesta igual.
    return null;
  }
}

/** Lo último que su coach vio en sus entrenos. */
async function myReviews(db: DbClient, userId: string, coachId: string): Promise<Review[]> {
  const rows = rowsOf(
    await db
      .from('session_reviews')
      .select('id,session_id,feedback,next_session_note,created_at')
      .eq('client_id', userId)
      .eq('coach_id', coachId)
      .order('created_at', { ascending: false })
      .limit(5),
  );
  return rows
    .filter((row) => row.feedback)
    .map((row) => ({
      id: String(row.id),
      sessionId: String(row.session_id),
      feedback: String(row.feedback),
      note: String(row.next_session_note ?? ''),
      at: new Date(String(row.created_at)).toISOString(),
    }));
}

/** La rutina que le mandó su coach y todavía no decide. */
async function myOffer(db: DbClient, userId: string, linkId: string): Promise<RoutineOffer | null> {
  const [row] = rowsOf(
    await db
      .from('coach_routines')
      .select('id,name,note,weeks,weekdays,days,program_id,from_week')
      .eq('client_id', userId)
      .eq('coach_client_id', linkId)
      .eq('status', 'sent'),
  );
  if (!row) return null;
  const update = row.program_id != null;
  // El que se archivaría es el propio que lleva.
  const replaces = update
    ? null
    : ((await listRows(db, userId)).find((p) => p.status === 'active' && p.slug)?.name ?? null);
  return {
    id: String(row.id),
    name: String(row.name),
    note: String(row.note ?? ''),
    weeks: Number(row.weeks),
    weekdays: (row.weekdays as number[]).map(Number),
    days: row.days as PlannedDay[],
    fromWeek: update ? Number(row.from_week ?? 1) : null,
    replaces,
  };
}

export async function getMyCoach(db: DbClient, userId: string, now: Date = new Date()): Promise<MyCoach> {
  const link = await myLink(db);
  if (!link) return { coach: null, checkIn: null, routine: null, reviews: [], messages: [] };
  const due = dueNow(link.schedule, toLocalDate(now));
  const [answered, energy, reviews, messages, routine] = await Promise.all([
    due
      ? db
          .from('check_ins')
          .select('answers')
          .eq('coach_client_id', link.id)
          .eq('due_date', due)
          .eq('status', 'completed')
          .then(rowsOf)
      : [],
    due ? recentEnergy(db, userId, now) : null,
    myReviews(db, userId, link.coachId),
    listLinkMessages(db, userId, link.id),
    myOffer(db, userId, link.id),
  ]);
  return {
    coach: { name: link.name, day: link.schedule?.day ?? null },
    checkIn: due ? { due, answers: (answered[0]?.answers as CheckInAnswers) ?? null, energy } : null,
    routine,
    reviews,
    messages,
  };
}

/** Termina la conexión de quien entrena. Sin coach no hace nada. */
export async function leaveCoach(db: DbClient, userId: string): Promise<void> {
  const { error } = await db
    .from('coach_clients')
    .update({ status: 'former', updated_at: new Date().toISOString() })
    .eq('client_id', userId)
    .eq('status', 'active');
  if (error) throw failed();
}

/** Contesta o corrige el check-in que toca. */
export async function answerCheckIn(
  db: DbClient,
  userId: string,
  due: string,
  answers: CheckInAnswers,
  now: Date = new Date(),
): Promise<void> {
  const link = await myLink(db);
  if (!link) throw forbidden();
  if (dueNow(link.schedule, toLocalDate(now)) !== due) throw new NutritionError(409, 'check_in_closed');
  const row = { answers, status: 'completed', updated_at: now.toISOString() };
  // Sin upsert: reescribiría columnas que la base no deja cambiar.
  const update = () =>
    db.from('check_ins').update(row).eq('coach_client_id', link.id).eq('due_date', due).select('id');
  let { data, error } = await update();
  if (!error && !data?.length) {
    ({ error } = await db.from('check_ins').insert({
      coach_client_id: link.id,
      client_id: userId,
      coach_id: link.coachId,
      due_date: due,
      ...row,
    }));
    // 23505: otra pantalla la creó al mismo tiempo.
    if (error?.code === '23505') ({ error } = await update());
  }
  // 42501: la conexión terminó mientras contestaba.
  if (error?.code === '42501') throw new NutritionError(409, 'check_in_closed');
  if (error) throw failed();
}

// --- El coach ---

const nameOf = (profile: Row | undefined): { name: string; email: string } => {
  const email = String(profile?.email ?? '');
  return { name: String(profile?.name ?? '').trim() || email.split('@')[0], email };
};

const STATE_ORDER = { answered: 0, open: 1, missed: 2 };

export async function listAthletes(db: DbClient, coachId: string, now: Date = new Date()): Promise<AthleteRow[]> {
  const links = rowsOf(
    await db
      .from('coach_clients')
      .select('id,client_id,checkin_schedule')
      .eq('coach_id', coachId)
      .eq('status', 'active'),
  );
  if (links.length === 0) return [];
  const today = toLocalDate(now);
  const [profiles, answered] = await Promise.all([
    db
      .from('profiles')
      .select('id,name,email')
      .in('id', links.map((l) => l.client_id as string))
      .then(rowsOf),
    db
      .from('check_ins')
      .select('coach_client_id,due_date')
      .in('coach_client_id', links.map((l) => l.id as string))
      // El que toca es de los últimos 7 días.
      .gte('due_date', addDays(today, -6))
      .eq('status', 'completed')
      .then(rowsOf),
  ]);
  const athletes = links.map((link): AthleteRow => {
    const schedule = readSchedule(link.checkin_schedule);
    const due = dueNow(schedule, today);
    const done = answered.some((c) => c.coach_client_id === link.id && c.due_date === due);
    return {
      clientId: String(link.client_id),
      ...nameOf(profiles.find((p) => p.id === link.client_id)),
      day: schedule?.day ?? null,
      state: due ? (done ? 'answered' : 'open') : null,
    };
  });
  const rank = ({ state }: AthleteRow) => (state ? STATE_ORDER[state] : 3);
  return athletes.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'));
}

const round = (value: number) => Math.round(value * 10) / 10;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const average = (values: number[]) => (values.length ? sum(values) / values.length : null);

/** Los 7 días hasta hoy; el peso, además, contra los 7 anteriores. */
async function athleteWeek(db: DbClient, clientId: string, today: string): Promise<AthleteWeek> {
  const from = addDays(today, -6);
  const logs = (table: string, columns: string, since = from) =>
    fetchAll(() =>
      db
        .from(table)
        .select(columns)
        .eq('user_id', clientId)
        .gte('log_date', since)
        .lte('log_date', today)
        .order('id'),
    );
  const [sessions, weights, sleep, cardio, food] = await Promise.all([
    fetchAll(() =>
      db
        .from('workout_sessions')
        .select('id,started_at')
        .eq('user_id', clientId)
        .eq('status', 'completed')
        .is('deleted_at', null)
        // Margen de un día en UTC; el día exacto se decide con la fecha local.
        .gte('started_at', `${addDays(from, -1)}T00:00:00Z`)
        .order('id'),
    ),
    logs('body_weight_logs', 'id,log_date,weight_kg', addDays(from, -7)),
    logs('sleep_logs', 'id,log_date,sleep_hours'),
    logs('cardio_logs', 'id,log_date,duration_min'),
    db.rpc('athlete_food', { p_client: clientId, p_from: from, p_to: today }).then(rowsOf),
  ]);
  const weight = (recent: boolean) =>
    average(weights.filter((w) => String(w.log_date) >= from === recent).map((w) => Number(w.weight_kg)));
  const [current, before] = [weight(true), weight(false)];
  const hours = average(sleep.flatMap((s) => (s.sleep_hours == null ? [] : [Number(s.sleep_hours)])));
  const numberOr = (value: unknown) => (value == null ? null : Number(value));
  return {
    workouts: sessions.filter((s) => {
      const date = toLocalDate(String(s.started_at));
      return date >= from && date <= today;
    }).length,
    weightKg: current === null ? null : round(current),
    weightChangeKg: current === null || before === null ? null : round(current - before),
    sleepHours: hours === null ? null : round(hours),
    cardioMin: cardio.length ? sum(cardio.map((c) => Number(c.duration_min))) : null,
    foodDays: Number(food[0]?.days ?? 0),
    kcal: numberOr(food[0]?.kcal),
    proteinG: numberOr(food[0]?.protein_g),
  };
}

/** Qué ejercicio del coach es cada copia que tiene quien entrena. */
export async function copiesOf(db: DbClient, coachId: string, clientId: string): Promise<Map<string, string>> {
  const rows = rowsOf(
    await db.from('coach_routines').select('copies').eq('coach_id', coachId).eq('client_id', clientId),
  );
  return new Map(
    rows.flatMap((row) =>
      Object.entries((row.copies ?? {}) as Record<string, string>).map(([mine, copy]): [string, string] => [copy, mine]),
    ),
  );
}

async function lastSessions(db: DbClient, coachId: string, clientId: string): Promise<AthleteSession[]> {
  const sessions = rowsOf(
    await db
      .from('workout_sessions')
      .select('id,template_id,program_day_id,started_at,ended_at,notes')
      .eq('user_id', clientId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .order('started_at', { ascending: false })
      .limit(10),
  );
  const ids = sessions.map((s) => String(s.id));
  const [all, names, plans, copies, reviews] = await Promise.all([
    listSets(db, clientId, ids),
    sessionNames(db, clientId, sessions),
    inBatches(ids, (batch) =>
      fetchAll(() =>
        db
          .from('session_exercises')
          .select('id,session_id,exercise_id,position,planned_sets')
          .in('session_id', batch)
          .order('id'),
      ),
    ),
    copiesOf(db, coachId, clientId),
    ids.length ? db.from('session_reviews').select('session_id').eq('coach_id', coachId).in('session_id', ids).then(rowsOf) : [],
  ]);
  const sets = all.filter((s) => !s.is_warmup);
  // Las copias no las lee el coach: se nombran con el ejercicio suyo del que salieron.
  const seenAs = (id: string) => copies.get(id) ?? id;
  const exercises = await exerciseRows(db, [
    ...new Set([...sets, ...plans].map((row) => seenAs(String(row.exercise_id)))),
  ]);
  return sessions.map((session) => {
    const own = sets.filter((s) => s.session_id === session.id);
    const { id, date, name, totalSets, volumeKg } = totals(session, own, names);
    // Las rutinas solo las lee su dueño: sin nombre, no es un entreno libre.
    const hidden = session.template_id && !names.has(String(session.template_id));
    const planned = plans
      .filter((p) => p.session_id === session.id)
      .sort((a, b) => Number(a.position) - Number(b.position));
    const done = orderedExerciseIds(own, planned);
    // Lo previsto que no hizo va al final.
    const order = [...new Set([...done, ...planned.map((p) => String(p.exercise_id))])];
    const lifts = order.map((exercise) => ({
      // Los que creó la persona solo los lee ella.
      name: String(exercises.get(seenAs(exercise))?.name ?? 'Ejercicio propio'),
      asked: formatSets((planned.find((p) => p.exercise_id === exercise)?.planned_sets ?? []) as PlannedSet[]),
      sets: own
        .filter((s) => s.exercise_id === exercise)
        .sort((a, b) => Number(a.set_index) - Number(b.set_index) || String(a.created_at).localeCompare(String(b.created_at)))
        .map((s) => ({ kg: Number(s.weight_kg), reps: Number(s.reps), rir: s.rir == null ? null : Number(s.rir) })),
    }));
    return { id, date, name: hidden ? 'Rutina' : name, sets: totalSets, volumeKg, lifts, reviewed: reviews.some((r) => r.session_id === id) };
  });
}

export async function getAthlete(
  db: DbClient,
  coachId: string,
  clientId: string,
  now: Date = new Date(),
): Promise<Athlete> {
  const link = await athleteLink(db, coachId, clientId);
  const today = toLocalDate(now);
  const [profiles, week, answered, sessions, messages] = await Promise.all([
    db.from('profiles').select('id,name,email').eq('id', clientId).then(rowsOf),
    athleteWeek(db, clientId, today),
    db
      .from('check_ins')
      .select('due_date,answers')
      .eq('coach_client_id', link.id)
      .eq('status', 'completed')
      .order('due_date', { ascending: false })
      .limit(6)
      .then(rowsOf),
    lastSessions(db, coachId, clientId),
    listLinkMessages(db, coachId, link.id),
  ]);
  return {
    clientId,
    ...nameOf(profiles[0]),
    day: link.schedule?.day ?? null,
    week,
    weeks: lastWeeks(
      link.schedule,
      answered.map((c): Answered => ({ due: String(c.due_date), answers: c.answers as CheckInAnswers })),
      today,
    ),
    sessions,
    messages,
  };
}

/** El día de la semana en que pide el check-in; null lo quita. */
export async function setCheckInDay(
  db: DbClient,
  clientId: string,
  day: number | null,
  now: Date = new Date(),
): Promise<void> {
  const { error } = await db.rpc('set_checkin_day', {
    p_client: clientId,
    p_day: day,
    p_since: toLocalDate(now),
  });
  if (error?.code === 'PT403') throw forbidden();
  if (error) throw failed();
}

/** El coach termina la conexión. */
export async function endAthlete(db: DbClient, coachId: string, clientId: string): Promise<void> {
  const link = await athleteLink(db, coachId, clientId);
  const { error } = await db
    .from('coach_clients')
    .update({ status: 'former', updated_at: new Date().toISOString() })
    .eq('id', link.id);
  if (error) throw failed();
}
