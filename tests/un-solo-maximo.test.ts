/** El mismo entreno da el mismo máximo estimado en toda la app (DECISIONS.md, «un solo número»). */
import { describe, expect, test } from 'vitest';
import { getDesk } from '../lib/coach/routine-store';
import { tooHeavy } from '../lib/coach/routine';
import { getExerciseHistory } from '../lib/exercises/store';
import { estimateWithReserve } from '../lib/prs/brzycki';
import { listPrs } from '../lib/prs/list';
import { recomputePrs } from '../lib/prs/recompute';
import { summarizeSession } from '../lib/sessions/summary';
import { listLiftSets } from '../lib/stats/lifts';
import { liftTrend } from '../lib/stats/powerlifting';
import { fakeDb, type Row } from './fake-db';

const ANA = 'ana';
const COACH = 'memo';
const SQUAT = 'ex-squat';
const AT = '2026-12-28T18:00:00.000Z';
const NOW = new Date('2026-12-30T18:00:00.000Z');

function gym(sets: Row[], plan: Row = {}) {
  const rows = sets.map((set, i) => ({
    id: `s${i}`, client_id: `c${i}`, user_id: ANA, session_id: 'w1', exercise_id: SQUAT, set_index: i, side: 'both',
    weight_kg: 120, reps: 8, rir: null, set_type: 'normal', is_warmup: false, is_pr: false, deleted_at: null, created_at: AT, ...set,
  }));
  const plans = [{ session_id: 'w1', exercise_id: SQUAT, position: 0, planned_sets: null, target_rep_min: null, target_rep_max: null, target_rir: null, ...plan }];
  const db = fakeDb(
    {
      profiles: [{ id: ANA, name: 'Ana', email: 'ana@ejemplo.local' }],
      exercises: [{ id: SQUAT, slug: 'squat', name: 'Sentadilla', user_id: null }],
      coach_clients: [{ id: 'l1', coach_id: COACH, client_id: ANA, status: 'active', checkin_schedule: {} }],
      workout_sessions: [{ id: 'w1', user_id: ANA, status: 'completed', started_at: AT, ended_at: AT, deleted_at: null }],
      sets: rows,
      session_exercises: plans,
      personal_records: [],
      coach_routines: [],
      programs: [],
      program_days: [],
      workout_templates: [],
    },
    ANA,
  );
  return { db: db.client, rows, plans };
}

async function everywhere(sets: Row[], plan?: Row) {
  const { db, rows, plans } = gym(sets, plan);
  const progress = liftTrend(await listLiftSets(db, ANA, new Map([['w1', '2026-12-28']]))).at(-1)?.kg ?? null;
  const exercise = (await getExerciseHistory(db, ANA, SQUAT)).best?.e1rmKg ?? null;
  const coach = (await getDesk(db, COACH, ANA, NOW)).lifts[SQUAT].maxKg;
  await recomputePrs(db, ANA, SQUAT);
  const round = (kg: number | null) => kg && Math.round(kg * 10) / 10;
  const record = round(Math.max(...(await listPrs(db, ANA)).map((pr) => pr.estimatedOneRepMax ?? 0)));
  const summary = round(summarizeSession(rows as never, [], new Map(), plans).perExercise[0].estimatedMaxKg);
  return { progress, exercise, coach, record, summary };
}
const all = (kg: number) => ({ progress: kg, exercise: kg, coach: kg, record: kg, summary: kg });

describe('un solo máximo estimado', () => {
  test('con la reserva anotada', async () => {
    expect(await everywhere([{ rir: 2 }])).toEqual(all(160));
  });

  test('sin anotarla, con la que pedía su programa o su rutina', async () => {
    const planned = { planned_sets: [{ reps: 8, weightKg: 120, rir: 2 }] };
    expect(await everywhere([{}], planned)).toEqual(all(160));
    expect(await everywhere([{}], { target_rep_min: 6, target_rep_max: 8, target_rir: 2 })).toEqual(all(160));
    // No llegó a lo pedido: no se supone nada.
    expect(await everywhere([{ reps: 7 }], planned)).toEqual(all(144));
  });

  test('sin saberla, al fallo, con descensos y con calentamiento', async () => {
    expect(await everywhere([{}])).toEqual(all(149));
    expect(await everywhere([{ set_type: 'failure' }], { target_rep_min: 8, target_rir: 3 })).toEqual(all(149));
    expect(await everywhere([{ weight_kg: 60, reps: 5, is_warmup: true, rir: 4 }, { rir: 0 }])).toEqual(all(149));
  });

  test('la serie que más da no siempre es la más pesada', async () => {
    expect(await everywhere([{ weight_kg: 100, rir: 2 }, { weight_kg: 102.5, reps: 5, rir: 0 }])).toEqual(all(133.3));
  });

  test('de un lado a la vez, izquierda y derecha son la misma serie prevista', async () => {
    const planned_sets = [{ reps: 10, weightKg: 20, rir: 3 }, { reps: 8, weightKg: 24, rir: 2 }, { reps: 6, weightKg: 28, rir: 2 }];
    const sets = planned_sets.map(({ reps, weightKg }, i) => ({ reps, weight_kg: weightKg, set_index: i }));
    const sided = sets.flatMap((set) => [{ ...set, side: 'left' }, { ...set, side: 'right' }]);
    const both = await everywhere(sets, { planned_sets });
    expect(both).toEqual(all(34.8));
    expect(await everywhere(sided, { planned_sets })).toEqual(both);
  });

  test('dos series con el mismo número no se prestan la reserva', async () => {
    const twin = [{ weight_kg: 100, reps: 5, rir: 0, set_index: 0 }, { weight_kg: 60, reps: 5, rir: 4, set_index: 0 }];
    expect(await everywhere(twin)).toEqual(all(112.5));
  });

  test('pasar de 4 en reserva o de 10 repeticiones no infla', () => {
    expect(estimateWithReserve(100, 5, 9)).toBe(estimateWithReserve(100, 5, 4));
    expect(estimateWithReserve(100, 9, 4)).toBe(estimateWithReserve(100, 10, 0));
    expect([estimateWithReserve(100, 12, 0), estimateWithReserve(100, 0, 3)]).toEqual([null, null]);
  });

  test('pedirle lo que acaba de hacer no le avisa al coach que es demasiado', async () => {
    const { coach } = await everywhere([{ rir: 2 }]);
    const cell = { sets: 3, reps: 8, repsMax: null, kg: 120, rir: 2, deload: false };
    expect(tooHeavy(cell, coach)).toBeNull();
    expect(tooHeavy({ ...cell, kg: 130 }, coach)).toBeGreaterThan(160);
  });
});
