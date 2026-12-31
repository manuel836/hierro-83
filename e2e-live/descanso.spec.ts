/** Sueño y agua contra la base de verdad: anotar, corregir, borrar, y que otra cuenta no lo vea. */
import pg from 'pg';
import { expect, test } from '@playwright/test';
import { toLocalDate } from '../lib/stats/calendar';
import { newAccount } from './cuenta';

test.use({ timezoneId: 'America/Mexico_City' });

test('se anota en Hoy, se corrige, se borra y es solo suyo', async ({ browser }) => {
  const { page, email } = await newAccount(browser, { viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });
  const api = page.request;
  const today = toLocalDate(new Date());
  const rest = async () => (await (await api.get('/api/rest')).json()).rest;
  const waterToday = async () => (await rest()).water.days.find((day: { logDate: string }) => day.logDate === today)?.ml ?? 0;
  const card = page.getByRole('region', { name: 'Sueño y agua' });

  await page.goto('/hoy');
  for (let i = 0; i < 6; i++) await card.getByRole('button', { name: 'Media hora menos' }).click();
  await card.getByRole('button', { name: 'Guardar' }).click();
  await expect(card.getByRole('heading', { name: /^Dormiste 4\sh$/ })).toBeVisible();
  await expect(card.getByText(/^Mala noche/)).toBeVisible();

  await card.getByRole('button', { name: '+250 ml' }).click();
  await card.getByRole('button', { name: '+500 ml' }).click();
  await expect.poll(waterToday).toBe(750);
  await page.reload();
  await expect(card.getByText('0.75 de 2 L')).toBeVisible();
  await expect(card.getByRole('heading', { name: /^Dormiste 4\sh$/ })).toBeVisible();

  // Dos filas del mismo día, como las dejaba la versión anterior: se corrige sin sumar otra.
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const rows = async () =>
    (await db.query('select sleep_hours from sleep_logs s join profiles p on p.id = s.user_id where p.email = $1', [email])).rows;
  await db.query(
    `insert into sleep_logs (user_id, log_date, sleep_hours, updated_at)
     select id, $2, 9, now() - interval '1 hour' from profiles where email = $1`, [email, today]);
  expect((await rest()).nights).toEqual([{ logDate: today, sleepHours: 4 }]);
  expect((await api.post('/api/sleep', { data: { logDate: today, sleepHours: 7.5 } })).status()).toBe(201);
  expect((await rest()).nights).toEqual([{ logDate: today, sleepHours: 7.5 }]);
  expect(await rows()).toHaveLength(2);

  const other = await newAccount(browser);
  const theirs = other.page.request;
  expect((await (await theirs.get('/api/rest')).json()).rest).toMatchObject({ nights: [], water: { days: [] } });
  await theirs.delete(`/api/sleep?date=${today}`);
  await theirs.put('/api/water', { data: { logDate: today, ml: 9000 } });
  expect(await waterToday()).toBe(750);
  expect(await rows()).toHaveLength(2);

  await page.reload();
  await card.getByRole('button', { name: 'Corregir' }).click();
  page.once('dialog', (dialog) => void dialog.accept());
  await card.getByRole('button', { name: 'Borrar' }).click();
  await expect(card.getByRole('heading', { name: '¿Cuánto dormiste?' })).toBeVisible();
  await expect.poll(async () => (await rows()).length).toBe(0);
  await db.end();
});

test('las rutas piden sesión y rechazan lo imposible', async ({ browser, request }) => {
  expect((await request.get('/api/rest')).status()).toBe(401);
  expect((await request.put('/api/water', { data: { logDate: '2026-01-01', ml: 1 } })).status()).toBe(401);
  expect((await request.delete('/api/sleep?date=2026-01-01')).status()).toBe(401);
  const { page } = await newAccount(browser);
  const api = page.request;
  for (const data of [{ logDate: '2099-01-01', ml: 1 }, { logDate: '2026-01-01', ml: 10001 }, { logDate: '2026-01-01', ml: -1 }]) {
    expect((await api.put('/api/water', { data })).status()).toBe(400);
  }
  expect((await api.post('/api/sleep', { data: { logDate: '2026-01-01', sleepHours: 25 } })).status()).toBe(400);
  expect((await api.delete('/api/sleep?date=ayer')).status()).toBe(400);
  // Diez avisos a la vez dejan una fila y el último total posible, nunca la suma.
  const day = toLocalDate(new Date());
  const all = await Promise.all(Array.from({ length: 10 }, () => api.put('/api/water', { data: { logDate: day, ml: 1500 } })));
  expect(all.map((res) => res.status())).toEqual(Array(10).fill(200));
  expect((await (await api.get('/api/rest')).json()).rest.water.days).toEqual([{ logDate: day, ml: 1500 }]);
});
