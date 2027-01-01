/**
 * La rutina que un coach le manda a su atleta: lo que ve para armarla, mandarla,
 * retirarla y lo que decide quien la entrena. Aceptar lo hace la base en una sola
 * transacción (`accept_routine`, 0019).
 */
import type { DbClient } from '../db/client';
import { fetchAll, listSets } from '../history/store';
import { NutritionError } from '../nutrition/errors';
import { estimateWithReserve } from '../prs/brzycki';
import { orderFrom } from '../programs/next';
import { libraryIds, listDays, type ProgramDayView } from '../programs/store';
import type { PrescribedExercise } from '../programs/types';
import { toLocalDate } from '../stats/calendar';
import { listPlans } from '../stats/lifts';
import { withReserve } from '../stats/reserve';
import { listTemplates } from '../templates/store';
import { OWN, ownId, planDays, type Cell, type RoutineDay } from './routine';
import { athleteLink, copiesOf, failed, rowsOf } from './store';
import type { AthleteLift, RoutineDesk, RoutineSend, RoutineSource } from './types';
import { setsText } from './week';

type Row = Record<string, unknown>;

const LIFT_DAYS = 120;

async function sources(db: DbClient, coachId: string): Promise<RoutineSource[]> {
  const templates = await listTemplates(db, coachId);
  return templates.map((template) => ({
    id: template.id!,
    name: template.name,
    // Un ejercicio repetido entra una vez.
    exercises: [...new Map(template.exercises.map((e) => [e.exercise_id, e])).values()]
      .sort((a, b) => a.position - b.position)
      .map((e) => ({
        exerciseId: e.exercise_id,
        name: e.exercise_name ?? 'Ejercicio',
        sets: e.target_sets ?? null,
        repMin: e.target_rep_min ?? null,
        repMax: e.target_rep_max ?? null,
        rir: e.target_rir ?? null,
        restS: e.target_rest_s ?? null,
        notes: e.notes ?? '',
      })),
  }));
}

/** Lo último y el mejor máximo de cada ejercicio; las copias, con el id del coach. */
async function athleteLifts(
  db: DbClient,
  clientId: string,
  copies: Map<string, string>,
  now: Date,
): Promise<Record<string, AthleteLift>> {
  const since = new Date(now.getTime() - LIFT_DAYS * 86_400_000).toISOString();
  const sessions = await fetchAll(() =>
    db
      .from('workout_sessions')
      .select('id,started_at')
      .eq('user_id', clientId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .gte('started_at', since)
      .order('id'),
  );
  const ids = sessions.map((s) => String(s.id));
  const [all, plans] = await Promise.all([listSets(db, clientId, ids), listPlans(db, ids)]);
  const sets = all
    .filter((s) => !s.is_warmup)
    .sort((a, b) => Number(a.set_index) - Number(b.set_index) || String(a.created_at).localeCompare(String(b.created_at)));
  const byExercise = new Map<string, Row[]>();
  for (const set of sets) {
    const id = copies.get(String(set.exercise_id)) ?? String(set.exercise_id);
    const list = byExercise.get(id);
    if (list) list.push(set);
    else byExercise.set(id, [set]);
  }
  const newest = [...sessions].sort((a, b) => Date.parse(String(b.started_at)) - Date.parse(String(a.started_at)));
  return Object.fromEntries(
    [...byExercise].map(([id, own]): [string, AthleteLift] => {
      const last = newest.find((session) => own.some((s) => s.session_id === session.id));
      const estimates = withReserve(own, plans).flatMap(
        ({ row, reserve }) => estimateWithReserve(Number(row.weight_kg), Number(row.reps), reserve.rir) ?? [],
      );
      const text = setsText(
        own
          .filter((s) => s.session_id === last?.id)
          .map((s) => ({ kg: Number(s.weight_kg), reps: Number(s.reps), rir: s.rir == null ? null : Number(s.rir) })),
      );
      return [
        id,
        {
          last: last ? { date: toLocalDate(String(last.started_at)), text } : null,
          maxKg: estimates.length ? Math.round(Math.max(...estimates) * 10) / 10 : null,
        },
      ];
    }),
  );
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** De las series guardadas a un renglón de la tabla, dentro de lo que se puede volver a mandar. */
function cellOf({ sets }: PrescribedExercise): Cell {
  const [first] = sets;
  const reps = clamp(Math.round(first.reps), 1, 50);
  const repsMax = first.repsMax == null ? null : clamp(Math.round(first.repsMax), 1, 60);
  return {
    sets: clamp(sets.length, 1, 12),
    reps,
    repsMax: repsMax !== null && repsMax > reps ? repsMax : null,
    kg: first.weightKg == null ? null : clamp(Math.round(first.weightKg * 100) / 100, 0, 600),
    rir: first.rir == null ? null : clamp(Math.round(first.rir), 0, 10),
    deload: sets.some((s) => s.deload === true),
  };
}

/** Los días del programa como los edita el coach. Los ejercicios son los de `week`. */
function toRoutineDays(
  days: ProgramDayView[],
  weekdays: number[],
  weeks: number,
  week: number,
  idOf: (slug: string) => string | undefined,
): RoutineDay[] {
  return weekdays
    .map((weekday, i): RoutineDay => {
      const own = days.filter((d) => d.day === i + 1);
      const base = own.find((d) => d.week === week) ?? own.at(-1);
      const exercises = (base?.prescription ?? [])
        .filter((e) => e.sets.length > 0)
        .flatMap((e) => {
          const exerciseId = idOf(e.slug);
          if (!exerciseId) return [];
          const cells = Array.from({ length: weeks }, (_, n) => {
            const there = own
              .find((d) => d.week === n + 1)
              ?.prescription.find((other) => other.slug === e.slug && other.sets.length > 0);
            return cellOf(there ?? e);
          });
          return [{ exerciseId, name: e.name, restS: clamp(Math.round(e.restS ?? 0), 0, 900), notes: (e.notes ?? '').slice(0, 500), cells }];
        });
      return { weekday, title: base?.title ?? '', exercises };
    })
    .sort((a, b) => a.weekday - b.weekday);
}

async function currentRoutine(
  db: DbClient,
  coachId: string,
  clientId: string,
  copies: Map<string, string>,
): Promise<RoutineDesk['current']> {
  const [program] = rowsOf(
    await db
      .from('programs')
      .select('id,name,weeks,config')
      .eq('user_id', clientId)
      .eq('coach_id', coachId)
      .eq('status', 'active'),
  );
  if (!program) return null;
  const weekdays = (program.config as { weekdays?: number[] } | null)?.weekdays ?? [];
  const weeks = Number(program.weeks);
  const days = await listDays(db, clientId, String(program.id));
  const fromWeek =
    Array.from({ length: weeks }, (_, i) => i + 1).find((week) =>
      days.every((d) => d.week !== week || d.status === 'pending'),
    ) ?? null;
  const slugs = [...new Set(days.flatMap((d) => d.prescription.map((e) => e.slug)))];
  const library = await libraryIds(db, slugs.filter((slug) => ownId(slug) === null));
  return {
    programId: String(program.id),
    name: String(program.name),
    weeks,
    doneDays: days.filter((d) => d.status === 'done').length,
    totalDays: days.length,
    fromWeek,
    days: toRoutineDays(days, weekdays, weeks, fromWeek ?? weeks, (slug) => {
      const copy = ownId(slug);
      // Sin copia es uno de quien entrena, que puso en lugar de otro: se conserva.
      return copy === null ? library.get(slug) : (copies.get(copy) ?? copy);
    }),
  };
}

export async function getDesk(
  db: DbClient,
  coachId: string,
  clientId: string,
  now: Date = new Date(),
): Promise<RoutineDesk> {
  await athleteLink(db, coachId, clientId);
  const copies = await copiesOf(db, coachId, clientId);
  const [templates, lifts, current, sent] = await Promise.all([
    sources(db, coachId),
    athleteLifts(db, clientId, copies, now),
    currentRoutine(db, coachId, clientId, copies),
    db
      .from('coach_routines')
      .select('id,name,status,program_id,created_at')
      .eq('coach_id', coachId)
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .then(rowsOf),
  ]);
  const waiting = sent.find((r) => r.status === 'sent');
  const closed = sent.find((r) => r.status !== 'sent');
  return {
    sources: templates,
    lifts,
    current,
    sent: waiting
      ? {
          id: String(waiting.id),
          name: String(waiting.name),
          at: new Date(String(waiting.created_at)).toISOString(),
          update: waiting.program_id != null,
        }
      : null,
    last: closed
      ? { name: String(closed.name), status: closed.status as 'accepted' | 'declined' | 'withdrawn' }
      : null,
  };
}

const EXERCISE_COLUMNS =
  'id,slug,name,user_id,muscle_groups,equipment,unilateral,is_bodyweight,primary_muscles,secondary_muscles,instructions';

/** Los propios de quien entrena que ya están en su programa: id y nombre. El coach no los puede leer. */
async function theirOwn(db: DbClient, programId: string, copies: Map<string, string>): Promise<Row[]> {
  const days = rowsOf(await db.from('program_days').select('prescription').eq('program_id', programId));
  const found = new Map<string, Row>();
  for (const { slug, name } of days.flatMap((d) => (d.prescription ?? []) as PrescribedExercise[])) {
    const id = ownId(slug);
    if (id !== null && !copies.has(id)) found.set(id, { id, name, theirs: true });
  }
  return [...found.values()];
}

/** Los ejercicios de la rutina: de la biblioteca, propios del coach o, en un cambio, los de quien entrena. Si falta uno, 400. */
async function chosenExercises(
  db: DbClient,
  coachId: string,
  days: RoutineDay[],
  theirs: Row[],
): Promise<Map<string, Row>> {
  const ids = [...new Set(days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
  const rows = rowsOf(await db.from('exercises').select(EXERCISE_COLUMNS).in('id', ids));
  const found = new Map(
    rows
      .filter((row) => (row.user_id === null ? Boolean(row.slug) : row.user_id === coachId))
      .map((row): [string, Row] => [String(row.id), row]),
  );
  for (const row of theirs) if (ids.includes(String(row.id))) found.set(String(row.id), row);
  if (ids.some((id) => !found.has(id))) throw new NutritionError(400, 'exercise_not_found');
  return found;
}

/** Lo que viaja de un ejercicio propio para que quien entrena reciba su copia. */
const toCustom = (row: Row) => ({
  id: row.id,
  name: row.name,
  muscleGroups: row.muscle_groups ?? [],
  equipment: row.equipment ?? [],
  unilateral: Boolean(row.unilateral),
  bodyweight: Boolean(row.is_bodyweight),
  primaryMuscles: row.primary_muscles ?? [],
  secondaryMuscles: row.secondary_muscles ?? [],
  instructions: row.instructions ?? [],
});

/** Un cambio solo va sobre lo que este coach mandó y sigue en curso, con los mismos días. */
async function checkUpdate(
  db: DbClient,
  coachId: string,
  clientId: string,
  programId: string,
  weekdays: number[],
): Promise<void> {
  const [program] = rowsOf(
    await db
      .from('programs')
      .select('status,config')
      .eq('id', programId)
      .eq('user_id', clientId)
      .eq('coach_id', coachId),
  );
  if (!program) throw new NutritionError(404, 'program_not_found');
  if (program.status !== 'active') throw new NutritionError(409, 'program_not_active');
  const had = [...((program.config as { weekdays?: number[] } | null)?.weekdays ?? [])].sort((a, b) => a - b);
  if (had.join() !== weekdays.join()) throw new NutritionError(409, 'weekdays_changed');
}

async function withdraw(db: DbClient, linkId: string, now: Date): Promise<void> {
  const { error } = await db
    .from('coach_routines')
    .update({ status: 'withdrawn', decided_at: now.toISOString() })
    .eq('coach_client_id', linkId)
    .eq('status', 'sent');
  if (error) throw failed();
}

/** Repetir el mismo id no manda otra. */
export async function sendRoutine(
  db: DbClient,
  coachId: string,
  clientId: string,
  input: RoutineSend,
): Promise<void> {
  const link = await athleteLink(db, coachId, clientId);
  const saved = async () =>
    rowsOf(
      await db.from('coach_routines').select('id').eq('id', input.id).eq('coach_id', coachId).eq('client_id', clientId),
    ).length > 0;
  // Antes de retirar: un reintento tardío no debe tumbar la que se mandó después.
  if (await saved()) return;
  const weekdays = input.days.map((d) => d.weekday).sort((a, b) => a - b);
  if (input.update) await checkUpdate(db, coachId, clientId, input.update.programId, weekdays);
  const theirs = input.update
    ? await theirOwn(db, input.update.programId, await copiesOf(db, coachId, clientId))
    : [];
  const exercises = await chosenExercises(db, coachId, input.days, theirs);
  const days = input.days.map((day) => ({
    ...day,
    exercises: day.exercises.map((e) => ({ ...e, name: String(exercises.get(e.exerciseId)!.name) })),
  }));
  const { error } = await db.rpc('send_routine', {
    p_id: input.id,
    p_link: link.id,
    p_client: clientId,
    p_name: input.name,
    p_note: input.note,
    p_weeks: input.weeks,
    p_weekdays: weekdays,
    p_days: planDays(days, input.weeks, (id) => {
      const row = exercises.get(id)!;
      return row.user_id === null ? String(row.slug) : `${OWN}${id}`;
    }),
    p_customs: [...exercises.values()].filter((row) => row.user_id === coachId).map(toCustom),
    p_program: input.update?.programId ?? null,
    p_from_week: input.update?.fromWeek ?? null,
  });
  if (!error) return;
  if (error.code === '23505') {
    if (await saved()) return;
    // Otra pantalla mandó una al mismo tiempo.
    throw new NutritionError(409, 'routine_changed');
  }
  // La conexión terminó mientras la mandaba.
  if (error.code === '42501') throw new NutritionError(403, 'forbidden');
  if (error.code === '23514') throw new NutritionError(400, 'routine_too_big');
  throw failed();
}

/** Retira la que no han contestado; sin ninguna no hace nada. */
export async function withdrawRoutine(
  db: DbClient,
  coachId: string,
  clientId: string,
  now: Date = new Date(),
): Promise<void> {
  const link = await athleteLink(db, coachId, clientId);
  await withdraw(db, link.id, now);
}

const DECIDE_ERRORS: Record<string, [number, string]> = {
  PT404: [404, 'routine_not_found'],
  PT409: [409, 'routine_closed'],
};

/** Quien entrena la empieza o la rechaza. `programId` es null al rechazar. */
export async function decideRoutine(
  db: DbClient,
  userId: string,
  { id, accept, startedOn }: { id: string; accept: boolean; startedOn: string },
  now: Date = new Date(),
): Promise<{ programId: string | null }> {
  const read = async () =>
    rowsOf(await db.from('coach_routines').select('status,weekdays').eq('id', id).eq('client_id', userId))[0];
  const routine = await read();
  if (!routine) throw new NutritionError(404, 'routine_not_found');
  if (!accept) {
    const { data, error } = await db
      .from('coach_routines')
      .update({ status: 'declined', decided_at: now.toISOString() })
      .eq('id', id)
      .eq('client_id', userId)
      .eq('status', 'sent')
      .select('id');
    if (error) throw failed();
    // Rechazar dos veces no es un error.
    if (!data?.length && (await read())?.status !== 'declined') throw new NutritionError(409, 'routine_closed');
    return { programId: null };
  }
  const weekdays = (routine.weekdays as number[]).map(Number);
  const order = orderFrom(weekdays, startedOn);
  const { data, error } = await db.rpc('accept_routine', {
    p_id: id,
    p_started_on: startedOn,
    p_order: weekdays.map((weekday) => order.indexOf(weekday) + 1),
  });
  if (error) {
    const known = DECIDE_ERRORS[error.code];
    throw known ? new NutritionError(...known) : failed();
  }
  return { programId: data ? String(data) : null };
}
