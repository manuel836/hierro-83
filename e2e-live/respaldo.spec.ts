/**
 * Respaldo contra la base real: se guarda la copia, se borra TODO de verdad y
 * lo recuperado debe quedar igual, renglón por renglón. Necesita el almacén de
 * mentira que levanta `dev/backend/start.mjs`.
 */
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, test, type APIResponse, type Page } from '@playwright/test';
import pg from 'pg';
import { newAccount, NUTRITION_ANSWERS, ROUTINE_ANSWERS } from './cuenta';

const GROUPS = 'entrenos,rutinas,comida,cuerpo';
/** Hijos antes que padres: así se borra. */
const TABLES: Record<string, string> = {
  sets: 'user_id = $1',
  session_feedback: 'user_id = $1',
  session_exercises: 'session_id in (select id from workout_sessions where user_id = $1)',
  cardio_logs: 'user_id = $1',
  technique_sets: 'user_id = $1',
  workout_sessions: 'user_id = $1',
  program_reviews: 'user_id = $1',
  program_days: 'program_id in (select id from programs where user_id = $1)',
  programs: 'user_id = $1',
  template_exercises: 'template_id in (select id from workout_templates where user_id = $1)',
  workout_templates: 'user_id = $1',
  lift_goals: 'user_id = $1',
  exercises: 'user_id = $1',
  food_logs: 'user_id = $1',
  favorite_foods: 'user_id = $1',
  saved_meal_items: 'meal_id in (select id from saved_meals where user_id = $1)',
  saved_meals: 'user_id = $1',
  nutrition_reviews: 'user_id = $1',
  nutrition_plans: 'user_id = $1',
  nutrition_targets: 'user_id = $1',
  shop_prices: 'user_id = $1',
  shop_prefs: 'user_id = $1',
  foods: 'user_id = $1',
  body_weight_logs: 'user_id = $1',
  body_measurements: 'user_id = $1',
  sleep_logs: 'user_id = $1',
  water_logs: 'user_id = $1',
  water_profiles: 'user_id = $1',
};

let db: pg.Client;
test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
});
test.afterAll(() => db.end());

const ok = async (res: APIResponse) => {
  expect(res.ok(), `${res.url()} ${res.status()} ${await res.text()}`).toBe(true);
  return res.json();
};

/** Sin `is_pr`: al recuperar se recalcula, y estas series no pasaron por la app. */
async function snapshot(user: string): Promise<Record<string, string[]>> {
  const all: Record<string, string[]> = {};
  for (const [table, where] of Object.entries(TABLES)) {
    const { rows } = await db.query(`select (to_jsonb(t) - 'is_pr')::text as row from ${table} t where ${where} order by 1`, [user]);
    all[table] = rows.map(({ row }) => row as string);
  }
  return all;
}

const records = async (user: string) =>
  (
    await db.query(
      'select exercise_id, rep_range, weight_kg, reps from personal_records where user_id = $1 order by 1, 2',
      [user],
    )
  ).rows;

/** Una cuenta con algo en cada tabla; lo que tiene pantalla, por su ruta. */
async function fullAccount(page: Page): Promise<string> {
  const api = page.request;
  const { profile } = await ok(await api.get('/api/me'));
  const user = profile.id as string;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  await ok(await api.post('/api/planner', { data: { id: randomUUID(), answers: ROUTINE_ANSWERS, startedOn: today } }));
  await ok(await api.post('/api/nutrition/plan', { data: { id: randomUUID(), answers: NUTRITION_ANSWERS, startedOn: today } }));
  await db.query(
    `do $do$ declare
       u uuid := '${user}'; lib uuid; own uuid; ses uuid; food uuid; libfood uuid; meal uuid; prog uuid; pday uuid; nplan uuid;
     begin
       select id into lib from exercises where user_id is null order by id limit 1;
       select id into libfood from foods where user_id is null order by id limit 1;
       select id into prog from programs where user_id = u limit 1;
       select id into pday from program_days where program_id = prog limit 1;
       select id into nplan from nutrition_plans where user_id = u limit 1;
       insert into exercises (user_id, name) values (u, 'Propio') returning id into own;
       insert into workout_sessions (client_id, user_id, program_day_id, status, started_at, ended_at)
         values (gen_random_uuid(), u, pday, 'completed', now() - interval '2 hours', now() - interval '1 hour') returning id into ses;
       insert into session_exercises (session_id, exercise_id, position) values (ses, own, 0), (ses, lib, 1);
       insert into sets (client_id, session_id, user_id, exercise_id, set_index, weight_kg, reps)
         select gen_random_uuid(), ses, u, case when i % 2 = 0 then own else lib end, i, 60 + i, 5 from generate_series(0, 1199) i;
       insert into session_feedback (session_id, user_id, feedback) values (ses, u, '{"energy": 4}');
       insert into cardio_logs (user_id, session_id, log_date, duration_min, effort) values (u, ses, current_date, 20, 'hard');
       insert into program_reviews (user_id, program_id, week, answers, suggestions) values (u, prog, 1, '{}', '[]');
       insert into foods (user_id, name, serving_g, kcal, protein_g, carbs_g, fat_g, barcode)
         values (u, 'Avena de casa', 100, 380, 13, 60, 7, '0000000000123') returning id into food;
       insert into food_logs (client_id, user_id, food_id, log_date, meal, servings, kcal, protein_g, carbs_g, fat_g)
         values (gen_random_uuid(), u, food, current_date, 'cena', 1, 380, 13, 60, 7),
                (gen_random_uuid(), u, libfood, current_date, 'cena', 1, 100, 1, 1, 1);
       insert into favorite_foods (user_id, food_id) values (u, food), (u, libfood);
       insert into saved_meals (user_id, name) values (u, 'La de siempre') returning id into meal;
       insert into saved_meal_items (meal_id, food_id, servings) values (meal, food, 2);
       insert into nutrition_reviews (user_id, plan_id, week, answers, suggestions) values (u, nplan, 1, '{}', '[]');
       insert into body_weight_logs (user_id, log_date, weight_kg) values (u, current_date - 3, 80) on conflict do nothing;
       insert into body_measurements (user_id, log_date, metric, value_cm) values (u, current_date, 'cintura', 85);
       insert into sleep_logs (user_id, log_date, sleep_hours) values (u, current_date, 7.5);
       insert into water_logs (user_id, log_date, ml) values (u, current_date, 1500);
       insert into technique_sets (user_id, client_id, set_client_id, lift, kg, done_on, reps)
         select u, gen_random_uuid(), client_id, 'squat', 100, current_date, '[{"rom": 0.5}]' from sets where session_id = ses limit 1;
       insert into shop_prices (client_id, user_id, store, good, grams, loose, price, seen_on)
         values (gen_random_uuid(), u, 'soriana', 'arroz', 1000, false, 32.5, current_date);
       insert into shop_prefs (user_id, prefs) values (u, '{"stores": ["soriana"]}');
       insert into lift_goals (user_id, lift, target_kg, due_on, set_on) values (u, 'squat', 200, current_date + 90, current_date);
       insert into water_profiles (user_id, answers) values (u, '{"doctor": "ask"}');
     end $do$;`,
  );
  return user;
}

const total = (groups: { missing: number }[]) => groups.reduce((sum, { missing }) => sum + missing, 0);

test('tras borrarlo todo, lo recuperado queda igual', async ({ browser }) => {
  const { page } = await newAccount(browser);
  const user = await fullAccount(page);
  const api = page.request;
  const before = await snapshot(user);
  // Una tabla vacía aprobaría sin comprobar nada.
  for (const table of Object.keys(TABLES)) expect(before[table].length, table).toBeGreaterThan(0);

  const { day, made } = await ok(await api.post('/api/backup'));
  expect(made).toBe(true);
  expect((await ok(await api.post('/api/backup'))).made).toBe(false);
  expect((await ok(await api.get('/api/backup'))).days).toEqual([day]);
  const same = await ok(await api.post('/api/backup/compare', { data: { day } }));
  expect([total(same.groups), same.lost]).toEqual([0, 0]);

  for (const [table, where] of Object.entries(TABLES)) await db.query(`delete from ${table} where ${where}`, [user]);
  await db.query('delete from personal_records where user_id = $1', [user]);

  // Una parte primero: lo demás sigue faltando.
  await ok(await api.post('/api/backup/restore?groups=cuerpo', { data: { day } }));
  const { groups } = await ok(await api.post('/api/backup/compare', { data: { day } }));
  expect(groups.find((g: { id: string }) => g.id === 'cuerpo').missing).toBe(0);
  expect(groups.find((g: { id: string }) => g.id === 'entrenos').missing).toBeGreaterThan(1200);

  await ok(await api.post(`/api/backup/restore?groups=${GROUPS}`, { data: { day } }));
  const after = await snapshot(user);
  for (const table of Object.keys(TABLES)) expect(after[table], table).toEqual(before[table]);
  expect((await records(user)).length).toBeGreaterThan(0);
  const marked = await db.query('select count(*)::int as n from sets where user_id = $1 and is_pr', [user]);
  expect(marked.rows[0].n).toBe((await records(user)).length);
  expect((await ok(await api.post(`/api/backup/restore?groups=${GROUPS}`, { data: { day } }))).restored).toBe(0);
});

test('el archivo exportado sirve en otra cuenta, sin tocar la primera', async ({ browser }) => {
  const ana = await newAccount(browser);
  const anaId = await fullAccount(ana.page);
  const goals = async (user: string) =>
    (await db.query('select applies_to, kcal, protein_g from nutrition_targets where user_id = $1 order by 1', [user])).rows;
  await db.query('update nutrition_targets set kcal = 1700, updated_at = now() where user_id = $1', [anaId]);
  const before = await snapshot(anaId);
  const file = gzipSync(await (await ana.page.request.get('/api/export')).body());

  const beto = await newAccount(browser);
  // Sin vaciarla: una cuenta nueva ya trae metas y rutinas de ejemplo.
  const { profile } = await ok(await beto.page.request.get('/api/me'));
  const send = (path: string) =>
    beto.page.request.post(path, { data: file, headers: { 'Content-Type': 'application/gzip' } });
  await ok(await send(`/api/backup/restore?groups=${GROUPS}`));
  const copied = await snapshot(profile.id);
  for (const table of Object.keys(TABLES)) expect(copied[table].length, table).toBe(before[table].length);
  expect(await goals(profile.id)).toEqual(await goals(anaId));
  expect(JSON.stringify(copied)).not.toContain(anaId);
  expect((await ok(await send(`/api/backup/restore?groups=${GROUPS}`))).restored).toBe(0);
  expect(await snapshot(anaId)).toEqual(before);
  // Las pantallas abren con lo recuperado.
  await beto.page.goto('/entreno');
  await expect(beto.page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('nadie ve las copias de otro, y se van con la cuenta', async ({ browser }) => {
  const ana = await newAccount(browser);
  await fullAccount(ana.page);
  const { profile } = await ok(await ana.page.request.get('/api/me'));
  const { day } = await ok(await ana.page.request.post('/api/backup'));
  const beto = await newAccount(browser);
  expect((await ok(await beto.page.request.get('/api/backup'))).days).toEqual([]);
  expect((await beto.page.request.post('/api/backup/compare', { data: { day } })).status()).toBe(404);
  const outside = await beto.page.request.post('/api/backup/compare', { data: { day: `../${profile.id}/${day}` } });
  expect(outside.status()).toBe(400);
  const nobody = await browser.newContext();
  expect((await nobody.request.post('/api/backup')).status()).toBe(401);

  const stored = async () => {
    const list = await fetch(`${process.env.VERCEL_BLOB_API_URL}?prefix=${profile.id}/`, {
      headers: { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN}` },
    });
    return (await list.json()).blobs.length;
  };
  expect(await stored()).toBe(1);
  const gone = await ok(await ana.page.request.delete('/api/me', { data: { confirm: true } }));
  expect(gone.backupsLeft).toBeUndefined();
  expect(await stored()).toBe(0);
});
