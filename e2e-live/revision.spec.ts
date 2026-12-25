/**
 * La revisión única contra la base de verdad: un cuestionario para la rutina y la comida, cada
 * mitad en su tabla y aplicada con su función, sin contradecirse y sin rastro de lo de salud.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import pg from 'pg';
import type { WeekReview } from '../lib/weekly/types';
import { newAccount, nutritionPlan, ROUTINE_ANSWERS } from './cuenta';

const dbUrl = process.env.DATABASE_URL;

async function sql<T extends pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const db = new pg.Client({ connectionString: dbUrl });
  await db.connect();
  try {
    return (await db.query<T>(text, values)).rows;
  } finally {
    await db.end();
  }
}

/** Tres semanas de rutina hechas y cinco de plan de comida: come lo previsto y no baja. */
async function fiveWeeks(browser: Browser) {
  const { page, email } = await newAccount(browser);
  const created = await page.request.post('/api/planner', {
    data: { id: randomUUID(), answers: ROUTINE_ANSWERS, startedOn: '2026-12-21' },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { program } = await created.json();
  await sql(
    `with d as (
       select pd.*, p.user_id from program_days pd join programs p on p.id = pd.program_id
       where p.id = $1 and pd.week <= 3
     ), s as (
       insert into workout_sessions (client_id, user_id, program_day_id, status, started_at, ended_at)
       select gen_random_uuid(), user_id, id, 'completed', at, at + interval '1 hour'
       from d, lateral (select now() - make_interval(days => (3 - week) * 7 + case when day = 1 then 4 else 1 end) as at) t
       returning id, program_day_id, user_id
     )
     insert into sets (client_id, session_id, user_id, exercise_id, set_index, weight_kg, reps, rir)
     select gen_random_uuid(), s.id, s.user_id, e.id, n, 60, 8, 2
     from s join d on d.id = s.program_day_id, jsonb_array_elements(d.prescription) x, exercises e, generate_series(0, 3) n
     where e.slug = x->>'slug'`,
    [program.id],
  );
  await nutritionPlan(page, email, 35);
  const today = `(now() at time zone 'America/Mexico_City')::date`;
  await sql(
    `with u as (select id from profiles where email = $1),
     t as (select kcal, protein_g, carbs_g, fat_g from nutrition_targets, u where user_id = u.id and applies_to = 'default'),
     w as (insert into body_weight_logs (user_id, log_date, weight_kg)
           select u.id, ${today} - n, 85 from u, generate_series(1, 28) n returning 1)
     insert into food_logs (client_id, user_id, food_id, log_date, meal, servings, kcal, protein_g, carbs_g, fat_g)
     select gen_random_uuid(), u.id, f.id, ${today} - n, 'comida', 1, t.kcal, t.protein_g, t.carbs_g, t.fat_g
     from u, t, (select id from foods where slug = 'limon') f, generate_series(1, 28) n`,
    [email],
  );
  // El plan lleva ese tiempo con las mismas calorías.
  await sql(
    `update nutrition_plans set state = state || jsonb_build_object('caloriesSince', started_on, 'dietSince', started_on)
     where user_id = (select id from profiles where email = $1)`,
    [email],
  );
  const mine = (text: string) => sql(text.replaceAll('$me', '(select id from profiles where email = $1)'), [email]);
  return { page, program: program.id as string, mine };
}

async function fill(page: Page, over: Record<string, string> = {}) {
  await expect(page.getByRole('heading', { name: '¿Cómo te fue esta semana?' })).toBeVisible();
  const answers: Record<string, string> = {
    '¿Cómo anduviste de energía?': 'Bien',
    '¿Cómo dormiste?': 'Bien',
    '¿Ganas de entrenar?': 'Muchas',
    '¿Algún músculo seguía adolorido al volver a entrenarlo?': 'No',
    '¿Alguna molestia en una articulación?': 'No',
    '¿Te alcanzó el tiempo para entrenar?': 'Sí',
    '¿Qué tanto seguiste tu plan de comida?': 'Casi todo',
    '¿Cuánta hambre tuviste?': 'Normal',
    '¿Algo movió tu báscula?': 'No',
    '¿Te pasó algo de esto?': 'Nada de esto',
    ...over,
  };
  for (const [question, answer] of Object.entries(answers)) {
    await page.getByRole('group', { name: question }).getByRole('button', { name: answer, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Ver mis ajustes' }).click();
  await expect(page.getByRole('heading', { name: 'Mis sugerencias' })).toBeVisible();
}

const targets = `select applies_to, kcal::float as kcal from nutrition_targets where user_id = $me order by applies_to`;

test('un cuestionario, dos tablas: baja la comida y por eso no suma series', async ({ browser }) => {
  const { page, program, mine } = await fiveWeeks(browser);
  await page.goto('/hoy');
  await expect(page.locator('a[href="/revision"]')).toHaveCount(1);
  await page.locator('a[href="/revision"]').click();
  await expect(page.getByRole('region', { name: 'Lo que ya sé' }).getByRole('listitem')).toHaveText([
    'Hiciste 2 de 2 entrenos.',
    /^7 días anotados: [\d,]+\skcal y \d+\sg de proteína en promedio\.$/,
    '13 pesajes en 2 semanas: tu promedio casi no cambió.',
  ]);
  await fill(page);
  await expect(page.getByText('Las mismas series por ahora')).toBeVisible();
  const cut = page.getByRole('checkbox', { name: /^Baja a / });
  await expect(cut).toBeChecked();
  // Se recarga antes de decidir: sigue igual.
  await page.reload();
  await expect(cut).toBeChecked();
  const before = await mine(targets);
  await page.getByRole('button', { name: /^Aplicar/ }).click();
  await expect(page.getByRole('heading', { name: 'Semana revisada' })).toBeVisible();

  const [ours] = await mine('select week, accepted, decided_at is not null as decided, suggestions from program_reviews where user_id = $me');
  expect(ours).toMatchObject({ week: 3, decided: true });
  expect(JSON.stringify(ours.suggestions)).not.toMatch(/"kind":\s*"sets"/);
  const [food] = await mine('select week, accepted, decided_at is not null as decided from nutrition_reviews where user_id = $me');
  expect(food).toMatchObject({ week: 5, accepted: ['calories'], decided: true });
  const after = await mine(targets);
  expect(after).toHaveLength(before.length);
  for (const [i, { kcal }] of after.entries()) expect(kcal).toBeLessThan(before[i].kcal);

  // Ya decidida, no queda aviso en ninguna de las tres pantallas.
  for (const path of ['/hoy', '/nutricion', `/programas/${program}`]) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('a[href="/revision"]')).toHaveCount(0);
  }
});

test('una señal de salud se aplica al contestar y no deja escrito cuál fue', async ({ browser }) => {
  const { page, mine } = await fiveWeeks(browser);
  await mine(`update nutrition_plans set answers = answers || '{"sex":"female"}' where user_id = $me`);
  const before = await mine(targets);
  await page.goto('/revision');
  await fill(page, { '¿Te pasó algo de esto?': 'Tres meses sin regla, sin anticonceptivo, embarazo ni menopausia' });
  await expect(page.getByText('Por tu salud, tu plan ya no recorta comida.')).toBeVisible();
  const paused = await mine(targets);
  for (const [i, { kcal }] of paused.entries()) expect(kcal).toBeGreaterThan(before[i].kcal);
  await expect(page.getByRole('checkbox', { name: /^(Sube|Suma)/ })).toHaveCount(0);

  await page.getByRole('button', { name: /^(Dejar|Entendido)/ }).click();
  await expect(page.getByRole('heading', { name: 'Semana revisada' })).toBeVisible();
  expect(await mine(targets)).toEqual(paused);
  const kept = await mine(`select row_to_json(r)::text as row from program_reviews r where user_id = $me
    union all select row_to_json(r)::text from nutrition_reviews r where user_id = $me
    union all select row_to_json(p)::text from nutrition_plans p where user_id = $me`);
  expect(kept).toHaveLength(3);
  expect(kept.map((r) => r.row).join()).not.toMatch(/no-period|regla|menstru|en esta situación/i);
});

test('dos teléfonos a la vez y una cuenta ajena no rompen nada', async ({ browser }) => {
  const [mia, otra] = await Promise.all([fiveWeeks(browser), newAccount(browser)]);
  const api = mia.page.request;
  const read = async () => ((await (await api.get('/api/review')).json()) as { review: WeekReview }).review;
  const view = await read();
  const half = (one: WeekReview['training']) => one && { id: one.id, week: one.week };
  const answers = {
    energy: 'good', sleep: 'good', motivation: 'high', stillSore: [], pain: [], timeOk: true,
    adherence: 'most', hunger: 'ok', waterShift: false, signs: [],
  };
  const data = { training: half(view.training), nutrition: half(view.nutrition), answers };

  // Con los ids de otra persona no se lee, no se contesta y no se decide.
  const stranger = otra.page.request;
  expect((await stranger.post('/api/review', { data })).status()).toBe(409);

  // Dos primeras respuestas a la vez: una fila por parte.
  const both = await Promise.all([api.post('/api/review', { data }), api.post('/api/review', { data })]);
  for (const res of both) expect([201, 409]).toContain(res.status());
  expect(await mia.mine('select id from program_reviews where user_id = $me')).toHaveLength(1);
  expect(await mia.mine('select id from nutrition_reviews where user_id = $me')).toHaveLength(1);

  let now = await read();
  if (now.status === 'questions') {
    // Cada una guardó una mitad: se vuelve a preguntar por las dos.
    expect((await api.post('/api/review', { data })).status()).toBe(201);
    now = await read();
  }
  expect(now.status).toBe('suggestions');
  const decision = {
    training: { ...now.training!, accepted: [] },
    nutrition: { ...now.nutrition!, accepted: ['calories'] },
  };
  expect((await stranger.patch('/api/review', { data: decision })).status()).toBe(409);
  const before = await mia.mine(targets);
  const decided = await Promise.all([
    api.patch('/api/review', { data: decision }),
    api.patch('/api/review', { data: decision }),
  ]);
  for (const res of decided) expect([200, 409]).toContain(res.status());
  const done = await read();
  expect(done).toMatchObject({ status: 'done', nutrition: { accepted: ['calories'] } });
  // Se aplicó una sola vez.
  const cut = done.suggestions.map(({ suggestion }) => suggestion).find((s) => s.kind === 'calories');
  const main = (rows: pg.QueryResultRow[]) => rows.find((r) => r.applies_to === 'default')!.kcal;
  expect(cut?.kind === 'calories' && cut.fromKcal).toBe(main(before));
  expect(cut?.kind === 'calories' && cut.toKcal).toBe(main(await mia.mine(targets)));
});
