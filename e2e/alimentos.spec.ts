/** Alimentos propios, con la API simulada: leer la etiqueta con una foto, corregir y borrar. */
import { expect, test, type Page } from '@playwright/test';
import { readLabel } from '../lib/ai/label';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildNutriPlan } from '../lib/nutriplan/plan';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 } });

/** Lo que el modelo copia de una etiqueta. */
const COOKIES = `porción | 3 galletas (30 g)
columnas | por 100 g | por porción
Contenido energético | 510 kcal (2134 kJ) | 153 kcal (640 kJ)
Proteínas | 6.0 g | 1.8 g
Grasas totales | 26 g | 7.8 g
Hidratos de carbono disponibles | 62 g | 18.6 g
Sodio | 650 mg | 195 mg`;
/** Cualquier foto sirve: lo que contesta el modelo está simulado. */
const PHOTO = 'evals/tickets/sams.jpg';
const SALSA = {
  id: '11111111-1111-4111-8111-111111111111', user_id: 'yo', name: 'Mi salsa', brand: 'Casera', source: 'custom', serving_g: 100,
  kcal: 50, protein_g: 1, carbs_g: 5, fat_g: 2, portions: [],
};
const RICE = {
  id: '22222222-2222-4222-8222-222222222222', user_id: null, name: 'Arroz blanco cocido', source: 'seed', serving_g: 100,
  kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3, portions: [],
};

type Food = Omit<typeof SALSA, 'user_id'> & { user_id: string | null; hidden?: boolean };

/** Un plan que cuenta porciones, no calorías. */
function portionsPlan() {
  const answers = toAnswers({
    goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '88', trainingDays: 4, trainingMinutes: 60,
    trainTime: 'evening', meals: 4, method: 'mexican', cooking: 'cook', tracking: 'portions',
  } as Parameters<typeof toAnswers>[0])!;
  const today = new Date().toISOString().slice(0, 10);
  return { id: 'plan', startedOn: today, updatedAt: `${today}T00:00:00Z`, answers, state: {}, review: null, targets: buildNutriPlan(answers, { today }).targets };
}

async function diary(page: Page, { allowed = true, plan = null }: { allowed?: boolean; plan?: object | null } = {}) {
  const server = {
    /** Guardar, corregir y borrar fallan. */
    broken: false,
    foods: [{ ...SALSA }, { ...RICE }] as Food[],
    /** Lo que contesta el modelo, por turnos; un número es el código del error. */
    answers: [COOKIES] as (string | number)[],
    sent: [] as { url: string; method: string; body: Record<string, unknown> }[],
  };
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const [method, url] = [request.method(), new URL(request.url()).pathname];
    const body = (method === 'GET' ? {} : (request.postDataJSON() ?? {})) as Record<string, unknown>;
    if (method !== 'GET') server.sent.push({ url, method, body });
    if (url === '/api/ai' && method === 'PUT') return route.fulfill({ json: { available: true, allowed: true } });
    if (url === '/api/ai') return route.fulfill({ json: { available: true, allowed } });
    if (url === '/api/ai/label') {
      const answer = server.answers.length > 1 ? server.answers.shift()! : server.answers[0];
      if (typeof answer === 'number') return route.fulfill({ status: answer, json: { error: answer === 429 ? 'ai_limit' : 'ai_busy' } });
      return route.fulfill({ json: { label: readLabel(answer), left: 29 } });
    }
    if (url === '/api/nutrition/targets') return route.fulfill({ json: { target: { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 } } });
    if (url === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
    if (/^\/api\/nutrition\/\d/.test(url)) {
      return route.fulfill({ json: { logs: [], totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, status: 'empty' } });
    }
    if (url.startsWith('/api/foods/barcode/')) return route.fulfill({ status: 404, json: { error: 'product_not_found' } });
    const [, id, action] = /^\/api\/foods\/([^/]+)(?:\/(.+))?$/.exec(url) ?? [];
    const food = server.foods.find((one) => one.id === id);
    if (server.broken && method !== 'GET') return route.fulfill({ status: 500, json: { error: 'server_error' } });
    if (food && method === 'PATCH') return route.fulfill({ json: { food: Object.assign(food, body) } });
    if (food && (method === 'DELETE' || action === 'restore')) {
      food.hidden = method === 'DELETE';
      return route.fulfill({ json: { ok: true, food } });
    }
    if (url === '/api/foods' && method === 'POST') {
      const created = { ...body, user_id: 'yo', source: 'custom' } as unknown as Food;
      server.foods.push(created);
      return route.fulfill({ status: 201, json: { food: created } });
    }
    if (url === '/api/foods') return route.fulfill({ json: { foods: server.foods.filter((one) => !one.hidden) } });
    // Lo demás de la pantalla no hace falta aquí.
    return route.fulfill({ status: 500, json: { error: 'server_error' } });
  });
  await page.goto('/nutricion');
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  await expect(page.getByLabel('Buscar alimento')).toBeVisible();
  return server;
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const take = (page: Page) => page.getByLabel(/^(Tomar o elegir|Usar otra) foto$/).setInputFiles(PHOTO);
const value = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const values = async (page: Page) =>
  Promise.all(['Porción (g)', 'Kcal', 'Proteína (g)', 'Carbohidratos (g)', 'Grasa (g)'].map((name) => value(page, name).inputValue()));

test('foto a la etiqueta: llena los valores, se revisan junto a la foto y se guarda', async ({ page }) => {
  const server = await diary(page);
  await page.getByRole('button', { name: 'Foto a la etiqueta' }).click();
  await expect(page.getByText('La foto se manda a Cloudflare', { exact: false })).toBeVisible();
  await take(page);
  await expect(page.getByRole('heading', { name: 'Crear alimento propio' })).toBeFocused();
  await expect(page.getByAltText('Tu foto de la etiqueta')).toBeVisible();
  expect(await values(page)).toEqual(['100', '510', '6', '62', '26']);
  expect(await fits(page)).toBe(true);
  // Se manda achicada, en JPEG.
  expect(String(server.sent.find(({ url }) => url === '/api/ai/label')!.body.photo)).toMatch(/^data:image\/jpeg;base64,/);

  await page.getByRole('button', { name: 'Guardar alimento' }).click();
  await expect(page.getByText('Completa el nombre, la porción y los cuatro valores.')).toBeVisible();
  await value(page, 'Nombre').fill('Galletas de avena');
  await page.getByRole('button', { name: 'Guardar alimento' }).click();
  // Ya se puede anotar, también por porción.
  await expect(page.getByRole('dialog', { name: 'Galletas de avena' }).getByRole('button', { name: '3 galletas (30 g)' })).toBeVisible();
  expect(server.sent.at(-1)!.body).toMatchObject({
    name: 'Galletas de avena', serving_g: 100, kcal: 510, protein_g: 6, carbs_g: 62, fat_g: 26,
    portions: [{ label: '3 galletas', grams: 30 }], micronutrients: { sodium_mg: 650 },
  });
});

test('lo que no cuadra se marca, y al corregirlo se quita', async ({ page }) => {
  const server = await diary(page);
  // Un decimal que no va y otro que falta.
  server.answers = [COOKIES.replace('26 g | 7.8 g', '2.6 g | 7.8 g').replace('6.0 g | 1.8 g', '60 g | 1.8 g')];
  await page.getByRole('button', { name: 'Foto a la etiqueta' }).click();
  await take(page);
  await expect(value(page, 'Proteína (g)')).toHaveAccessibleDescription('No cuadra: revísalo');
  await expect(value(page, 'Grasa (g)')).toHaveAccessibleDescription('No cuadra: revísalo');
  await expect(value(page, 'Kcal')).not.toHaveAccessibleDescription(/.+/);
  await expect(page.getByText(/^Los gramos suman más que los 100 g de la porción\./)).toBeVisible();
  await value(page, 'Proteína (g)').fill('6');
  await expect(value(page, 'Proteína (g)')).not.toHaveAccessibleDescription(/.+/);
  await expect(page.getByText(/^Con esos gramos serían unas 295 kcal\./)).toBeVisible();
  await value(page, 'Grasa (g)').fill('26');
  await expect(page.getByText('No cuadra: revísalo')).toHaveCount(0);
  await expect(page.getByText(/^(Con esos|Los) gramos/)).toHaveCount(0);
});

test('una foto que no sirve, el modelo ocupado y sin usos: se dice qué pasó y no se pierde nada', async ({ page }) => {
  const server = await diary(page);
  server.answers = ['nada', 503, 429, COOKIES];
  await page.getByRole('button', { name: 'Crear alimento propio' }).click();
  await value(page, 'Nombre').fill('Barra de cacahuate');
  await page.getByRole('button', { name: 'Leer la etiqueta con una foto' }).click();
  await page.getByLabel('Tomar o elegir foto').setInputFiles({ name: 'rota.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no es una foto') });
  await expect(page.getByText('No pude abrir esa foto. Prueba con otra.')).toBeVisible();
  await take(page);
  await expect(page.getByText('No encontré una tabla nutrimental en la foto.', { exact: false })).toBeVisible();
  await take(page);
  await expect(page.getByText('Está tardando más de lo normal. Inténtalo otra vez.')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText(/^Ya usaste tus 30 comidas escritas y etiquetas de hoy\./)).toBeVisible();
  expect(await fits(page)).toBe(true);
  await page.getByRole('dialog').getByRole('button', { name: 'Reintentar' }).click();
  expect((await values(page))[1]).toBe('510');
  await expect(value(page, 'Nombre')).toHaveValue('Barra de cacahuate');
});

test('sin permiso, primero lo pide', async ({ page }) => {
  await diary(page, { allowed: false });
  await page.getByRole('button', { name: 'Foto a la etiqueta' }).click();
  await expect(page.getByText('la foto de tu ticket o de una etiqueta', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Aceptar y usarla' }).click();
  await take(page);
  expect((await values(page))[0]).toBe('100');
});

test('corregir uno propio: por otra porción se convierte, y su tamaño no cambia', async ({ page }) => {
  const server = await diary(page);
  // Los de la biblioteca no se corrigen.
  await page.getByRole('button', { name: /^Arroz blanco cocido/ }).click();
  await expect(page.getByRole('button', { name: 'Corregir o borrar este alimento' })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  await page.getByText('Los que creaste (1)').click();
  await page.getByRole('button', { name: /^Mi salsa/ }).first().click();
  await page.getByRole('button', { name: 'Corregir o borrar este alimento' }).click();
  await expect(page.getByRole('heading', { name: 'Corregir alimento' })).toBeFocused();
  await expect(page.getByText('Lo que ya registraste no cambia.')).toBeVisible();
  expect(await values(page)).toEqual(['100', '50', '1', '5', '2']);
  await value(page, 'Porción (g)').fill('30');
  await expect(page.getByText('Se guarda por 100 g, como estaba, para que tu diario no cambie.')).toBeVisible();
  await value(page, 'Kcal').fill('24');
  await value(page, 'Proteína (g)').fill('0.6');
  await value(page, 'Carbohidratos (g)').fill('3');
  await value(page, 'Grasa (g)').fill('1.2');
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('dialog', { name: 'Mi salsa' })).toBeVisible();
  const { method, body } = server.sent.at(-1)!;
  expect(method).toBe('PATCH');
  expect(body).toEqual({
    name: 'Mi salsa', brand: 'Casera', kcal: 80, protein_g: 2, carbs_g: 10, fat_g: 4, portions: [{ label: '1 porción', grams: 30 }],
  });
});

test('un código que nadie tiene: se le toma foto y se guarda con su código', async ({ page }) => {
  const server = await diary(page);
  await page.getByRole('button', { name: 'Escanear código de barras' }).click();
  await page.getByLabel('Código a mano (8 a 14 dígitos)').fill('7501000300730');
  await page.getByRole('button', { name: 'Buscar código' }).click();
  await expect(page.getByText('puedes tomarle una foto', { exact: false })).toBeVisible();
  // Con el formulario abierto, la lista no estorba; lo que se busque sí se ve.
  await expect(page.getByRole('button', { name: /^Arroz blanco cocido/ })).toHaveCount(0);
  await page.getByLabel('Buscar alimento').fill('arroz');
  await expect(page.getByRole('button', { name: /^Arroz blanco cocido/ })).toBeVisible();
  await page.getByLabel('Buscar alimento').fill('');
  await value(page, 'Nombre').fill('Galletas de avena');
  await page.getByRole('button', { name: 'Leer la etiqueta con una foto' }).click();
  await take(page);
  await expect(page.getByAltText('Tu foto de la etiqueta')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar alimento' }).click();
  await expect(page.getByRole('dialog', { name: 'Galletas de avena' })).toBeVisible();
  expect(server.sent.at(-1)!.body).toMatchObject({ name: 'Galletas de avena', barcode: '7501000300730', kcal: 510 });
});

test('por porciones: ni al buscar, ni al elegir cuánto, ni al avisar se ve una caloría', async ({ page }) => {
  const server = await diary(page, { plan: portionsPlan() });
  const rice = page.getByRole('button', { name: /^Arroz blanco cocido/ });
  await expect(rice).toContainText('100 g');
  await expect(rice).not.toContainText(/kcal|P 2/);
  await rice.click();
  await expect(page.getByRole('dialog', { name: 'Arroz blanco cocido' })).toContainText('100 g · 1 porción de 100 g');
  await expect(page.getByRole('dialog', { name: 'Arroz blanco cocido' })).not.toContainText(/kcal/);
  await page.getByRole('dialog', { name: 'Arroz blanco cocido' }).getByRole('button', { name: 'Cancelar' }).click();
  server.answers = [COOKIES.replace('26 g | 7.8 g', '2.6 g | 7.8 g')];
  await page.getByRole('button', { name: 'Foto a la etiqueta' }).click();
  await take(page);
  await expect(page.getByText(/^Las calorías no cuadran con los gramos\./)).toBeVisible();
  await expect(page.getByText(/\d kcal/)).toHaveCount(0);
});

test('borrar: ya no sale, y se puede deshacer', async ({ page }) => {
  const server = await diary(page);
  await page.getByLabel('Buscar alimento').fill('salsa');
  await page.getByRole('button', { name: /^Mi salsa/ }).first().click();
  await page.getByRole('button', { name: 'Corregir o borrar este alimento' }).click();
  // Si falla, se dice junto al botón y no se quita.
  server.broken = true;
  await page.getByRole('button', { name: 'Borrar alimento' }).click();
  await expect(page.getByText('No se pudo borrar. Inténtalo otra vez.')).toBeInViewport();
  server.broken = false;
  await page.getByRole('button', { name: 'Borrar alimento' }).click();
  await expect(page.getByText('Borraste «Mi salsa». Lo que ya registraste se queda.')).toBeVisible();
  await expect(page.getByText('No encontrado — crear alimento propio.')).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByRole('button', { name: /^Mi salsa/ }).first()).toBeVisible();
  await expect(page.getByText('Borraste «Mi salsa».', { exact: false })).toHaveCount(0);
});
