/** Una foto de lo que se comió, con la API simulada: revisarla, completarla, guardarla y llevarla a donde va. */
import { expect, test, type Page } from '@playwright/test';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildNutriPlan } from '../lib/nutriplan/plan';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 } });

/** Cualquier foto sirve: lo que contesta el modelo está simulado. */
const PHOTO = 'evals/tickets/sams.jpg';
const food = (n: number, name: string, kcal: number, protein_g: number, portions: object[] = []) => ({
  id: `0000000${n}-1111-4111-8111-111111111111`, slug: `f${n}`, user_id: null, name, source: 'seed', serving_g: 100, kcal, protein_g, carbs_g: 10, fat_g: 5, portions,
});
const RICE = food(1, 'Arroz blanco, cocido', 130, 2.7, [{ label: '1 taza', grams: 158 }]);
const CHICKEN = food(2, 'Pechuga de pollo, asada', 165, 31);
const OIL = food(3, 'Aceite de oliva', 884, 0, [{ label: '1 cucharada', grams: 14 }]);
const SEEN = {
  sight: 'comida',
  items: [
    { said: 'arroz blanco', foodId: RICE.id, portion: 0, amount: 1, grams: 158, guessed: false },
    { said: 'pollo en tiras', foodId: CHICKEN.id, portion: null, amount: 150, grams: 150, guessed: false },
    { said: 'salsa macha', foodId: null },
  ],
};

function planOf(tracking: 'portions') {
  const answers = toAnswers({
    goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '88', trainingDays: 4, trainingMinutes: 60,
    trainTime: 'evening', meals: 4, method: 'mexican', cooking: 'cook', tracking,
  } as Parameters<typeof toAnswers>[0])!;
  const today = new Date().toISOString().slice(0, 10);
  return { id: 'plan', startedOn: today, updatedAt: `${today}T00:00:00Z`, answers, state: {}, targets: buildNutriPlan(answers, { today }).targets };
}

async function diary(page: Page, { allowed = true, plan = null }: { allowed?: boolean; plan?: object | null } = {}) {
  const server = {
    /** Lo que contesta el modelo al ver la foto, por turnos; un número es el código del error. */
    seen: [SEEN] as (object | number)[],
    broken: false,
    /** Mientras no se cumplan, no contestan: ver la foto y entender lo escrito. */
    looking: Promise.resolve(),
    reading: Promise.resolve(),
    sent: [] as { url: string; body: Record<string, unknown> }[],
  };
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const [method, url] = [request.method(), new URL(request.url()).pathname];
    const body = (method === 'GET' ? {} : (request.postDataJSON() ?? {})) as Record<string, unknown>;
    if (method !== 'GET') server.sent.push({ url, body });
    if (url === '/api/ai') return route.fulfill({ json: { available: true, allowed: allowed || method === 'PUT' } });
    if (url === '/api/ai/plate') {
      const answer = server.seen.length > 1 ? server.seen.shift()! : server.seen[0];
      await server.looking;
      if (typeof answer === 'number') return route.fulfill({ status: answer, json: { error: answer === 403 ? 'ai_not_allowed' : 'ai_busy' } }).catch(() => {});
      // Si la canceló, ya no hay a quién contestar.
      return route.fulfill({ json: { ...answer, left: 29 } }).catch(() => {});
    }
    if (url === '/api/ai/food') {
      await server.reading;
      return route.fulfill({ json: { items: [{ said: 'una cucharada de aceite', foodId: OIL.id, portion: 0, amount: 1, grams: 14, guessed: false }], left: 28 } });
    }
    if (url === '/api/ai/label') return route.fulfill({ json: { label: null, left: 28 } });
    if (url === '/api/ai/ticket') return route.fulfill({ json: { store: 'soriana', date: null, cut: false, lines: [{ good: 'avena', text: 'AVENA 475G', grams: 475, loose: false, price: 23.5, doubt: false }], left: 7 } });
    if (url === '/api/nutrition/logs') return route.fulfill(server.broken ? { status: 500, json: {} } : { status: 201, json: { logs: [] } });
    if (url === '/api/nutrition/targets') return route.fulfill({ json: { target: { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 } } });
    if (url === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
    if (url === '/api/market') return route.fulfill({ json: { prefs: { stores: ['soriana', 'walmart'], maxStops: 1, minSaving: 100, city: null }, prices: [] } });
    if (url === '/api/market/prices') return route.fulfill({ json: { offers: [], late: [] } });
    if (url === '/api/foods') return route.fulfill({ json: { foods: [RICE, CHICKEN, OIL] } });
    if (/^\/api\/nutrition\/\d/.test(url)) return route.fulfill({ json: { logs: [], totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, status: 'empty' } });
    // Lo demás de la pantalla no hace falta aquí.
    return route.fulfill({ status: 500, json: { error: 'server_error' } });
  });
  await page.goto('/nutricion');
  return server;
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Añadir alimento' });
/** Una promesa que se cumple cuando la prueba quiere. */
const wait = () => {
  let done = () => {};
  const promise = new Promise<void>((resolve) => { done = resolve; });
  return { promise, done };
};
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('del plato al diario: lo que vio, en medidas de la casa, con su margen y lo que falte', async ({ page }) => {
  const server = await diary(page);
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  const box = sheet(page);
  await expect(box.getByRole('heading', { name: 'Esto vi en tu foto' })).toBeFocused();
  await expect(box.getByRole('img', { name: 'La foto que tomaste' })).toBeVisible();
  // Va entera, vuelta a dibujar y sin pasar de 1024 px por lado.
  const { photo } = server.sent.find(({ url }) => url === '/api/ai/plate')!.body as { photo: string };
  const size = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  }, photo);
  expect(photo).toMatch(/^data:image\/jpeg;base64,/);
  expect(Math.max(...size)).toBeLessThanOrEqual(1024);

  await expect(box.getByLabel('Cantidad de Arroz blanco, cocido')).toHaveValue('1');
  await expect(box.getByLabel('Medida de Arroz blanco, cocido')).toHaveValue('0');
  await expect(box.getByLabel('Cantidad de Pechuga de pollo, asada')).toHaveValue('150');
  await expect(box.getByText('No dijiste cuánto', { exact: false })).toHaveCount(0);
  await expect(box.getByText('No encontré «salsa macha».')).toBeVisible();
  // 205 del arroz y 248 del pollo.
  await expect(box.getByText('Total: 453 kcal · 51 g de proteína')).toBeVisible();
  await expect(box.getByText('Por foto, lo real suele andar entre 290 y 700 kcal.')).toBeVisible();

  await box.getByLabel('¿Falta algo?').fill('una cucharada de aceite');
  await box.getByRole('button', { name: 'Agregar' }).click();
  await expect(box.getByLabel('Cantidad de Aceite de oliva')).toHaveValue('1');
  await expect(box.getByLabel('¿Falta algo?')).toHaveValue('');
  await expect(box.getByText(/^Total: 577 kcal/)).toBeVisible();
  await box.getByRole('button', { name: 'Más Pechuga de pollo, asada' }).click();
  await expect(box.getByText(/^Total: 593 kcal/)).toBeVisible();
  expect(await fits(page)).toBe(true);

  server.broken = true;
  await box.getByRole('button', { name: 'Guardar 3 alimentos' }).click();
  await expect(box.getByText('No se pudo guardar. Inténtalo otra vez.')).toBeVisible();
  server.broken = false;
  await box.getByRole('button', { name: 'Guardar 3 alimentos' }).click();
  await expect(box).toBeHidden();
  const saved = server.sent.filter(({ url }) => url === '/api/nutrition/logs').map(({ body }) => body as { items: object[]; requestId: string });
  expect(saved[1].items).toEqual([
    { foodId: RICE.id, servings: 1.58 },
    { foodId: CHICKEN.id, servings: 1.6 },
    { foodId: OIL.id, servings: 0.14 },
  ]);
  // Reintentar lo mismo no lo anota dos veces.
  expect(saved[1].requestId).toBe(saved[0].requestId);
});

test('si la foto no es de comida o el modelo está ocupado, se dice y se puede seguir', async ({ page }) => {
  const server = await diary(page);
  server.seen = [{ sight: 'comida', items: [] }, 503, SEEN];
  await page.getByLabel('Foto del plato').setInputFiles({ name: 'rota.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no es una foto') });
  const box = sheet(page);
  await expect(box.getByText('No pude abrir esa foto. Prueba con otra.')).toBeVisible();
  await box.getByLabel('Foto de tu comida').setInputFiles(PHOTO);
  await expect(box.getByText('No vi comida en esa foto. Prueba con otra, o escríbelo.')).toBeVisible();
  await expect(box.getByLabel('O escribe qué comiste')).toBeVisible();
  await box.getByLabel('Usar otra foto').setInputFiles(PHOTO);
  await expect(box.getByText('Está tardando más de lo normal. Inténtalo otra vez.')).toBeVisible();
  await box.getByRole('button', { name: 'Reintentar' }).click();
  await expect(box.getByRole('heading', { name: 'Esto vi en tu foto' })).toBeVisible();
  await box.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(box.getByRole('img')).toHaveCount(0);
  await expect(box.getByLabel('O escribe qué comiste')).toBeFocused();
});

test('sin permiso, primero lo pide y después ve la misma foto', async ({ page }) => {
  const server = await diary(page, { allowed: false });
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await expect(page.getByText('la foto de tu comida, de precios o de una etiqueta', { exact: false })).toBeVisible();
  expect(server.sent.some(({ url }) => url === '/api/ai/plate')).toBe(false);
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Esto vi en tu foto' })).toBeVisible();
});

test('una etiqueta se va al lector de etiquetas, y unos precios, a la lista del súper', async ({ page }) => {
  const server = await diary(page, { plan: planOf('portions') });
  server.seen = [{ sight: 'etiqueta', items: [] }, { sight: 'precios', items: [] }];
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await sheet(page).getByRole('button', { name: 'Leer la etiqueta' }).click();
  await expect(page.getByText('No encontré una tabla nutrimental en la foto.', { exact: false })).toBeVisible();
  await page.getByRole('dialog', { name: 'Foto a la etiqueta' }).getByRole('button', { name: 'Cerrar' }).click();
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();

  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await sheet(page).getByRole('button', { name: 'Llevarla a mi lista' }).click();
  await expect(page).toHaveURL(/\/nutricion\/super$/);
  await expect(page.getByRole('heading', { name: 'Revisa los precios' })).toBeFocused();
  await expect(page.getByText('AVENA 475G')).toBeVisible();
});

test('con el plan por porciones no sale ni una caloría', async ({ page }) => {
  await diary(page, { plan: planOf('portions') });
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  const box = sheet(page);
  await expect(box.getByRole('heading', { name: 'Esto vi en tu foto' })).toBeVisible();
  await expect(box.getByText(/kcal/)).toHaveCount(0);
  await expect(box.getByText(/de proteína/)).toHaveCount(0);
});

test('mientras se lee lo que falta no se puede guardar sin eso', async ({ page }) => {
  const server = await diary(page);
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  const box = sheet(page);
  await box.getByLabel('¿Falta algo?').fill('una cucharada de aceite');
  const oil = wait();
  server.reading = oil.promise;
  await box.getByRole('button', { name: 'Agregar' }).click();
  await expect(box.getByRole('button', { name: 'Guardar 2 alimentos' })).toBeDisabled();
  oil.done();
  await expect(box.getByRole('button', { name: 'Guardar 3 alimentos' })).toBeEnabled();
});

test('otra foto se suma a la comida; si se tomó desde afuera, primero pregunta', async ({ page }) => {
  const server = await diary(page);
  const drink = { sight: 'comida', items: [{ said: 'más arroz', foodId: RICE.id, portion: null, amount: 60, grams: 60, guessed: false }] };
  server.seen = [SEEN, drink, drink, drink];
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  const box = sheet(page);
  await box.getByLabel('Sumar otra foto').setInputFiles(PHOTO);
  await expect(box.getByRole('button', { name: 'Guardar 3 alimentos' })).toBeEnabled();

  await page.keyboard.press('Escape');
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await expect(box.getByText('Esta comida sigue sin guardar.', { exact: false })).toBeVisible();
  await box.getByRole('button', { name: 'Sumarla' }).click();
  await expect(box.getByRole('button', { name: 'Guardar 4 alimentos' })).toBeEnabled();

  await page.keyboard.press('Escape');
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await box.getByRole('button', { name: 'Empezar de cero' }).click();
  await expect(box.getByRole('button', { name: 'Guardar 1 alimento' })).toBeEnabled();
});

test('con dos fotos seguidas solo cuenta la última', async ({ page }) => {
  const server = await diary(page);
  server.seen = [SEEN, { sight: 'comida', items: [SEEN.items[1]] }];
  const slow = wait();
  server.looking = slow.promise;
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  const box = sheet(page);
  await expect(box.getByText('Viendo tu comida…', { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  server.looking = Promise.resolve();
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await expect(box.getByRole('button', { name: 'Guardar 1 alimento' })).toBeEnabled();
  slow.done();
  await page.waitForTimeout(300);
  await expect(box.getByRole('button', { name: 'Guardar 1 alimento' })).toBeEnabled();
});

test('si el permiso ya no vale, lo pide otra vez y la foto no se pierde', async ({ page }) => {
  const server = await diary(page);
  server.seen = [403, SEEN];
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await sheet(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Esto vi en tu foto' })).toBeVisible();
});

test('sin plan de alimentación, la foto de precios también se lee', async ({ page }) => {
  const server = await diary(page);
  server.seen = [{ sight: 'precios', items: [] }];
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await sheet(page).getByRole('button', { name: 'Llevarla a mi lista' }).click();
  await expect(page.getByRole('heading', { name: 'Revisa los precios' })).toBeFocused();
});
