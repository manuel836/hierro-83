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
const PORK = food(4, 'Lomo de cerdo, asado', 242, 27);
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
    /** La biblioteca, con lo que suele comer si la prueba lo pone. */
    library: { foods: [RICE, CHICKEN, OIL] } as { foods: object[]; usual?: Record<string, number>; recentIds?: string[] },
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
    if (url === '/api/foods') return route.fulfill({ json: server.library });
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

const usually = (server: Awaited<ReturnType<typeof diary>>, usual: Record<string, number>) => {
  server.library = { foods: [RICE, CHICKEN, OIL, PORK], usual, recentIds: [PORK.id, RICE.id, CHICKEN.id] };
};
/** La biblioteca se lee al abrir la pantalla: se cambia y se vuelve a cargar. */
async function reviewWith(page: Page, usual: Record<string, number>, options: Parameters<typeof diary>[1] = {}) {
  const server = await diary(page, options);
  usually(server, usual);
  await page.reload();
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await expect(sheet(page).getByRole('heading', { name: 'Esto vi en tu foto' })).toBeVisible();
  return server;
}

test('lo que suele anotar se pone con un toque, sin perder el foco ni mover el lugar', async ({ page }) => {
  await reviewWith(page, { [CHICKEN.id]: 1.8, [RICE.id]: 1.6 });
  const box = sheet(page);
  // El arroz ya coincide (158 g contra 160): solo se ofrece el pollo.
  await expect(box.getByRole('button', { name: /^Sueles anotar/ })).toHaveCount(1);
  const offer = box.getByRole('button', { name: 'Sueles anotar 180 g' });
  // Ya a la vista, para que tocarlo no desplace la hoja.
  await offer.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const at = (await offer.boundingBox())!;
  expect(at.height).toBeGreaterThanOrEqual(48);
  expect(await fits(page)).toBe(true);
  await offer.click();
  await expect(box.getByLabel('Cantidad de Pechuga de pollo, asada')).toHaveValue('180');
  // Al campo no: en el teléfono abriría el teclado.
  await expect(box.getByText('Puse lo que sueles anotar.')).toBeFocused();
  await expect(box.getByText(/^Total: 502 kcal/)).toBeVisible();
  await expect(offer).toHaveCount(0);
  const status = (await box.getByText('Puse lo que sueles anotar.').boundingBox())!;
  expect(Math.abs(status.y - at.y)).toBeLessThan(1);
  expect(Math.abs(status.height - at.height)).toBeLessThan(1);
});

test('lo que ya corrigió a mano no se le discute', async ({ page }) => {
  await reviewWith(page, { [CHICKEN.id]: 1.8 });
  const box = sheet(page);
  await expect(box.getByRole('button', { name: 'Sueles anotar 180 g' })).toBeVisible();
  await box.getByLabel('Cantidad de Pechuga de pollo, asada').fill('90');
  await expect(box.getByRole('button', { name: /^Sueles anotar/ })).toHaveCount(0);
});

test('en medida de la casa, y también cuando la cantidad no se entiende', async ({ page }) => {
  await reviewWith(page, { [RICE.id]: 3.16 });
  const box = sheet(page);
  await box.getByLabel('Cantidad de Arroz blanco, cocido').fill('x');
  await box.getByRole('button', { name: 'Sueles anotar 2 × 1 taza (316 g)' }).click();
  await expect(box.getByLabel('Cantidad de Arroz blanco, cocido')).toHaveValue('2');
  await expect(box.getByLabel('Medida de Arroz blanco, cocido')).toHaveValue('0');
  await expect(box.getByRole('button', { name: /^Sueles anotar/ })).toHaveCount(0);
});

test('cambiar pollo por cerdo conserva los gramos y guarda el alimento nuevo', async ({ page }) => {
  const server = await reviewWith(page, {});
  const box = sheet(page);
  await box.getByRole('button', { name: 'Cambiar Pechuga de pollo, asada' }).click();
  const option = box.getByRole('button', { name: 'Lomo de cerdo, asado' });
  // Con opciones a la vista no se abre el teclado.
  await expect(option).toBeFocused();
  expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await fits(page)).toBe(true);
  await option.click();
  await expect(box.getByLabel('Cantidad de Lomo de cerdo, asado')).toHaveValue('150');
  await expect(box.getByRole('button', { name: 'Cambiar Lomo de cerdo, asado' })).toBeFocused();
  await expect(box.getByText('pollo en tiras', { exact: false })).toBeVisible();
  // 205 del arroz y 363 del cerdo.
  await expect(box.getByText(/^Total: 568 kcal/)).toBeVisible();
  await box.getByRole('button', { name: 'Guardar 2 alimentos' }).click();
  await expect(box).toBeHidden();
  const saved = server.sent.find(({ url }) => url === '/api/nutrition/logs')!.body as { items: object[] };
  expect(saved.items).toEqual([{ foodId: RICE.id, servings: 1.58 }, { foodId: PORK.id, servings: 1.5 }]);
});

test('cambiar no mueve los gramos aunque el nuevo tenga medidas, y dos renglones iguales no ofrecen doble', async ({ page }) => {
  await reviewWith(page, { [RICE.id]: 3.16 });
  const box = sheet(page);
  await expect(box.getByRole('button', { name: /^Sueles anotar/ })).toHaveCount(1);
  await box.getByLabel('Cantidad de Pechuga de pollo, asada').fill('143');
  await box.getByRole('button', { name: 'Cambiar Pechuga de pollo, asada' }).click();
  await box.getByRole('button', { name: 'Arroz blanco, cocido' }).last().click();
  // Una taza son 158 g: 143 se quedan en gramos.
  await expect(box.getByLabel('Cantidad de Arroz blanco, cocido').last()).toHaveValue('143');
  await expect(box.getByLabel('Medida de Arroz blanco, cocido').last()).toHaveValue('grams');
  await expect(box.getByRole('button', { name: /^Sueles anotar/ })).toHaveCount(0);
});

test('cambiar escribiendo: Enter elige la primera, Escape y Cancelar no cambian nada', async ({ page }) => {
  const server = await reviewWith(page, {});
  const box = sheet(page);
  const swap = box.getByRole('button', { name: 'Cambiar Pechuga de pollo, asada' });
  await swap.click();
  await box.getByLabel('¿Qué es?').fill('quinoa');
  await expect(box.getByText('No lo encontré. Quítalo y créalo en Buscar.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(box).toBeVisible();
  await expect(box.getByLabel('¿Qué es?')).toHaveCount(0);
  await expect(swap).toBeFocused();
  await swap.click();
  await box.getByRole('button', { name: 'Cancelar' }).click();
  await expect(swap).toBeFocused();

  await swap.click();
  await box.getByLabel('¿Qué es?').fill('aceite');
  await page.keyboard.press('Enter');
  // 150 g en cucharadas quedarían en más de ocho: van en gramos.
  await expect(box.getByLabel('Cantidad de Aceite de oliva')).toHaveValue('150');
  expect(server.sent.map(({ url }) => url)).toEqual(['/api/ai/plate']);
});

test('por porciones se cambia y se acepta lo de siempre sin ver calorías', async ({ page }) => {
  await reviewWith(page, { [CHICKEN.id]: 1.8 }, { plan: planOf('portions') });
  const box = sheet(page);
  await box.getByRole('button', { name: 'Sueles anotar 180 g' }).click();
  await box.getByRole('button', { name: 'Cambiar Pechuga de pollo, asada' }).click();
  await expect(box.getByRole('button', { name: 'Lomo de cerdo, asado' })).toBeVisible();
  await expect(box.getByText(/kcal/)).toHaveCount(0);
});
