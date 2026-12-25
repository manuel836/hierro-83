/** Las series de los tres levantamientos, con la reserva que dejó en cada una. */
import type { DbClient } from '../db/client';
import { fetchAll, inBatches } from '../history/store';
import type { PlannedSet } from '../programs/types';
import { LIFT_EXERCISES, type Lift, type LiftSet } from './powerlifting';

type Row = Record<string, unknown>;

/** Lo que pedía una serie; `repsMax`, si era un rango. */
type Wanted = Pick<PlannedSet, 'reps' | 'repsMax' | 'weightKg' | 'rir'>;

/**
 * Lo que dejó en reserva: lo que anotó o, si no, lo que pedía su programa. Eso último solo si hizo
 * las repeticiones pedidas y con ese peso o menos: suponer de más inflaría su máximo.
 */
export function reserveOf(
  set: { weightKg: number; reps: number; rir: number | null; failed: boolean },
  wanted: Wanted | undefined,
): Pick<LiftSet, 'rir' | 'assumed'> {
  if (set.rir !== null) return { rir: set.rir };
  if (set.failed) return { rir: 0 };
  if (!wanted || wanted.rir == null || set.reps < wanted.reps) return { rir: null };
  if (wanted.weightKg != null && set.weightKg > wanted.weightKg + 1e-9) return { rir: null };
  // Las que hizo de más salieron de la reserva.
  const extra = Math.max(0, set.reps - Math.max(wanted.reps, wanted.repsMax ?? 0));
  return { rir: Math.max(0, wanted.rir - extra), assumed: true };
}

/** Hasta aquí el máximo se estima bien (Reynolds 2006). */
const CLOSE_REPS = 6;
/** Después de estas ya pesa el cansancio. */
const FRESH_SETS = 3;

/**
 * Cuántas más pudo haber hecho, si fue al fallo o anotó 0 o 1 en reserva: la gente deja una más de
 * las que cree (Halperin 2022). null: quedó lejos del límite, o cansada, y no dice lo más que daba.
 */
export function spareOf(set: { reps: number; rir: number | null; failed: boolean }, nth: number): 0 | 1 | null {
  const rir = set.rir ?? (set.failed ? 0 : null);
  if (rir === null || rir > 1 || nth >= FRESH_SETS || set.reps + rir > CLOSE_REPS) return null;
  return set.failed ? 0 : 1;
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
    exercises.map((row): [string, { lift: Lift; variant: boolean }] => {
      const slug = String(row.slug);
      const lift = (Object.keys(LIFT_EXERCISES) as Lift[]).find((one) => LIFT_EXERCISES[one].includes(slug) || also[one] === slug)!;
      return [String(row.id), { lift, variant: also[lift] === slug }];
    }),
  );
  const exerciseIds = [...liftOf.keys()];
  if (!exerciseIds.length || only?.length === 0) return [];

  const load = (table: 'sets' | 'session_exercises') => {
    const run = (batch?: string[]) =>
      fetchAll(() => {
        const base =
          table === 'sets'
            ? db
                .from('sets')
                .select('id,session_id,exercise_id,set_index,weight_kg,reps,rir,set_type,side')
                .eq('user_id', userId)
                .eq('is_warmup', false)
                .is('deleted_at', null)
            : db.from('session_exercises').select('session_id,exercise_id,target_rep_min,target_rep_max,target_rir,planned_sets');
        const mine = base.in('exercise_id', exerciseIds);
        return (batch ? mine.in('session_id', batch) : mine).order('session_id').order('exercise_id').order(table === 'sets' ? 'id' : 'position');
      });
    return only ? inBatches(only, run) : run();
  };
  const [sets, plans] = await Promise.all([load('sets'), load('session_exercises')]);
  /** Con programa, serie por serie; de una rutina, el mismo rango para todas. */
  const wantedOf = new Map(
    plans.map((row): [string, (nth: number) => Wanted | undefined] => {
      const planned = (row.planned_sets ?? []) as PlannedSet[];
      const { target_rep_min: min, target_rep_max: max, target_rir: rir } = row;
      const same = min == null || rir == null ? undefined : { reps: Number(min), repsMax: max == null ? null : Number(max), weightKg: null, rir: Number(rir) };
      return [`${row.session_id}:${row.exercise_id}`, (nth) => (planned.length ? planned[nth] : same)];
    }),
  );

  /** La enésima serie de trabajo se compara con la enésima prevista. */
  const seen = new Map<string, number>();
  return sets
    .filter((row) => dates.has(String(row.session_id)) && row.set_type !== 'drop')
    .sort((a, b) => Number(a.set_index) - Number(b.set_index))
    .map((row: Row): LiftSet => {
      const key = `${row.session_id}:${row.exercise_id}`;
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      const set = {
        weightKg: Number(row.weight_kg),
        reps: Number(row.reps),
        rir: row.rir == null ? null : Number(row.rir),
        failed: row.set_type === 'failure',
      };
      const { lift, variant } = liftOf.get(String(row.exercise_id))!;
      return {
        lift,
        date: dates.get(String(row.session_id))!,
        weightKg: set.weightKg,
        reps: set.reps,
        ...reserveOf(set, wantedOf.get(key)?.(nth)),
        // Con pausa se levanta menos: no dice lo más que daría sin ella.
        spare: variant ? null : spareOf(set, nth),
      };
    });
}
