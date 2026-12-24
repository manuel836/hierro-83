/**
 * Estadísticas de fuerza y volumen del usuario. El volumen cubre las
 * últimas `weeks` semanas; las tendencias y el total, todo el historial.
 */
import type { DbClient } from '../db/client';
import { fetchAll, inBatches } from '../history/store';
import { addDays, toLocalDate, weekStartOf } from './calendar';
import {
  LIFT_SLUGS,
  liftTrend,
  totalOf,
  type Lift,
  type LiftPoint,
  type Total,
} from './powerlifting';
import { weeklySetsByGroup, type ExerciseMuscles, type WeeklySets } from './volume';

export interface Stats {
  weeklySets: WeeklySets[];
  lifts: Record<Lift, LiftPoint[]>;
  total: Total | null;
  bodyweightKg: number | null;
}

export async function getStats(
  db: DbClient,
  userId: string,
  weeks: number,
  now: Date = new Date(),
): Promise<Stats> {
  const current = weekStartOf(toLocalDate(now));
  const weekStarts = Array.from({ length: weeks }, (_, i) =>
    addDays(current, -7 * (weeks - 1 - i)),
  );

  const sessions = await fetchAll(() =>
    db
      .from('workout_sessions')
      .select('id,started_at')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .is('deleted_at', null)
      .order('id'),
  );
  const dates = new Map(
    sessions.map((s) => [String(s.id), toLocalDate(String(s.started_at))]),
  );

  const recent = [...dates].filter(([, d]) => d >= weekStarts[0]).map(([id]) => id);
  const sets = await inBatches(recent, (batch) =>
    fetchAll(() =>
      db
        .from('sets')
        .select('id,session_id,exercise_id,is_warmup')
        .eq('user_id', userId)
        .in('session_id', batch)
        .eq('is_warmup', false)
        .is('deleted_at', null)
        .order('id'),
    ),
  );
  const muscleRows = await inBatches(
    [...new Set(sets.map((s) => String(s.exercise_id)))],
    (batch) =>
      fetchAll(() =>
        db
          .from('exercises')
          .select('id,primary_muscles,secondary_muscles,muscle_groups')
          .in('id', batch)
          .order('id'),
      ),
  );
  const weeklySets = weeklySetsByGroup(
    sets.map((s) => ({
      exerciseId: String(s.exercise_id),
      date: dates.get(String(s.session_id))!,
      isWarmup: Boolean(s.is_warmup),
    })),
    new Map(muscleRows.map((r) => [String(r.id), r as ExerciseMuscles])),
    weekStarts,
  );

  const liftExercises = await fetchAll(() =>
    db
      .from('exercises')
      .select('id,slug')
      .in('slug', Object.values(LIFT_SLUGS))
      .order('id'),
  );
  const liftSets = liftExercises.length
    ? await fetchAll(() =>
        db
          .from('sets')
          .select('id,session_id,exercise_id,weight_kg,reps')
          .eq('user_id', userId)
          .in('exercise_id', liftExercises.map((e) => String(e.id)))
          .eq('is_warmup', false)
          .is('deleted_at', null)
          .order('id'),
      )
    : [];
  const trend = (lift: Lift) => {
    const ids = new Set(
      liftExercises.filter((e) => e.slug === LIFT_SLUGS[lift]).map((e) => e.id),
    );
    return liftTrend(
      liftSets.flatMap((s) => {
        const date = dates.get(String(s.session_id));
        return date && ids.has(s.exercise_id)
          ? [{ date, weightKg: Number(s.weight_kg), reps: Number(s.reps) }]
          : [];
      }),
    );
  };
  const lifts = {
    squat: trend('squat'),
    bench: trend('bench'),
    deadlift: trend('deadlift'),
  };

  const { data: weights, error } = await db
    .from('body_weight_logs')
    .select('weight_kg,log_date')
    .eq('user_id', userId)
    .order('log_date', { ascending: false })
    .limit(1);
  if (error) throw new Error('stats_failed');
  const latest = ((weights ?? []) as Record<string, unknown>[])[0];

  return {
    weeklySets,
    lifts,
    total: totalOf(lifts),
    bodyweightKg: latest ? Number(latest.weight_kg) : null,
  };
}
