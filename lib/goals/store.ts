/** Las metas en la base, y con qué se mide cada una. */
import type { DbClient } from '../db/client';
import { fetchAll } from '../history/store';
import type { ProgramConfig } from '../programs/types';
import { ApiError } from '../sessions/store';
import { addDays, toLocalDate } from '../stats/calendar';
import { listLiftSets } from '../stats/lifts';
import type { LiftSet } from '../stats/powerlifting';
import { bestToday, CYCLE_DAYS, viewGoal } from './progress';
import { LIFTS, type Goal, type GoalBrief, type GoalsState, type Lift } from './types';

type Row = Record<string, unknown>;
/** Levantarla con pausa también la cumple. */
const ALSO = { bench: 'paused-bench-press' } as const;

async function listGoals(db: DbClient, userId: string): Promise<Goal[]> {
  const { data, error } = await db.from('lift_goals').select('lift,target_kg,due_on,set_on').eq('user_id', userId);
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Row[])
    .map((row) => ({
      lift: row.lift as Lift,
      targetKg: Number(row.target_kg),
      dueOn: String(row.due_on),
      setOn: String(row.set_on),
    }))
    .sort((a, b) => LIFTS.indexOf(a.lift) - LIFTS.indexOf(b.lift));
}

/** Las series desde ese día, sin traer todo el historial. */
async function setsSince(db: DbClient, userId: string, from: string): Promise<LiftSet[]> {
  const sessions = await fetchAll(() =>
    db
      .from('workout_sessions')
      .select('id,started_at')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      // Un día de más: `started_at` va en UTC y el día que cuenta es el local.
      .gte('started_at', `${addDays(from, -1)}T00:00:00Z`)
      .order('id'),
  );
  const dates = new Map(sessions.map((row) => [String(row.id), toLocalDate(String(row.started_at))]));
  return listLiftSets(db, userId, dates, { only: [...dates.keys()], also: ALSO });
}

/** Con todas las series desde un ciclo antes de la meta más vieja. */
async function measure(db: DbClient, userId: string, goals: Goal[], today: string) {
  const oldest = goals.reduce((day, { setOn }) => (setOn < day ? setOn : day), today);
  const sets = await setsSince(db, userId, addDays(oldest, -CYCLE_DAYS));
  const of = (lift: Lift) => sets.filter((set) => set.lift === lift);
  return { of, views: goals.map((goal) => viewGoal(goal, of(goal.lift), today)) };
}

export async function getGoals(db: DbClient, userId: string, now: Date = new Date()): Promise<GoalsState> {
  const today = toLocalDate(now);
  const [{ of, views }, weight, program] = await Promise.all([
    listGoals(db, userId).then((goals) => measure(db, userId, goals, today)),
    db
      .from('body_weight_logs')
      .select('weight_kg,log_date')
      .eq('user_id', userId)
      .order('log_date', { ascending: false })
      .limit(1),
    db.from('programs').select('config').eq('user_id', userId).eq('status', 'active').limit(1),
  ]);
  if (weight.error || program.error) throw new ApiError(500, 'server_error');
  const latest = ((weight.data ?? []) as Row[])[0];
  const config = ((program.data ?? []) as { config?: Partial<ProgramConfig> | null }[])[0]?.config;
  const meetOn = config?.planner?.powerlifting?.meetDate ?? null;
  const nowOf = (lift: Lift) => bestToday(of(lift), today);
  return {
    today,
    goals: views,
    now: { squat: nowOf('squat'), bench: nowOf('bench'), deadlift: nowOf('deadlift') },
    bodyweightKg: latest ? Number(latest.weight_kg) : null,
    meetOn: meetOn && meetOn > today ? meetOn : null,
  };
}

/** Para Hoy: sin metas es una sola consulta. */
export async function briefGoals(db: DbClient, userId: string, now: Date = new Date()): Promise<GoalBrief[]> {
  const goals = await listGoals(db, userId);
  if (!goals.length) return [];
  const { views } = await measure(db, userId, goals, toLocalDate(now));
  return views.map(({ points: _, ...brief }) => brief);
}

/** Una por levantamiento: la nueva reemplaza a la anterior y cuenta desde hoy. */
export async function saveGoal(
  db: DbClient,
  userId: string,
  goal: Pick<Goal, 'lift' | 'targetKg' | 'dueOn'>,
  now: Date = new Date(),
): Promise<void> {
  const { error } = await db.from('lift_goals').upsert(
    {
      user_id: userId,
      lift: goal.lift,
      target_kg: goal.targetKg,
      due_on: goal.dueOn,
      set_on: toLocalDate(now),
      updated_at: now.toISOString(),
    },
    { onConflict: 'user_id,lift' },
  );
  if (error) throw new ApiError(500, 'server_error');
}

export async function deleteGoal(db: DbClient, userId: string, lift: Lift): Promise<void> {
  const { error } = await db.from('lift_goals').delete().eq('user_id', userId).eq('lift', lift);
  if (error) throw new ApiError(500, 'server_error');
}
