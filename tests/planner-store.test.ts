/** Cuándo toca la revisión semanal y validación del cuestionario. */
import { describe, expect, test } from 'vitest';
import { weekToReview } from '../lib/planner/store';
import type { PlannerAnswers } from '../lib/planner/types';
import { plannerAnswersSchema, sessionFeedbackSchema } from '../lib/validation/planner';

const days = [1, 1, 2, 2, 3, 3].map((week, i) => ({ week, i }));
const withDone = (done: number) =>
  days.map(({ week }, i) => ({ week, status: i < done ? ('done' as const) : ('pending' as const) }));

describe('weekToReview', () => {
  test('con la semana completa toca ese mismo día', () => {
    const done = [
      { week: 1, date: '2026-12-21' },
      { week: 1, date: '2026-12-23' },
    ];
    expect(weekToReview(withDone(2), done, '2026-12-23')).toBe(1);
  });

  test('a medias espera 7 días desde el primer entreno', () => {
    const done = [{ week: 1, date: '2026-12-21' }];
    expect(weekToReview(withDone(1), done, '2026-12-27')).toBeNull();
    expect(weekToReview(withDone(1), done, '2026-12-28')).toBe(1);
  });

  test('sin entrenos no hay nada que revisar, y la última semana no se revisa', () => {
    expect(weekToReview(withDone(0), [], '2027-02-01')).toBeNull();
    const all = days.map(({ week }) => ({ week, date: '2026-12-21' }));
    expect(weekToReview(withDone(6), all, '2027-02-01')).toBe(2);
  });
});

describe('cuestionario', () => {
  const base: PlannerAnswers = {
    goal: 'hypertrophy',
    experience: 'intermediate',
    daysPerWeek: 4,
    minutes: 60,
    equipment: 'gym',
    age: '18-39',
    recovery: 'good',
    currentVolume: null,
    priorities: ['pecho'],
    soreAreas: [],
    excluded: [],
    unavailable: [],
    missingStations: [],
    favorites: [],
    weekdays: [],
    split: 'auto',
    method: 'auto',
    reps: 'mixed',
    tools: 'mixed',
    supersets: true,
    phase: 'maintenance',
    otherSport: 'none',
    volumePreference: 'normal',
  };

  test('acepta una respuesta completa y rechaza lo que no existe', () => {
    expect(plannerAnswersSchema.safeParse(base).success).toBe(true);
    expect(plannerAnswersSchema.safeParse({ ...base, daysPerWeek: 7 }).success).toBe(false);
    expect(
      plannerAnswersSchema.safeParse({
        ...base,
        priorities: ['pecho', 'espalda', 'hombros', 'core'],
      }).success,
    ).toBe(false);
  });

  test('powerlifting exige los tres máximos y una fecha real', () => {
    const pl = { ...base, goal: 'powerlifting' as const };
    expect(plannerAnswersSchema.safeParse(pl).success).toBe(false);
    const powerlifting = {
      maxes: { squat: 160, 'bench-press': 120, deadlift: 170 },
      focus: null,
      stickingPoint: null,
      deadliftStyle: 'conventional',
      meetDate: '2027-03-07',
    };
    expect(plannerAnswersSchema.safeParse({ ...pl, powerlifting }).success).toBe(true);
    expect(
      plannerAnswersSchema.safeParse({
        ...pl,
        powerlifting: { ...powerlifting, meetDate: '2027-02-30' },
      }).success,
    ).toBe(false);
  });

  test('la metodología es del objetivo y los días elegidos cuadran', () => {
    const ok = (patch: object) => plannerAnswersSchema.safeParse({ ...base, ...patch }).success;
    expect(ok({ method: 'high-volume' })).toBe(true);
    expect(ok({ method: 'undulating' })).toBe(false);
    expect(ok({ weekdays: [0, 1, 3, 4] })).toBe(true);
    expect(ok({ weekdays: [0, 0, 1, 3] })).toBe(false);
    expect(ok({ weekdays: [0, 1] })).toBe(false);
  });

  test('la molestia del entreno va de 0 a 10', () => {
    const feedback = { effort: 'right', energy: 'good', pain: { area: 'knee', level: 11 } };
    expect(sessionFeedbackSchema.safeParse({ feedback }).success).toBe(false);
  });
});
