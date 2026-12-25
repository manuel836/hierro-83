/** Plan de alimentación: validación, store contra una base falsa y el aviso de Hoy. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { applyNutriSuggestions } from '../lib/nutriplan/apply';
import { toAnswers } from '../lib/nutriplan/draft';
import { reviewNutrition } from '../lib/nutriplan/review';
import {
  createNutriPlan,
  decideNutriReview,
  getNutriPlan,
  getNutriReview,
  logMenuMeal,
  markNutriFood,
  stopNutriPlan,
  submitNutriReview,
} from '../lib/nutriplan/store';
import { registeredIds } from '../lib/nutriplan/ate';
import type { MenuMeal, NutriSuggestion, NutriWeekAnswers } from '../lib/nutriplan/types';
import { seenOf } from '../lib/reviews';
import { getToday } from '../lib/today/store';
import {
  nutriAnswersSchema,
  nutriCreateSchema,
  nutriMealLogSchema,
} from '../lib/validation/nutriplan';
import { fakeDb, type Row } from './fake-db';

// La revisión y su aplicación tienen sus propias pruebas.
vi.mock('../lib/nutriplan/review', () => ({ reviewNutrition: vi.fn() }));
vi.mock('../lib/nutriplan/apply', () => ({ applyNutriSuggestions: vi.fn() }));

const USER = '11111111-1111-4111-8111-111111111111';
const PLAN = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-24T18:00:00Z');
const answers = toAnswers({
  goal: 'lose',
  sex: 'male',
  ageText: '30',
  heightText: '175',
  weightText: '85',
  trainingDays: 4,
  trainingMinutes: 60,
});

const planRow = (patch: Row = {}): Row => ({
  id: PLAN,
  user_id: USER,
  status: 'active',
  started_on: '2026-12-16',
  created_at: '2026-12-16T12:00:00Z',
  updated_at: '2026-12-16T12:00:00.123456+00:00',
  answers,
  state: { maintenance: 2700, source: 'formula', caloriesSince: '2026-12-16', break: null },
  ...patch,
});

function db(seed: Record<string, Row[]> = {}, rpcResult: unknown = { data: true, error: null }) {
  const fake = fakeDb(seed, USER);
  const rpc = vi.fn(async (_name: string, _args: Row) => rpcResult);
  const client = Object.assign(fake.client, { rpc }) as unknown as Parameters<
    typeof getNutriPlan
  >[0];
  return { client, rpc, tables: fake.tables };
}

const suggestion: NutriSuggestion = {
  id: 'keep',
  kind: 'keep',
  title: 'Sigue igual',
  reason: { title: '', text: '', evidence: [] },
};
const week: NutriWeekAnswers = {
  adherence: 'most',
  hunger: 'ok',
  energy: 'good',
  strength: 'same',
  obstacle: 'none',
  waterShift: false,
  signs: [],
};

beforeEach(() => {
  vi.mocked(reviewNutrition).mockReset().mockReturnValue([suggestion]);
  vi.mocked(applyNutriSuggestions).mockReset();
});

describe('validación', () => {
  const ok = (patch: object) => nutriAnswersSchema.safeParse({ ...answers, ...patch }).success;

  test('acepta lo que arma el cuestionario y deja pasar a un menor para explicarle', () => {
    expect(ok({})).toBe(true);
    expect(ok({ age: 16 })).toBe(true);
  });

  test('rechaza límites, listas repetidas, alimentos y campos que no existen', () => {
    expect(ok({ age: 13 })).toBe(false);
    expect(ok({ age: 30.5 })).toBe(false);
    expect(ok({ weightKg: 251 })).toBe(false);
    expect(ok({ excluded: ['no-existe'] })).toBe(false);
    expect(ok({ excluded: ['limon', 'limon'] })).toBe(false);
    expect(ok({ allergens: ['egg', 'egg'] })).toBe(false);
    expect(ok({ meet: { date: '2027-02-30', limitKg: 80 } })).toBe(false);
    expect(ok({ diagnostico: 'x' })).toBe(false);
  });

  test('crear no reemplaza si no se pide, y una comida lleva de 1 a 3000 g', () => {
    const create = nutriCreateSchema.parse({ id: PLAN, answers, startedOn: '2026-12-24' });
    expect(create.replace).toBe(false);
    const meal = (grams: number) =>
      nutriMealLogSchema.safeParse({
        date: '2026-12-24',
        meal: 'comida',
        items: [{ slug: 'limon', grams }],
        requestId: PLAN,
      }).success;
    expect([meal(0), meal(1), meal(3000), meal(3001)]).toEqual([false, true, true, false]);
  });
});

describe('crear y leer', () => {
  const input = { id: PLAN, answers, startedOn: '2026-12-24', replace: false };

  test('las metas salen del servidor y van a la función SQL', async () => {
    const { client, rpc, tables } = db();
    rpc.mockImplementation(async () => {
      tables.nutrition_plans = [planRow({ started_on: '2026-12-24' })];
      return { data: PLAN, error: null };
    });
    const plan = await createNutriPlan(client, USER, input, NOW);
    expect(plan.id).toBe(PLAN);
    expect(plan.review).toEqual({ status: 'none', week: null });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe('create_nutrition_plan');
    expect(args).toMatchObject({ p_id: PLAN, p_user: USER, p_replace: false });
    const targets = args.p_targets as { default: { kcal: number } };
    expect(targets.default.kcal).toBeGreaterThanOrEqual(1500);
    expect(targets.default.kcal).toBeLessThan((args.p_state as { maintenance: number }).maintenance);
  });

  test('lo que no se puede armar es 422 con su código y no toca la base', async () => {
    const { client, rpc } = db();
    await expect(
      createNutriPlan(client, USER, { ...input, answers: { ...answers, age: 16 } }, NOW),
    ).rejects.toMatchObject({ status: 422, code: 'under_age' });
    await expect(
      createNutriPlan(client, USER, { ...input, startedOn: '2026-12-22' }, NOW),
    ).rejects.toMatchObject({ status: 422, code: 'invalid_start_date' });
    expect(rpc).not.toHaveBeenCalled();
  });

  test('con otro plan activo responde 409', async () => {
    const { client } = db({}, { data: null, error: { code: 'PT409' } });
    await expect(createNutriPlan(client, USER, input, NOW)).rejects.toMatchObject({
      status: 409,
      code: 'active_plan_exists',
    });
  });

  test('el arranque trae peso de la semana, rutina y último plan', async () => {
    const { client } = db({
      nutrition_plans: [planRow({ status: 'archived' })],
      body_weight_logs: [
        { user_id: USER, log_date: '2026-11-30', weight_kg: 90 },
        { user_id: USER, log_date: '2026-12-20', weight_kg: 84 },
        { user_id: USER, log_date: '2026-12-23', weight_kg: 85 },
      ],
      programs: [
        {
          id: 'prog',
          user_id: USER,
          slug: 'personal-powerlifting',
          status: 'active',
          config: {
            trainingMax: {},
            planner: {
              daysPerWeek: 4,
              minutes: 75,
              experience: 'intermediate',
              recovery: 'good',
              powerlifting: { meetDate: '2027-03-07' },
            },
          },
        },
      ],
    });
    const { plan, start } = await getNutriPlan(client, USER, NOW);
    expect(plan).toBeNull();
    expect(start.weightKg).toBe(84.5);
    expect(start.measured).toBeNull();
    expect(start.training).toEqual({
      trainingDays: 4,
      trainingMinutes: 75,
      experience: 'mid',
      sleep: '7-plus',
    });
    expect(start.meetDate).toBe('2027-03-07');
    expect(start.last).toEqual(answers);
    expect(start.currentTargets?.default.kcal).toBeGreaterThan(0);
  });

  test('un dato opcional que falla no tumba lo demás', async () => {
    const { client } = db();
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      if (table === 'body_weight_logs') throw new Error('sin tabla');
      return from(table);
    }) as typeof client.from;
    const { start } = await getNutriPlan(client, USER, NOW);
    expect(start.weightKg).toBeNull();
    expect(start.currentTargets).not.toBeNull();
  });
});

describe('alimentos y menú', () => {
  test('marcar en un plan que no existe es 404', async () => {
    const { client, rpc } = db({}, { data: false, error: null });
    await expect(
      markNutriFood(client, USER, { planId: PLAN, slug: 'limon', list: 'excluded', on: true }),
    ).rejects.toMatchObject({ status: 404 });
    expect(rpc).toHaveBeenCalledWith('mark_nutrition_food', {
      p_plan: PLAN,
      p_slug: 'limon',
      p_list: 'excluded',
      p_on: true,
    });
  });

  const foods: Row[] = [
    { id: 'f-limon', user_id: null, slug: 'limon', name: 'Limón', serving_g: 100, kcal: 30, protein_g: 1, carbs_g: 10, fat_g: 0 },
  ];
  const meal = {
    date: '2026-12-24',
    meal: 'comida' as const,
    items: [{ slug: 'limon', grams: 134 }],
    requestId: PLAN,
  };

  test('registra por porciones y repetir la petición no duplica', async () => {
    const { client, tables } = db({ foods });
    expect(await logMenuMeal(client, USER, meal)).toBe(1);
    await logMenuMeal(client, USER, meal);
    expect(tables.food_logs).toHaveLength(1);
    expect(tables.food_logs[0]).toMatchObject({ servings: 1.34, kcal: 40.2, meal: 'comida' });
  });

  test('el teléfono sabe cuáles registros salieron del menú', async () => {
    const { client, tables } = db({ foods });
    await logMenuMeal(client, USER, meal);
    const state = {
      logged: { comida: { items: meal.items } as MenuMeal, cena: { items: meal.items } as MenuMeal },
      requests: { comida: { key: '', id: meal.requestId, meal: 'comida' as const } },
    };
    expect([...(await registeredIds(state))]).toEqual([[tables.food_logs[0].client_id, 'comida']]);
    expect((await registeredIds({})).size).toBe(0);
  });

  test('si falta un alimento en la biblioteca no guarda nada', async () => {
    const { client, tables } = db({ foods });
    const items = [...meal.items, { slug: 'salsa-verde', grams: 30 }];
    await expect(logMenuMeal(client, USER, { ...meal, items })).rejects.toMatchObject({
      status: 409,
      code: 'food_missing',
    });
    expect(tables.food_logs ?? []).toHaveLength(0);
  });
});

describe('revisión semanal', () => {
  const log = (log_date: string, kcal: number, deleted_at: string | null = null): Row => ({
    user_id: USER,
    log_date,
    kcal,
    protein_g: 10,
    deleted_at,
  });
  const seed = () => ({
    nutrition_plans: [planRow()],
    food_logs: [
      log('2026-12-23', 500),
      log('2026-12-23', 700),
      log('2026-12-23', 900, '2026-12-23T00:00:00Z'),
      // Hoy está a medias y no cuenta.
      log('2026-12-24', 300),
    ],
  });

  test('toca desde los 7 días', async () => {
    const early = db({ nutrition_plans: [planRow({ started_on: '2026-12-18' })] });
    expect(await getNutriReview(early.client, USER, PLAN, NOW)).toMatchObject({ status: 'none' });
    const due = db({ nutrition_plans: [planRow({ started_on: '2026-12-17' })] });
    expect(await getNutriReview(due.client, USER, PLAN, NOW)).toMatchObject({
      status: 'questions',
      week: 1,
    });
  });

  test('responder guarda sugerencias y pasa los días registrados sin lo borrado', async () => {
    const { client, tables } = db(seed());
    const state = await submitNutriReview(client, USER, PLAN, { week: 1, answers: week }, NOW);
    expect(state).toMatchObject({ status: 'suggestions', suggestions: [suggestion] });
    expect(vi.mocked(reviewNutrition).mock.calls[0][0].intake).toEqual([
      { date: '2026-12-23', kcal: 1200, proteinG: 20 },
    ]);
    expect(vi.mocked(reviewNutrition).mock.calls[0][0]).toMatchObject({ current: week });
    expect(tables.nutrition_reviews).toHaveLength(1);
    await submitNutriReview(client, USER, PLAN, { week: 1, answers: week }, NOW);
    expect(tables.nutrition_reviews).toHaveLength(1);
    await expect(
      submitNutriReview(client, USER, PLAN, { week: 2, answers: week }, NOW),
    ).rejects.toMatchObject({ status: 409, code: 'review_not_due' });
  });

  test('las señales de salud sirven para calcular y no se guardan', async () => {
    const { client, tables } = db(seed());
    const consult: NutriSuggestion = {
      id: 'consult',
      kind: 'consult',
      title: 'Habla con un profesional de salud',
      reason: { title: 'Tu salud va primero', text: 'Con mareos, consulta a tu médico.', evidence: [] },
    };
    vi.mocked(reviewNutrition).mockReturnValue([consult, suggestion]);
    const input = { week: 1, answers: { ...week, signs: ['dizzy' as const] } };
    const state = await submitNutriReview(client, USER, PLAN, input, NOW);
    expect(vi.mocked(reviewNutrition).mock.calls[0][0].current.signs).toEqual(['dizzy']);
    // En pantalla sí se explica; en la base queda sin nombrar.
    expect(state.suggestions[0].reason.text).toMatch(/mareos/);
    expect(JSON.stringify(tables.nutrition_reviews)).not.toMatch(/dizzy|mareo/);
    expect(tables.nutrition_reviews[0].answers).toEqual(week);
    const reloaded = await getNutriReview(client, USER, PLAN, NOW);
    expect(reloaded.suggestions[0].reason.text).toMatch(/conviene consultar/);
    // La huella no depende del texto: se puede decidir sin recargar.
    expect(reloaded.seen).toBe(state.seen);
  });

  test('dos primeras respuestas a la vez: 409, no error del servidor', async () => {
    const { client } = db(seed());
    const from = client.from.bind(client);
    client.from = ((table: string) =>
      table === 'nutrition_reviews'
        ? Object.assign(from(table), {
            insert: () => ({ select: async () => ({ data: null, error: { code: '23505' } }) }),
          })
        : from(table)) as typeof client.from;
    await expect(
      submitNutriReview(client, USER, PLAN, { week: 1, answers: week }, NOW),
    ).rejects.toMatchObject({ status: 409, code: 'review_changed' });
  });

  const SEEN = seenOf([suggestion]);
  const saved: Row = {
    id: 'r1',
    plan_id: PLAN,
    week: 1,
    answers: week,
    suggestions: [suggestion],
    accepted: [],
    decided_at: null,
  };

  test('decidir aplica solo lo aceptado con la marca del plan leído', async () => {
    const { client, rpc } = db({ ...seed(), nutrition_reviews: [saved] });
    const next = { answers, state: planRow().state, targets: {} };
    vi.mocked(applyNutriSuggestions).mockReturnValue(next as never);
    const state = await decideNutriReview(
      client, USER, PLAN, { week: 1, accepted: ['keep', 'inventada'], seen: SEEN }, NOW,
    );
    expect(state).toMatchObject({ status: 'done', accepted: ['keep'] });
    expect(rpc).toHaveBeenCalledWith('apply_nutrition_review', {
      p_review: 'r1',
      p_was: '2026-12-16T12:00:00.123456+00:00',
      p_accepted: ['keep'],
      p_answers: next.answers,
      p_state: next.state,
      p_targets: next.targets,
      p_final: true,
    });
  });

  test('si las sugerencias cambiaron en otra pantalla, no aplica nada', async () => {
    const calories = (toKcal: number): NutriSuggestion => ({
      ...suggestion, id: 'calories', kind: 'calories', title: `Baja a ${toKcal} kcal`, fromKcal: 2500, toKcal, maintenance: 2800,
    });
    const { client, rpc } = db({
      ...seed(),
      nutrition_reviews: [{ ...saved, suggestions: [calories(2300)] }],
    });
    const seen = seenOf([calories(2400)]);
    await expect(
      decideNutriReview(client, USER, PLAN, { week: 1, accepted: ['calories'], seen }, NOW),
    ).rejects.toMatchObject({ status: 409, code: 'review_changed' });
    expect(rpc).not.toHaveBeenCalled();
  });

  test('lo obligatorio por salud se aplica al contestar y no deja rastro', async () => {
    const stop: NutriSuggestion = {
      ...suggestion, id: 'stop', kind: 'maintain', title: 'Pausa la dieta', toKcal: 2700, required: true,
    };
    const { client, rpc, tables } = db(seed());
    vi.mocked(reviewNutrition).mockReturnValue([stop, suggestion]);
    vi.mocked(applyNutriSuggestions).mockReturnValue({ answers, state: {}, targets: { a: 1 } } as never);
    const input = { week: 1, answers: { ...week, signs: ['no-period' as const] } };
    const state = await submitNutriReview(client, USER, PLAN, input, NOW);
    expect(state).toMatchObject({ status: 'suggestions', accepted: ['stop'] });
    expect(vi.mocked(applyNutriSuggestions).mock.calls[0][2]).toEqual(['stop']);
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_accepted: ['stop'],
      p_targets: { a: 1 },
      p_final: false,
    });
    expect(JSON.stringify(tables.nutrition_reviews)).not.toMatch(/required|no-period/);

    // Al decidir lo demás, la pausa se queda y no se aplica dos veces.
    tables.nutrition_reviews[0].accepted = ['stop'];
    const done = { week: 1, accepted: [], seen: state.seen };
    expect(await decideNutriReview(client, USER, PLAN, done, NOW)).toMatchObject({
      status: 'done',
      accepted: ['stop'],
    });
    expect(vi.mocked(applyNutriSuggestions).mock.calls[1][2]).toEqual([]);
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_accepted: ['stop'], p_targets: null, p_final: true });
  });

  test('si otra pantalla la decidió mientras se contestaba, no la reescribe', async () => {
    const { client, tables } = db({ ...seed(), nutrition_reviews: [saved] });
    // Se decide justo después de leerla.
    vi.mocked(reviewNutrition).mockImplementation(() => {
      tables.nutrition_reviews[0].decided_at = 'ahora';
      return [suggestion];
    });
    await expect(
      submitNutriReview(client, USER, PLAN, { week: 1, answers: { ...week, hunger: 'high' } }, NOW),
    ).rejects.toMatchObject({ status: 409, code: 'review_changed' });
    expect(tables.nutrition_reviews[0].answers).toEqual(week);
  });

  test('ya decidida no se repite, y si el plan cambió es 409', async () => {
    const done = db({ ...seed(), nutrition_reviews: [{ ...saved, decided_at: 'ayer' }] });
    expect(
      await decideNutriReview(done.client, USER, PLAN, { week: 1, accepted: [], seen: SEEN }, NOW),
    ).toMatchObject({ status: 'done' });
    expect(done.rpc).not.toHaveBeenCalled();

    const changed = db(
      { ...seed(), nutrition_reviews: [saved] },
      { data: null, error: { code: 'PT409' } },
    );
    vi.mocked(applyNutriSuggestions).mockReturnValue({} as never);
    await expect(
      decideNutriReview(changed.client, USER, PLAN, { week: 1, accepted: [], seen: SEEN }, NOW),
    ).rejects.toMatchObject({ status: 409, code: 'plan_changed' });
  });
});

describe('dejar el plan', () => {
  test('lo archiva sin tocar las metas; uno ajeno o inexistente es 404', async () => {
    const mine = db({ nutrition_plans: [planRow()], nutrition_targets: [] });
    await stopNutriPlan(mine.client, USER, PLAN);
    expect(mine.tables.nutrition_plans[0].status).toBe('archived');
    expect(mine.tables.nutrition_targets).toEqual([]);
    expect((await getNutriPlan(mine.client, USER, NOW)).plan).toBeNull();
    expect((await getNutriPlan(mine.client, USER, NOW)).start.last).toEqual(answers);
    await expect(stopNutriPlan(db().client, USER, PLAN)).rejects.toMatchObject({ status: 404 });
  });
});

describe('Hoy', () => {
  test('avisa la revisión pendiente', async () => {
    const { client } = db({ nutrition_plans: [planRow()] });
    expect((await getToday(client, USER, NOW)).nutritionReview).toEqual({
      status: 'questions',
      week: 1,
      // Hoy esconde las calorías a quien va sin números.
      tracking: answers.tracking,
    });
  });

  test('sin plan, o sin la tabla, es null y Hoy carga igual', async () => {
    expect((await getToday(db().client, USER, NOW)).nutritionReview).toBeNull();
    const { client } = db();
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      if (table === 'nutrition_plans') throw new Error('relation does not exist');
      return from(table);
    }) as typeof client.from;
    const today = await getToday(client, USER, NOW);
    expect(today.nutritionReview).toBeNull();
    expect(today.date).toBe('2026-12-24');
  });
});
