/** La meta de agua: la cuenta, lo que se guarda, sus rutas y lo que llega a la revisión. */
import * as fc from 'fast-check';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { DELETE, GET, PUT } from '../app/api/water/goal/route';
import { getServerClient } from '../lib/db/server';
import { addDays } from '../lib/stats/calendar';
import { waterAnswersSchema, type WaterAnswersInput } from '../lib/validation/wellbeing';
import { getWeek, submitWeek } from '../lib/weekly/store';
import type { WeekAnswers } from '../lib/weekly/types';
import {
  deleteWaterProfile, getRest, getWaterProfile, readWaterGoal, setWaterProfile,
} from '../lib/wellbeing/store';
import {
  isStale, sweatRate, usualWater, USUAL, waterFor, waterGoalOf, waterTurnover,
  type WaterAnswers, type WaterBasics,
} from '../lib/wellbeing/water';
import { fakeDb, type Row } from './fake-db';
import { ago, db, NOW, seed, TODAY, USER } from './weekly-seed';

vi.mock('../lib/db/server', () => ({ getServerClient: vi.fn() }));

const OTHER = 'otra-persona';
const basics: WaterBasics = {
  sex: 'male', age: 30, job: 'sitting', steps: 'unknown', cardio: 'none', trainingDays: 4, trainingMinutes: 60,
};
const said: WaterAnswersInput = { ...USUAL, basics: null, test: null, doctor: null };
const answers: WaterAnswers = { ...said, on: TODAY };

describe('la cuenta', () => {
  test('reproduce los tres ejemplos publicados', () => {
    const who = {
      pal: 1.75, weightKg: 70, sex: 'male' as const, age: 20,
      temperatureC: 10, humidity: 50, altitudeM: 0, development: 0,
    };
    expect(Math.abs(waterTurnover(who) - 3184)).toBeLessThanOrEqual(1);
    expect(Math.abs(waterTurnover({ ...who, sex: 'female', weightKg: 60 }) - 2666)).toBeLessThanOrEqual(1);
    const athlete = { ...who, pal: 2.5, temperatureC: 30, humidity: 90, altitudeM: 2000 };
    expect(Math.abs(waterTurnover(athlete) + 1070 - 7338)).toBeLessThanOrEqual(1);
  });

  const person = fc.record({
    sex: fc.constantFrom('male' as const, 'female' as const, 'unspecified' as const),
    age: fc.integer({ min: 18, max: 100 }),
    job: fc.constantFrom('sitting' as const, 'standing' as const, 'moving' as const, 'heavy' as const),
    steps: fc.constantFrom('unknown' as const, 'under-5k' as const, '5-8k' as const, '8-12k' as const, 'over-12k' as const),
    cardio: fc.constantFrom('none' as const, 'light' as const, 'medium' as const, 'high' as const, 'extreme' as const),
    trainingDays: fc.constantFrom(0 as const, 3 as const, 7 as const),
    trainingMinutes: fc.constantFrom(0 as const, 60 as const, 120 as const),
  });
  const kg = fc.integer({ min: 30, max: 250 });
  const HEAT = ['cool', 'mild', 'hot', 'very-hot'] as const;
  const ALTITUDE = ['sea', 'middle', 'high'] as const;
  const FOOD = ['little', 'some', 'plenty'] as const;
  const base = (w: number, p: WaterBasics, extra: Partial<WaterAnswers> = {}) =>
    waterGoalOf(w, p, { ...answers, ...extra }).baseMl!;

  test('más peso, calor o altitud nunca bajan la meta; más comida con agua nunca la sube', async () => {
    await fc.assert(
      fc.asyncProperty(person, kg, kg, fc.nat(2), fc.nat(1), async (p, a, b, i, j) => {
        expect(base(Math.max(a, b), p)).toBeGreaterThanOrEqual(base(Math.min(a, b), p));
        expect(base(a, p, { heat: HEAT[i + 1] })).toBeGreaterThanOrEqual(base(a, p, { heat: HEAT[i] }));
        expect(base(a, p, { altitude: ALTITUDE[j + 1] })).toBeGreaterThanOrEqual(base(a, p, { altitude: ALTITUDE[j] }));
        expect(base(a, p, { food: FOOD[j + 1] })).toBeLessThanOrEqual(base(a, p, { food: FOOD[j] }));
      }),
    );
  });

  test('siempre entre 1500 y 5000, y el entreno suma 1500 como mucho', async () => {
    await fc.assert(
      fc.asyncProperty(person, fc.integer({ min: 25, max: 350 }), fc.constantFrom(...HEAT), async (p, w, heat) => {
        const goal = waterGoalOf(w, p, { ...answers, heat, sweat: 'plenty' });
        expect(goal.baseMl).toBeGreaterThanOrEqual(1500);
        expect(goal.baseMl).toBeLessThanOrEqual(5000);
        expect(goal.trainingMl).toBeGreaterThanOrEqual(0);
        expect(goal.trainingMl).toBeLessThanOrEqual(1500);
      }),
    );
    const most = { ...basics, trainingMinutes: 120 as const };
    expect(waterGoalOf(80, most, { ...answers, sweat: 'plenty' }).trainingMl).toBe(1500);
  });

  test('sin peso o sin datos, la general', () => {
    expect(waterGoalOf(null, basics, answers)).toEqual({ source: 'general', baseMl: 2000, trainingMl: 0 });
    expect(waterGoalOf(80, null, null)).toEqual({ source: 'general', baseMl: 2750, trainingMl: 0 });
    expect(waterGoalOf(80, null, answers).source).toBe('general');
    expect(waterGoalOf(80, basics, null).source).toBe('plan');
    expect(waterGoalOf(80, null, { ...answers, basics }).source).toBe('quiz');
  });

  test('la del médico manda, con cantidad o sin meta', () => {
    expect(waterGoalOf(80, basics, { ...answers, doctor: 1200 })).toEqual({ source: 'doctor', baseMl: 1200, trainingMl: 0 });
    const ask = waterGoalOf(80, basics, { ...answers, doctor: 'ask' });
    expect(ask).toEqual({ source: 'doctor', baseMl: null, trainingMl: 0 });
    expect([waterFor(ask, true), usualWater(ask, 4)]).toEqual([null, null]);
  });

  test('la prueba de sudor manda sobre lo dicho; la imposible no cuenta', () => {
    const test = { beforeKg: 80, afterKg: 79, drankMl: 500, minutes: 60 };
    expect(sweatRate(test)).toBeCloseTo(1.5);
    expect(waterGoalOf(80, basics, { ...answers, sweat: 'little', test }).trainingMl).toBe(1500);
    for (const wrong of [{ ...test, afterKg: 82 }, { ...test, beforeKg: 85 }]) {
      expect(sweatRate(wrong)).toBeNull();
      expect(waterGoalOf(80, basics, { ...answers, test: wrong }).trainingMl).toBe(500);
    }
  });

  test('sin días de entreno no hay extra', () => {
    expect(waterGoalOf(80, { ...basics, trainingDays: 0 }, answers).trainingMl).toBe(0);
  });

  test('pregunta otra vez a los 90 días, nunca con la del médico', () => {
    expect(isStale({ ...answers, on: addDays(TODAY, -89) }, TODAY)).toBe(false);
    expect(isStale({ ...answers, on: addDays(TODAY, -90) }, TODAY)).toBe(true);
    for (const doctor of ['ask', 1500] as const) {
      expect(isStale({ ...answers, doctor, on: addDays(TODAY, -400) }, TODAY)).toBe(false);
    }
    expect(isStale(null, TODAY)).toBe(false);
  });

  test('lo que se acepta', () => {
    const ok = (extra: object) => waterAnswersSchema.safeParse({ ...said, ...extra }).success;
    const test_ = { beforeKg: 80, afterKg: 79, drankMl: 500, minutes: 60 };
    expect([ok({}), ok({ basics }), ok({ test: test_ }), ok({ doctor: 'ask' }), ok({ doctor: 500 })]).toEqual(Array(5).fill(true));
    for (const extra of [
      { on: TODAY }, { heat: 'warm' }, { doctor: 499 }, { doctor: 6001 }, { doctor: 1000.5 }, { reason: 'riñón' },
      { basics: { ...basics, age: 17 } }, { basics: { ...basics, age: 101 } }, { basics: { ...basics, weightKg: 80 } },
      { test: { ...test_, afterKg: 73 } }, { test: { ...test_, beforeKg: 351, afterKg: 350 } },
      { test: { ...test_, drankMl: 5001 } }, { test: { ...test_, minutes: 14 } },
    ]) {
      expect(ok(extra), JSON.stringify(extra)).toBe(false);
    }
  });
});

const weight = (kg: number, user = USER): Row => ({ id: `w-${user}`, user_id: user, log_date: ago(1), weight_kg: kg });
const profile = (value: unknown, user = USER): Row => ({ user_id: user, answers: value });
const plan = (status = 'active'): Row => ({
  id: 'p', user_id: USER, status, started_on: ago(10), created_at: '2026-11-01', updated_at: 'v1', answers: basics, state: {},
});

/** Como contesta el Data API cuando algo falla en `water_profiles`. */
function failing(code: string, rows: Record<string, Row[]> = {}) {
  const { client, tables } = fakeDb(rows, USER);
  const from = client.from.bind(client);
  const failed = Promise.resolve({ data: null, error: { code } });
  const broken: object = new Proxy(
    {},
    { get: (_, key) => (key === 'then' ? failed.then.bind(failed) : () => broken) },
  );
  client.from = ((table: string) => (table === 'water_profiles' ? broken : from(table))) as typeof client.from;
  return { client, tables };
}

describe('guardar y leer', () => {
  test('una fila por persona, con la fecha de México, y cada quien la suya', async () => {
    const { client, tables } = fakeDb({ water_profiles: [profile({ ...answers, doctor: 'ask' }, OTHER)] }, USER);
    expect(await getWaterProfile(client, USER)).toBeNull();
    // Las 2 a. m. UTC todavía son el día anterior en México.
    await setWaterProfile(client, USER, said, new Date('2026-12-20T02:00:00Z'));
    await setWaterProfile(client, USER, { ...said, heat: 'hot' }, new Date('2026-12-20T02:00:00Z'));
    expect(tables.water_profiles).toHaveLength(2);
    expect(await getWaterProfile(client, USER)).toEqual({ ...said, heat: 'hot', on: '2026-12-19' });
    await deleteWaterProfile(client, USER);
    expect(tables.water_profiles.map((row) => row.user_id)).toEqual([OTHER]);
  });

  test('una respuesta corrupta cuenta como sin contestar', async () => {
    for (const bad of [{}, { ...answers, heat: 'lava' }, said, null]) {
      const { client } = fakeDb({ water_profiles: [profile(bad)] }, USER);
      expect(await getWaterProfile(client, USER)).toBeNull();
    }
  });

  test('si su plan lleva un cuidado de salud, no hay meta hasta que conteste', async () => {
    const read = (care: object, saved: Row[] = []) => {
      const careful = { ...plan(), answers: { ...basics, weightKg: 80, ...care } };
      return readWaterGoal(fakeDb({ nutrition_plans: [careful], water_profiles: saved }, USER).client, USER, TODAY);
    };
    for (const care of [{ gentle: true }, { lowSodium: true }]) {
      expect((await read(care)).goal).toEqual({ source: 'check', baseMl: null, trainingMl: 0 });
      expect((await read(care, [profile(answers)])).goal.source).toBe('quiz');
    }
    expect((await read({ gentle: false })).goal.source).toBe('plan');
  });

  test('al dejar el plan de comida su meta no cambia', async () => {
    const { client, tables } = fakeDb({ nutrition_plans: [plan()], body_weight_logs: [weight(80)] }, USER);
    const { on: _on, ...input } = answers;
    await setWaterProfile(client, USER, { ...input, basics: null }, NOW);
    const before = (await readWaterGoal(client, USER, TODAY)).goal;
    tables.nutrition_plans[0].status = 'archived';
    expect((await readWaterGoal(client, USER, TODAY)).goal).toEqual(before);
  });

  test('si no se puede leer el plan y no ha contestado, no se inventa una meta', async () => {
    const broken = (rows: Record<string, Row[]>) => {
      const { client } = fakeDb({ body_weight_logs: [weight(80)], ...rows }, USER);
      const from = client.from.bind(client);
      client.from = ((table: string) => {
        if (table === 'nutrition_plans') throw new Error('caída');
        return from(table);
      }) as typeof client.from;
      return readWaterGoal(client, USER, TODAY);
    };
    await expect(broken({})).rejects.toThrow('water_plan_failed');
    expect((await broken({ water_profiles: [profile({ ...answers, basics })] })).goal.source).toBe('quiz');
    expect((await broken({ water_profiles: [profile({ ...answers, doctor: 'ask' })] })).goal.baseMl).toBeNull();
  });

  test('dañada o de otra versión, lo de su médico se respeta', async () => {
    const goal = async (saved: object) =>
      (await readWaterGoal(fakeDb({ water_profiles: [profile(saved as WaterAnswers)] }, USER).client, USER, TODAY)).goal;
    expect(await goal({ ...answers, heat: 'otro', doctor: 1200 })).toEqual({ source: 'doctor', baseMl: 1200, trainingMl: 0 });
    expect((await goal({ doctor: 'ask' })).baseMl).toBeNull();
    // Una cantidad que no se entiende no se sustituye por la nuestra.
    expect((await goal({ ...answers, doctor: 99_999 })).baseMl).toBeNull();
  });

  test('usa el plan activo y el último peso', async () => {
    const seeded = { nutrition_plans: [plan()], body_weight_logs: [weight(80)] };
    const read = await readWaterGoal(fakeDb(seeded, USER).client, USER, TODAY);
    expect(read).toEqual({
      goal: waterGoalOf(80, basics, null), answers: null, plan: basics, weightKg: 80, stale: false,
    });
    const rest = await getRest(fakeDb(seeded, USER).client, USER, NOW);
    expect(rest.water).toMatchObject({ goalMl: read.goal.baseMl, trainingMl: 500, source: 'plan' });
    // Sin pesarse todavía, vale el peso con que armó el plan; uno archivado no presta nada.
    const heavy = { ...plan(), answers: { ...basics, weightKg: 95 } };
    const unweighed = await readWaterGoal(fakeDb({ nutrition_plans: [heavy] }, USER).client, USER, TODAY);
    expect(unweighed).toMatchObject({ weightKg: 95, goal: waterGoalOf(95, basics, null) });
    expect((await readWaterGoal(fakeDb({ nutrition_plans: [plan('archived')] }, USER).client, USER, TODAY)).weightKg).toBeNull();
    const stopped = { ...seeded, nutrition_plans: [plan('archived')] };
    expect((await readWaterGoal(fakeDb(stopped, USER).client, USER, TODAY)).plan).toBeNull();
  });

  test('sin la tabla calcula sin cuestionario', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      const { client } = failing(code, { body_weight_logs: [weight(80)] });
      expect(await getWaterProfile(client, USER)).toBeNull();
      expect((await getRest(client, USER, NOW)).water).toMatchObject({ goalMl: 2750, source: 'general' });
      await expect(deleteWaterProfile(client, USER)).resolves.toBeUndefined();
    }
  });

  test('con otro error no calcula una meta', async () => {
    const { client } = failing('08006', { body_weight_logs: [weight(80)] });
    await expect(getWaterProfile(client, USER)).rejects.toThrow();
    await expect(getRest(client, USER, NOW)).rejects.toThrow();
    await expect(deleteWaterProfile(client, USER)).rejects.toThrow();
  });
});

describe('/api/water/goal', () => {
  const use = (client: unknown) => vi.mocked(getServerClient).mockReturnValue(client as never);
  const put = (body: unknown) =>
    PUT(new Request('http://x/api/water/goal', { method: 'PUT', body: JSON.stringify(body) }));
  beforeEach(() => vi.mocked(getServerClient).mockReset());

  test('guarda, lee y vuelve a lo automático', async () => {
    const { client, tables } = fakeDb({ body_weight_logs: [weight(80)] }, USER);
    use(client);
    const saved = await put({ ...said, basics, doctor: 1800 });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      answers: { doctor: 1800, on: expect.any(String) },
      goal: { source: 'doctor', baseMl: 1800, trainingMl: 0 },
    });
    expect(await (await GET()).json()).toMatchObject({ plan: null, weightKg: 80, goal: { baseMl: 1800 } });
    expect(await (await DELETE()).json()).toEqual({ goal: { source: 'general', baseMl: 2750, trainingMl: 0 } });
    expect(tables.water_profiles).toEqual([]);
  });

  test('400, 401, 500 y 503', async () => {
    use(fakeDb({}, USER).client);
    expect((await put({ ...said, doctor: 10 })).status).toBe(400);
    use(fakeDb({}, null).client);
    expect([(await GET()).status, (await put(said)).status, (await DELETE()).status]).toEqual([401, 401, 401]);
    use(failing('PGRST205').client);
    const early = await put(said);
    expect([early.status, await early.json()]).toEqual([503, { error: 'not_ready' }]);
    expect((await GET()).status).toBe(200);
    use(failing('08006').client);
    expect([(await GET()).status, (await put(said)).status]).toEqual([500, 500]);
  });
});

describe('revisión semanal', () => {
  const drank = [1, 2, 3, 4].map((i) => ({ id: `a${i}`, user_id: USER, log_date: ago(i), ml: 1000 }));
  const hungry: WeekAnswers = {
    energy: 'good', sleep: 'good', motivation: 'high', stillSore: [], pain: [], timeOk: true,
    adherence: 'most', hunger: 'high', obstacle: 'none', waterShift: false, signs: [],
  };
  const review = async (doctor: WaterAnswers['doctor']) => {
    const { client } = db({ ...seed({}), water_logs: drank, water_profiles: [profile({ ...answers, doctor })] });
    const view = await getWeek(client, USER, NOW);
    const sent = (half: typeof view.training) => half && { id: half.id, week: half.week };
    const out = await submitWeek(
      client, USER, { training: sent(view.training), nutrition: sent(view.nutrition), answers: hungry }, NOW,
    );
    return { facts: view.facts, ids: out.suggestions.map((one) => one.suggestion.id) };
  };

  test('sin meta se escribe el dato, sin consejo', async () => {
    const out = await review('ask');
    expect(out.facts.at(-1)).toEqual({ id: 'water', text: 'Tomaste 1\u00a0L de agua al día en promedio (4 días).' });
    expect(out.ids).not.toContain('water');
  });

  test('el consejo que ya estaba guardado se quita si después limita sus líquidos', async () => {
    const { client, tables } = db({ ...seed({}), water_logs: drank, water_profiles: [profile(answers)] });
    const view = await getWeek(client, USER, NOW);
    const sent = (half: typeof view.training) => half && { id: half.id, week: half.week };
    await submitWeek(client, USER, { training: sent(view.training), nutrition: sent(view.nutrition), answers: hungry }, NOW);
    const shown = async () => (await getWeek(client, USER, NOW)).suggestions.map((one) => one.suggestion.id);
    expect(await shown()).toContain('water');
    for (const doctor of ['ask', 1500] as const) {
      tables.water_profiles = [profile({ ...answers, doctor })];
      expect(await shown()).not.toContain('water');
    }
  });

  test('con la cantidad de su médico tampoco se aconseja tomar más', async () => {
    expect((await review(2500)).ids).not.toContain('water');
  });

  test('con meta, el consejo sigue saliendo', async () => {
    expect((await review(null)).ids).toContain('water');
  });
});
