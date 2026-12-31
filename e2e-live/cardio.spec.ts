/** Cardio contra la base de verdad: guardar, corregir, borrar, sin señal, entre cuentas y en la revisión. */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { newAccount, nutritionPlan } from './cuenta';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const card = (page: Page) => page.getByRole('region', { name: 'Cardio', exact: true });
const logsOf = async (page: Page) => (await (await page.request.get('/api/cardio')).json()).logs;

async function query(sql: string, values: unknown[]) {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
}

test('se anota sin señal, sube una sola vez y se corrige y borra en Historial', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await page.goto('/hoy');
  await card(page).getByRole('button', { name: 'Anotar cardio' }).click();
  await page.context().setOffline(true);
  await page.getByRole('dialog').getByRole('radio', { name: 'Correr' }).check({ force: true });
  await page.getByLabel('Distancia en km (opcional)').fill('5,25');
  await page.getByRole('button', { name: 'Guardar', exact: true }).last().click();
  await expect(card(page).getByText('30 min esta semana')).toBeVisible();
  await expect(card(page).getByText('Guardado en tu teléfono.', { exact: false })).toBeVisible();
  await page.context().setOffline(false);
  await expect.poll(() => logsOf(page)).toEqual([
    { id: expect.any(String), day: today(), kind: 'correr', minutes: 30, effort: 'medium', km: 5.25, at: expect.any(String) },
  ]);

  await page.goto('/historial');
  const row = page.getByRole('listitem').getByRole('button', { name: /Correr/ });
  await row.click();
  await page.getByLabel('Minutos', { exact: true }).fill('40');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect.poll(async () => (await logsOf(page)).map((l: { minutes: number }) => l.minutes)).toEqual([40]);
  page.on('dialog', (dialog) => void dialog.accept());
  await row.click();
  await page.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect.poll(() => logsOf(page)).toEqual([]);
});

test('nadie lee, cambia ni borra el cardio de otra cuenta', async ({ browser }) => {
  const [ana, beto] = [await newAccount(browser), await newAccount(browser)];
  const log = { id: randomUUID(), day: today(), kind: 'bici', minutes: 45, effort: 'hard', km: null, at: new Date().toISOString() };
  expect((await ana.page.request.post('/api/cardio', { data: log })).status()).toBe(200);
  expect(await logsOf(beto.page)).toEqual([]);
  expect((await beto.page.request.post('/api/cardio', { data: { ...log, minutes: 1, at: new Date().toISOString() } })).status()).toBe(200);
  expect(await logsOf(beto.page)).toEqual([]);
  expect((await beto.page.request.delete(`/api/cardio/${log.id}`)).status()).toBe(404);
  expect(await logsOf(ana.page)).toEqual([log]);
  // Lo que un teléfono corrigió antes no pisa lo que otro corrigió después.
  const newer = { ...log, minutes: 50, at: new Date().toISOString() };
  for (const data of [newer, { ...log, minutes: 5 }]) expect((await ana.page.request.post('/api/cardio', { data })).status()).toBe(200);
  expect(await logsOf(ana.page)).toEqual([newer]);
  for (const bad of [{ minutes: 0 }, { effort: 'x' }, { kind: 'x' }, { km: 1.234 }, { day: '2999-01-01' }, { user_id: randomUUID() }]) {
    expect((await ana.page.request.post('/api/cardio', { data: { ...log, ...bad } })).status(), JSON.stringify(bad)).toBe(400);
  }
});

test('la revisión propone actualizar el plan si el cardio cambió, y no toca las calorías del día', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  await nutritionPlan(page, email, 40);
  const targets = async () => (await (await page.request.get(`/api/nutrition/${today()}`)).json()).target;
  const before = await targets();
  await query(
    `insert into cardio_logs (user_id, log_date, type, duration_min, effort)
     select p.id, $2::date - i, 'correr', 100, 'medium' from profiles p, generate_series(1, 28) i where p.email = $1`,
    [email, today()],
  );
  await query(
    `update nutrition_plans set state = state || '{"source":"formula"}' where user_id = (select id from profiles where email = $1)`,
    [email],
  );
  const { review } = await (await page.request.get('/api/review')).json();
  expect(review.cardio).toMatchObject({ level: 'extreme', more: true, planId: expect.any(String) });
  expect(await targets()).toEqual(before);
  await page.goto('/revision');
  await expect(page.getByRole('heading', { name: 'Tu cardio cambió.' })).toBeVisible();
  await page.getByRole('button', { name: 'Dejarlo así' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tu cardio cambió.' })).toHaveCount(0);
});
