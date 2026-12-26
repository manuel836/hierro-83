/** Alimentos propios contra la base de verdad: de la etiqueta al diario, corregir, borrar y regresar. */
import pg from 'pg';
import { expect, test } from '@playwright/test';
import { readLabel } from '../lib/ai/label';
import { newAccount } from './cuenta';

const CODE = '7501000300730';
const COOKIES = `porción | 3 galletas (30 g)
columnas | por 100 g | por porción
Contenido energético | 500 kcal (2092 kJ) | 150 kcal (628 kJ)
Proteínas | 6.0 g | 1.8 g
Grasas totales | 24 g | 7.2 g
Hidratos de carbono disponibles | 65 g | 19.5 g`;
const PHOTO = 'evals/tickets/sams.jpg';

test('de la etiqueta al diario; corregir y borrar no cambian lo registrado', async ({ browser }) => {
  const { page } = await newAccount(browser, { viewport: { width: 320, height: 640 } });
  const api = page.request;
  const { available } = await (await api.put('/api/ai', { data: { allowed: true, notice: 'google-comida' } })).json();
  test.skip(!available, 'faltan CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_AI_TOKEN: sirve cualquier valor');
  await page.route('**/api/ai/label', (route) => route.fulfill({ json: { label: readLabel(COOKIES), left: 29 } }));
  // Nadie lo tiene: ni la cuenta ni Open Food Facts.
  await page.route(`**/api/foods/barcode/${CODE}`, async (route) => {
    const res = await route.fetch();
    return res.ok() && (await res.json()).food ? route.fulfill({ response: res }) : route.fulfill({ status: 404, json: { error: 'product_not_found' } });
  });
  const scan = async () => {
    await page.getByRole('button', { name: 'Escanear código de barras' }).click();
    await page.getByLabel('Código a mano (8 a 14 dígitos)').fill(CODE);
    await page.getByRole('button', { name: 'Buscar código' }).click();
  };
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const cookies = page.getByRole('dialog', { name: 'Galletas de avena' });
  const mine = async () => {
    const { foods } = (await (await api.get('/api/foods')).json()) as { foods: { user_id: string | null; name: string; kcal: number; serving_g: number }[] };
    return foods.filter((food) => food.user_id !== null).map(({ name, kcal, serving_g }) => [name, kcal, serving_g]);
  };

  await page.goto('/nutricion');
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  await scan();
  await field('Nombre').fill('Galletas de avena');
  await page.getByRole('button', { name: 'Leer la etiqueta con una foto' }).click();
  await page.getByLabel('Tomar o elegir foto').setInputFiles(PHOTO);
  await expect(field('Kcal')).toHaveValue('500');
  await page.getByRole('button', { name: 'Guardar alimento' }).click();
  await cookies.getByRole('button', { name: '3 galletas (30 g)' }).click();
  await cookies.getByRole('button', { name: 'Añadir 30 g' }).click();
  const logged = page.getByRole('button', { name: /^Galletas de avena/ });
  await expect(logged).toContainText('30 g');
  await expect(logged).toContainText('150 kcal');

  // Lo encuentra por su código, y lo corrige por porción.
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  await scan();
  await cookies.getByRole('button', { name: 'Corregir o borrar este alimento' }).click();
  await field('Porción (g)').fill('30');
  await field('Kcal').fill('120');
  await field('Proteína (g)').fill('1.8');
  await field('Carbohidratos (g)').fill('19.5');
  await field('Grasa (g)').fill('3.9');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(cookies).toContainText('400 kcal');
  expect(await mine()).toEqual([['Galletas de avena', 400, 100]]);

  await cookies.getByRole('button', { name: 'Corregir o borrar este alimento' }).click();
  await page.getByRole('button', { name: 'Borrar alimento' }).click();
  await expect(page.getByText('Borraste «Galletas de avena».', { exact: false })).toBeVisible();
  expect(await mine()).toEqual([]);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByText('Los que creaste (1)')).toBeVisible();
  expect(await mine()).toEqual([['Galletas de avena', 400, 100]]);

  // Borrado otra vez, su código queda libre: se crea de nuevo, de otro tamaño, y el diario sigue igual.
  await scan();
  await cookies.getByRole('button', { name: 'Corregir o borrar este alimento' }).click();
  await page.getByRole('button', { name: 'Borrar alimento' }).click();
  await scan();
  await expect(page.getByText('No encontramos ese producto.', { exact: false })).toBeVisible();
  await field('Nombre').fill('Galletas de chocolate');
  await field('Porción (g)').fill('40');
  await field('Kcal').fill('200');
  await field('Proteína (g)').fill('2');
  await field('Carbohidratos (g)').fill('26');
  await field('Grasa (g)').fill('9');
  await page.getByRole('button', { name: 'Guardar alimento' }).click();
  await expect(page.getByRole('dialog', { name: 'Galletas de chocolate' })).toBeVisible();
  expect(await mine()).toEqual([['Galletas de chocolate', 200, 40]]);
  await page.reload();
  await expect(logged).toContainText('30 g');
  await expect(logged).toContainText('150 kcal');

  // El respaldo trae los dos.
  const dump = JSON.stringify(await (await api.get('/api/export')).json());
  expect(dump).toContain('Galletas de avena');
  expect(dump).toContain('Galletas de chocolate');
});

test('nadie toca lo ajeno, y una etiqueta cuenta con las comidas escritas', async ({ browser }) => {
  const [ana, beto] = await Promise.all([newAccount(browser), newAccount(browser)]);
  const food = { name: 'Salsa de Ana', serving_g: 100, kcal: 50, protein_g: 1, carbs_g: 5, fat_g: 2 };
  const created = await (await ana.page.request.post('/api/foods', { data: food })).json();
  const { foods } = (await (await beto.page.request.get('/api/foods')).json()) as { foods: { id: string; user_id: string | null }[] };
  const shared = foods.find((one) => one.user_id === null)!;
  for (const id of [created.food.id, shared.id]) {
    const { request } = beto.page;
    expect((await request.patch(`/api/foods/${id}`, { data: { kcal: 1 } })).status()).toBe(404);
    expect((await request.delete(`/api/foods/${id}`)).status()).toBe(404);
    expect((await request.post(`/api/foods/${id}/restore`)).status()).toBe(404);
  }
  const after = (await (await ana.page.request.get('/api/foods')).json()) as { foods: { id: string; kcal: number }[] };
  expect(after.foods.find(({ id }) => id === created.food.id)).toMatchObject({ kcal: 50 });
  expect(after.foods.some(({ id }) => id === shared.id)).toBe(true);

  const { request } = ana.page;
  const read = async (...photos: string[]) => {
    const res = await request.post('/api/ai/label', { data: { photos } });
    return [res.status(), (await res.json()).error];
  };
  const PIXEL = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2w==';
  expect(await read(PIXEL)).toEqual([403, 'ai_not_allowed']);
  await request.put('/api/ai', { data: { allowed: true, notice: 'google-comida' } });
  // Solo una foto en JPEG, nunca una dirección.
  expect((await read(PIXEL, 'https://ejemplo.com/etiqueta.jpg'))[0]).toBe(400);
  expect((await read())[0]).toBe(400);
  expect((await read(...Array(6).fill(PIXEL)))[0]).toBe(400);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const id = (await db.query('select id from profiles where email = $1', [ana.email])).rows[0].id;
    expect((await db.query('select 1 from ai_use where user_id = $1', [id])).rowCount).toBe(0);
    await db.query(`insert into ai_use (user_id, day, task, uses) values ($1, (now() at time zone 'utc')::date, 'food', 30)`, [id]);
  } finally {
    await db.end();
  }
  expect(await read(PIXEL)).toEqual([429, 'ai_limit']);
});
