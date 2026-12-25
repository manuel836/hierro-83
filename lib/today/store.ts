/** Resumen del día para la pantalla Hoy: una sola petición. */
import type { DbClient } from '../db/client';
import { getTargets, type NutritionTarget } from '../foods/store';
import { briefGoals } from '../goals/store';
import type { GoalBrief } from '../goals/types';
import { fetchAll } from '../history/store';
import { listDayLogs, suggestDayType } from '../nutrition/store';
import { dayStatus, sumDayTotals, type DayStatus, type MacroTotals } from '../nutrition/totals';
import { getNutriReviewSummary, type NutriToday } from '../nutriplan/store';
import { getReview, type ReviewState } from '../planner/store';
import { listPrograms, type ActiveProgram } from '../programs/store';
import { addDays, toLocalDate, weekStartOf, weekStreak } from '../stats/calendar';
import { listWeightPoints } from '../weight/store';

export interface TodaySummary {
  date: string;
  name: string;
  openSession: { id: string; startedAt: string; paused: boolean } | null;
  program: ActiveProgram | null;
  /** Revisión semanal de una rutina personalizada. */
  review: Pick<ReviewState, 'status' | 'week'> | null;
  /** Revisión semanal del plan de alimentación; null sin plan o si falla. */
  nutritionReview: NutriToday | null;
  /** Metas con fecha y cómo van; vacío sin metas o si fallan. */
  goals: GoalBrief[];
  /** Lunes a domingo de la semana en curso. */
  week: Array<{ date: string; trained: boolean }>;
  streakWeeks: number;
  nutrition: { totals: MacroTotals; target: NutritionTarget; status: DayStatus };
  /** Último peso y cambio desde el pesaje de una semana antes o más. */
  weight: {
    kg: number;
    date: string;
    change: { kg: number; since: string } | null;
  } | null;
}

export async function getToday(
  db: DbClient,
  userId: string,
  now: Date = new Date(),
): Promise<TodaySummary> {
  const date = toLocalDate(now);
  const [profile, open, dates, programs, logs, targets, dayType, weights, nutritionReview, goals] =
    await Promise.all([
      db.from('profiles').select('name,email').eq('id', userId),
      db
        .from('workout_sessions')
        .select('id,started_at,status')
        .eq('user_id', userId)
        .in('status', ['active', 'paused']),
      fetchAll(() =>
        db
          .from('workout_sessions')
          .select('id,started_at')
          .eq('user_id', userId)
          .eq('status', 'completed')
          .is('deleted_at', null)
          .order('id'),
      ),
      listPrograms(db, userId),
      listDayLogs(db, userId, date),
      getTargets(db, userId),
      suggestDayType(db, userId, date),
      listWeightPoints(db, userId, { from: addDays(date, -60), to: date }),
      // Es un aviso: si falla (p. ej. sin la tabla), Hoy sigue.
      getNutriReviewSummary(db, userId, now).catch(() => null),
      briefGoals(db, userId, now).catch(() => []),
    ]);
  if (profile.error || open.error) throw new Error('today_failed');

  const active = programs.active;
  const review = active?.config?.planner
    ? await getReview(db, userId, active.id, now)
    : null;

  const me = (profile.data?.[0] ?? {}) as { name?: string; email?: string };
  const trained = dates.map((row) => toLocalDate(String(row.started_at)));
  const trainedDays = new Set(trained);
  const monday = weekStartOf(date);
  const running = ((open.data ?? []) as Record<string, unknown>[])[0];
  const totals = sumDayTotals(logs);
  const target = targets[dayType];
  const last = weights.at(-1);
  const before = last
    ? weights.filter((p) => p.logDate <= addDays(last.logDate, -7)).at(-1)
    : undefined;

  return {
    date,
    // Una cuenta nueva trae como nombre el inicio del correo: no saluda con eso.
    name: me.name && me.name !== me.email?.split('@')[0] ? me.name : '',
    openSession: running
      ? {
          id: String(running.id),
          startedAt: String(running.started_at),
          paused: running.status === 'paused',
        }
      : null,
    program: active,
    review: review && { status: review.status, week: review.week },
    nutritionReview,
    goals,
    week: Array.from({ length: 7 }, (_, i) => {
      const day = addDays(monday, i);
      return { date: day, trained: trainedDays.has(day) };
    }),
    streakWeeks: weekStreak(trained, date),
    nutrition: { totals, target, status: dayStatus(totals, target) },
    weight: last
      ? {
          kg: last.weightKg,
          date: last.logDate,
          change: before
            ? {
                kg: Math.round((last.weightKg - before.weightKg) * 10) / 10,
                since: before.logDate,
              }
            : null,
        }
      : null,
  };
}
