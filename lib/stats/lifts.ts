/** Las series de los tres levantamientos, con la reserva que dejó en cada una. */
import type { DbClient } from '../db/client';
import { fetchAll, inBatches } from '../history/store';
import { LIFT_EXERCISES, type Lift, type LiftSet } from './powerlifting';
import { withReserve } from './reserve';

export { reserveOf } from './reserve';

type Row = Record<string, unknown>;

const SET_COLUMNS = 'id,session_id,exercise_id,set_index,weight_kg,reps,rir,set_type,side';
const PLAN_COLUMNS = 'session_id,exercise_id,target_rep_min,target_rep_max,target_rir,planned_sets';

/** Lo que pedía cada ejercicio de esos entrenos. */
export const listPlans = (db: DbClient, sessions: string[], exerciseId?: string): Promise<Row[]> =>
  inBatches(sessions, (batch) =>
    fetchAll(() => {
      const plans = db.from('session_exercises').select(PLAN_COLUMNS).in('session_id', batch);
      return (exerciseId ? plans.eq('exercise_id', exerciseId) : plans).order('session_id').order('exercise_id').order('position');
    }),
  );

/** Las series de trabajo con su reserva. Sin `sessions`, de todo su historial. */
export async function listReserves(
  db: DbClient,
  userId: string,
  { exercises, sessions }: { exercises?: string[]; sessions?: string[] },
) {
  const load = (table: 'sets' | 'session_exercises') => {
    const run = (batch?: string[]) =>
      fetchAll(() => {
        const base =
          table === 'sets'
            ? db.from('sets').select(SET_COLUMNS).eq('user_id', userId).eq('is_warmup', false).is('deleted_at', null)
            : db.from('session_exercises').select(PLAN_COLUMNS);
        const mine = exercises ? base.in('exercise_id', exercises) : base;
        return (batch ? mine.in('session_id', batch) : mine).order('session_id').order('exercise_id').order(table === 'sets' ? 'id' : 'position');
      });
    return sessions ? inBatches(sessions, run) : run();
  };
  const [sets, plans] = await Promise.all([load('sets'), load('session_exercises')]);
  return withReserve(sets, plans);
}

/**
 * `dates`: los entrenos que cuentan y su día local. `only`: esos mismos, cuando son pocos, para no
 * traer todo el historial. `also`: variantes que además cuentan, por levantamiento.
 */
export async function listLiftSets(
  db: DbClient,
  userId: string,
  dates: ReadonlyMap<string, string>,
  { only, also = {} }: { only?: string[]; also?: Partial<Record<Lift, string>> } = {},
): Promise<LiftSet[]> {
  const exercises = await fetchAll(() =>
    db
      .from('exercises')
      .select('id,slug')
      .in('slug', [...Object.values(LIFT_EXERCISES).flat(), ...Object.values(also)])
      .order('id'),
  );
  const liftOf = new Map(
    exercises.map((row): [string, Lift] => {
      const slug = String(row.slug);
      return [String(row.id), (Object.keys(LIFT_EXERCISES) as Lift[]).find((one) => LIFT_EXERCISES[one].includes(slug) || also[one] === slug)!];
    }),
  );
  const exerciseIds = [...liftOf.keys()];
  if (!exerciseIds.length || only?.length === 0) return [];

  const sets = await listReserves(db, userId, { exercises: exerciseIds, sessions: only });
  return sets
    .filter(({ row }) => dates.has(String(row.session_id)))
    .map(
      ({ row, nth, reserve }): LiftSet => ({
        lift: liftOf.get(String(row.exercise_id))!,
        date: dates.get(String(row.session_id))!,
        weightKg: Number(row.weight_kg),
        reps: Number(row.reps),
        ...reserve,
        exercise: String(row.exercise_id),
        nth,
      }),
    );
}
