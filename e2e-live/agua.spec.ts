/** La meta de agua contra la base de verdad: contestar, verla en Hoy, exportarla y que nadie más la toque. */
import pg from 'pg';
import { expect, test } from '@playwright/test';
import { newAccount, nutritionPlan } from './cuenta';

test.use({ timezoneId: 'America/Mexico_City' });

const said = {
  basics: null, heat: 'hot', air: 'humid', altitude: 'middle', food: 'little', sweat: 'plenty', test: null, doctor: null,
};

test('se guarda, llega a Hoy, es solo suya y se va con la cuenta', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const api = page.request;
  await nutritionPlan(page, email);
  const state = async () => (await api.get('/api/water/goal')).json();
  const water = async () => (await (await api.get('/api/rest')).json()).rest.water;

  const before = await state();
  expect(before).toMatchObject({ answers: null, plan: { sex: 'male', trainingDays: 4 }, goal: { source: 'plan' } });

  const put = await api.put('/api/water/goal', { data: said });
  expect(put.status()).toBe(200);
  const { goal } = await put.json();
  expect(goal.source).toBe('quiz');
  expect(goal.baseMl).toBeGreaterThan(before.goal.baseMl);
  expect(await water()).toMatchObject({ goalMl: goal.baseMl, trainingMl: goal.trainingMl, source: 'quiz', stale: false });
  // La segunda vez reescribe la misma fila.
  expect((await api.put('/api/water/goal', { data: { ...said, doctor: 'ask' } })).status()).toBe(200);
  expect(await water()).toMatchObject({ goalMl: null, source: 'doctor' });

  const other = await newAccount(browser);
  const theirs = other.page.request;
  expect((await (await theirs.get('/api/water/goal')).json()).answers).toBeNull();
  expect((await theirs.put('/api/water/goal', { data: said })).status()).toBe(200);
  await theirs.delete('/api/water/goal');
  expect((await state()).answers).toMatchObject({ doctor: 'ask' });

  const dump = await (await api.get('/api/export')).json();
  expect(dump.waterProfiles).toHaveLength(1);
  expect(dump.waterProfiles[0].answers).toMatchObject({ doctor: 'ask' });

  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const rows = async () =>
    (await db.query('select 1 from water_profiles w join profiles p on p.id = w.user_id where p.email = $1', [email])).rowCount;
  expect(await rows()).toBe(1);
  expect((await api.delete('/api/me', { data: { confirm: true } })).ok()).toBe(true);
  expect(await rows()).toBe(0);
  await db.end();
});

test('las rutas piden sesión y rechazan lo imposible', async ({ browser, request }) => {
  expect((await request.get('/api/water/goal')).status()).toBe(401);
  expect((await request.put('/api/water/goal', { data: said })).status()).toBe(401);
  expect((await request.delete('/api/water/goal')).status()).toBe(401);
  const { page } = await newAccount(browser);
  for (const data of [{ ...said, doctor: 100 }, { ...said, heat: 'lava' }, { ...said, on: '2026-01-01' }]) {
    expect((await page.request.put('/api/water/goal', { data })).status()).toBe(400);
  }
});
