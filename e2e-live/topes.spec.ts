/**
 * Topes por cuenta y día contra la base de verdad: la fila se pone en el tope
 * por SQL. Lo del entreno y el peso nunca se topa.
 */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { newAccount } from './cuenta';

const query = async (sql: string, values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
};
const fill = (email: string) =>
  query(
    `insert into request_use (user_id, day, kind, uses)
     select id, (now() at time zone 'utc')::date, k.kind, k.uses from profiles,
       (values ('export', 20), ('import', 20), ('backup', 6), ('restore', 60), ('barcode', 150), ('upload', 60))
       as k(kind, uses)
     where email = $1
     on conflict (user_id, day, kind) do update set uses = excluded.uses`,
    [email],
  );

test('con el tope lleno no se exporta, otra cuenta sigue y el entreno y el peso se guardan', async ({ browser }) => {
  const ana = await newAccount(browser);
  const beto = await newAccount(browser);
  const api = ana.page.request;
  expect((await api.get('/api/export')).status()).toBe(200);
  await fill(ana.email);

  const refused = await api.get('/api/export');
  expect(refused.status()).toBe(429);
  expect(await refused.json()).toEqual({ error: 'too_many' });
  expect((await api.post('/api/import/strong', { data: { csv: 'Date', weightUnit: 'kg' } })).status()).toBe(429);
  expect((await beto.page.request.get('/api/export')).status()).toBe(200);

  await ana.page.goto('/ajustes');
  await ana.page.getByRole('button', { name: /Exportar datos/ }).click();
  await expect(ana.page.getByText(/^Ya lo hiciste muchas veces hoy\. Se renueva a las /)).toBeVisible();

  const [profile] = await query('select id from profiles where email = $1', [ana.email]);
  const [exercise] = await query('select id from exercises where user_id is null or user_id = $1 limit 1', [profile.id]);
  const session = randomUUID();
  const set = randomUUID();
  await query('insert into workout_sessions (id, client_id, user_id) values ($1, gen_random_uuid(), $2)', [
    session,
    profile.id,
  ]);
  const saved = await api.post(`/api/sessions/${session}/sets`, {
    data: { clientId: set, exerciseId: exercise.id, setIndex: 0, weightKg: 60, reps: 5 },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  const weighed = await api.post('/api/weight', { data: { logDate: '2026-12-30', weightKg: 80 } });
  expect(weighed.ok(), await weighed.text()).toBe(true);
});
