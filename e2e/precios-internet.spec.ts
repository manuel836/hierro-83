/** «Buscar en internet» en los precios de una comida, con la API simulada: nunca se le pregunta a Google. */
import { expect, test, type Page } from '@playwright/test';
import { GOOD_BY_FOOD } from '../lib/market/goods';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildDayMenu } from '../lib/nutriplan/menu';
import { buildNutriPlan, startState } from '../lib/nutriplan/plan';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const TODAY = '2026-12-28';
const answers = toAnswers({
  goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '88', trainingDays: 4, trainingMinutes: 60,
  trainTime: 'evening', meals: 4, method: 'mexican', knownText: '3020',
} as Parameters<typeof toAnswers>[0])!;
const built = buildNutriPlan(answers, { today: TODAY });
const meal = buildDayMenu({ answers, target: built.targets.default, date: TODAY, overrides: {} }).meals[0];
const GOODS = [...new Set(meal.items.map(({ slug }) => GOOD_BY_FOOD.get(slug)!.id))].slice(0, 8);

const FOUND = {
  lines: [
    {
      text: 'Huevo: $77 por 30 piezas en Walmart; $72 por 30 piezas en Bodega Aurrerá.',
      sources: [
        { title: 'walmart.com.mx', url: 'https://www.walmart.com.mx/huevo' },
        { title: 'bodegaaurrera.com.mx', url: 'https://www.bodegaaurrera.com.mx/huevo' },
      ],
    },
    { text: 'Unproductoconunnombrelarguísimoquenosepartejamás: sin precio en línea', sources: [] },
  ],
  // Parecido a lo de Google: una fila de fichas que se desplaza.
  suggestions:
    '<style>.c{display:flex;gap:8px;white-space:nowrap;overflow:auto;padding:8px}a{border:1px solid #999;border-radius:16px;padding:6px 16px;font:14px sans-serif}</style>' +
    '<div class="c"><a href="https://www.google.com/search?q=huevo">precio huevo walmart</a><a href="https://www.google.com/search?q=arroz">precio arroz bodega aurrera</a></div>' +
    '<script>parent.document.body.innerHTML = "";</script>',
};

async function open(page: Page, { stores = ['walmart', 'aurrera'], allowed = true } = {}) {
  const plan = {
    id: 'plan', startedOn: TODAY, updatedAt: `${TODAY}T00:00:00Z`, answers, state: startState(built, TODAY), targets: built.targets,
  };
  /** `status`: lo que contesta la búsqueda. `hold`: espera a que se suelte. */
  const server = {
    allowed, status: 200, hold: null as Promise<void> | null, sent: [] as unknown[],
    /** Lo que contesta al guardar un precio, en orden; y lo que se le mandó. */
    saves: [] as number[], saved: [] as Record<string, unknown>[], photos: 0,
  };
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (pathname === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
    if (pathname === '/api/market') {
      return route.fulfill({ json: { prefs: { stores, maxStops: 1, minSaving: 100, city: null }, prices: [] } });
    }
    if (pathname === '/api/market/prices' && request.method() === 'POST') {
      const body = request.postDataJSON();
      server.saved.push(body);
      const status = server.saves.shift() ?? 201;
      if (status !== 201) return route.fulfill({ status, json: {} });
      const { clientId, ...price } = body;
      return route.fulfill({ status, json: { price: { ...price, id: clientId, source: 'mine' } } });
    }
    if (pathname === '/api/ai/ticket') {
      server.photos++;
      return route.fulfill({ json: { store: 'walmart', date: TODAY, cut: false, lines: [], left: 6 } });
    }
    if (pathname === '/api/market/prices') {
      const offers = searchParams.get('goods')!.split(',').map((good) => ({
        good, store: 'walmart', label: 'x', grams: 1000, loose: true, price: 100, seenOn: TODAY, source: 'local',
      }));
      return route.fulfill({ json: { offers, late: [] } });
    }
    if (pathname === '/api/ai') {
      if (request.method() === 'PUT') server.allowed = true;
      return route.fulfill({ json: { available: true, allowed: server.allowed } });
    }
    if (pathname === '/api/ai/prices') {
      server.sent.push(request.postDataJSON());
      await server.hold;
      return server.status === 200
        ? route.fulfill({ json: { found: FOUND, left: 7 } })
        : route.fulfill({ status: server.status, json: { error: server.status === 429 ? 'ai_limit' : 'ai_failed' } });
    }
    if (/^\/api\/nutrition\/\d/.test(pathname)) return route.fulfill({ json: { logs: [], dayType: 'default' } });
    return route.fulfill({ json: {} });
  });
  await page.clock.setFixedTime(new Date(`${TODAY}T08:00:00-06:00`));
  await page.goto('/nutricion/menu');
  return server;
}

const card = (page: Page) => page.getByRole('region', { name: meal.label, exact: true });
const row = (page: Page) => card(page).getByRole('button', { name: /Ver precios/ });
const sheet = (page: Page) => page.getByRole('dialog', { name: meal.title });
const search = (page: Page) => sheet(page).getByRole('button', { name: 'Buscar en internet' });
const block = (page: Page) => sheet(page).getByRole('region', { name: 'Precios en internet' });
const fits = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('[role=dialog] .overflow-y-auto')].every(
      (el) => el.scrollWidth <= el.clientWidth,
    ),
  );

test('nada se manda sin tocar; enseña tal cual con enlaces y sugerencias, sin cambiar el costo ni guardarse', async ({ page }) => {
  const server = await open(page);
  await row(page).click();
  await expect(search(page)).toBeVisible();
  await expect(block(page)).toContainText('La IA pregunta a Google por estos ingredientes en Walmart y Bodega Aurrerá.');
  expect(server.sent).toEqual([]);
  await expect(sheet(page).getByRole('list', { name: 'Ingredientes' }).getByRole('listitem').first()).toContainText('PROFECO, 28 dic');
  const total = await sheet(page).locator('p.text-xl').innerText();

  await search(page).click();
  await expect(sheet(page).getByRole('heading', { name: 'Lo que encontró Google' })).toBeVisible();
  expect(server.sent).toHaveLength(1);
  const { goods, stores } = server.sent[0] as { goods: string[]; stores: string[] };
  expect(goods).toEqual(GOODS);
  expect([...stores].sort()).toEqual(['aurrera', 'walmart']);
  for (const { text } of FOUND.lines) await expect(block(page).getByText(text, { exact: true })).toBeVisible();
  for (const { title, url } of FOUND.lines[0].sources) {
    const link = block(page).getByRole('link', { name: title, exact: true });
    await expect(link).toHaveAttribute('href', url);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const frame = sheet(page).locator('iframe[title="Búsquedas de Google"]');
  await expect(frame).toHaveAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
  // Con la CSP de la app el marco se ve, y el guion de adentro no corre.
  const chip = page.frameLocator('iframe[title="Búsquedas de Google"]').getByRole('link', { name: 'precio huevo walmart' });
  // Sin guiones adentro, Playwright no puede desplazar ahí: se desplaza el marco.
  await frame.scrollIntoViewIfNeeded();
  await expect(chip).toBeVisible();
  const inside = await page
    .frameLocator('iframe[title="Búsquedas de Google"]')
    .locator('html')
    .evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(inside).toBeLessThanOrEqual(0);
  await expect(block(page)).toContainText('Puede equivocarse y no cambia tu costo.');
  expect(await sheet(page).locator('p.text-xl').innerText()).toBe(total);
  expect(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))).not.toContain('walmart.com.mx');
  expect(await fits(page)).toBe(true);

  await page.keyboard.press('Escape');
  // La tarjeta dice lo mismo que la hoja: lo encontrado no se sumó.
  await expect(row(page)).toContainText(total.replace('Unos', 'unos'));
  await row(page).click();
  await expect(search(page)).toBeVisible();
  await expect(sheet(page).getByRole('heading', { name: 'Lo que encontró Google' })).toHaveCount(0);
  expect(server.sent).toHaveLength(1);
});

test('sin permiso sale el aviso primero; «Ahora no» no manda nada', async ({ page }) => {
  const server = await open(page, { allowed: false });
  await row(page).click();
  await search(page).click();
  await expect(sheet(page).getByRole('heading', { name: 'Antes de usar la IA' })).toBeFocused();
  await expect(sheet(page).getByText('el nombre de tus tiendas', { exact: false })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await sheet(page).getByRole('button', { name: 'Ahora no' }).click();
  expect(server.sent).toEqual([]);
  await search(page).click();
  await sheet(page).getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Lo que encontró Google' })).toBeVisible();
  expect(server.sent).toHaveLength(1);
});

test('si falla lo dice y se reintenta; sin usos ya no hay botón', async ({ page }) => {
  const server = await open(page);
  server.status = 502;
  await row(page).click();
  await search(page).click();
  await expect(block(page).getByRole('alert')).toHaveText('No pude buscarlo. Inténtalo otra vez.');
  expect(await fits(page)).toBe(true);
  server.status = 429;
  await block(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(block(page).getByRole('alert')).toContainText('Ya usaste tus 8 búsquedas y fotos de precios de hoy.');
  await expect(block(page).getByRole('button')).toHaveCount(0);
});

test('se puede cancelar, y lo que llegue después no se enseña', async ({ page }) => {
  const server = await open(page);
  let release = () => {};
  server.hold = new Promise<void>((done) => (release = done));
  await row(page).click();
  await search(page).click();
  await expect(block(page).getByRole('status')).toHaveText('Buscando en las tiendas… puede tardar 20 segundos.');
  await block(page).getByRole('button', { name: 'Cancelar' }).click();
  release();
  await expect(search(page)).toBeVisible();
  await expect(sheet(page).getByRole('heading', { name: 'Lo que encontró Google' })).toHaveCount(0);
});

test('quien solo compra en el mercado no ve el botón', async ({ page }) => {
  await open(page, { stores: ['mercado'] });
  await row(page).click();
  await expect(sheet(page).getByRole('list', { name: 'Ingredientes' })).toBeVisible();
  await expect(search(page)).toHaveCount(0);
});

const found = async (page: Page) => {
  await row(page).click();
  await expect(sheet(page).getByRole('list', { name: 'Ingredientes' }).getByRole('listitem').first()).toContainText('PROFECO, 28 dic');
  await search(page).click();
  await expect(sheet(page).getByRole('heading', { name: 'Lo que encontró Google' })).toBeVisible();
};

test('anotar un precio cambia el costo al momento y lo de Google sigue a la vista', async ({ page }) => {
  const server = await open(page);
  await found(page);
  const total = sheet(page).locator('p.text-xl');
  const before = await total.innerText();
  const note = sheet(page).getByRole('button', { name: 'Anotar precio' });
  expect((await note.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect((await sheet(page).getByText('Leer una captura').boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await note.click();
  const which = sheet(page).getByRole('combobox', { name: 'Ingrediente' });
  await expect(which).toBeFocused();
  await expect(which.locator('option')).toHaveCount(GOODS.length);
  const price = sheet(page).getByLabel('Precio en pesos');
  // Lo escribe la persona: nada de lo que dijo Google.
  await expect(price).toHaveValue('');
  await expect(sheet(page).getByRole('combobox', { name: 'Tienda' })).toHaveValue('walmart');
  await price.fill('900');
  await sheet(page).getByLabel('Cuánto trae').fill('1');
  server.saves = [500];
  const save = sheet(page).getByRole('button', { name: 'Guardar precio' });
  await save.click();
  await expect(sheet(page).getByRole('alert')).toHaveText('No se pudo guardar el precio. Inténtalo otra vez.');
  await save.click();
  await expect(sheet(page).getByText('Precio anotado.')).toBeVisible();
  expect(server.saved).toHaveLength(2);
  expect(server.saved[1].clientId).toBe(server.saved[0].clientId);
  expect(server.saved[0].good).toBe(GOODS[0]);
  await expect(total).not.toHaveText(before);
  await expect(price).toHaveValue('');
  for (const { text } of FOUND.lines) await expect(block(page).getByText(text, { exact: true })).toBeVisible();
  expect(server.sent).toHaveLength(1);
  expect(await fits(page)).toBe(true);
  await which.selectOption(GOODS[1]);
  await expect(price).toHaveValue('');
  await expect(sheet(page).getByText('Precio anotado.')).toHaveCount(0);
  const now = await total.innerText();
  await page.keyboard.press('Escape');
  await expect(row(page)).toContainText(now.replace('Unos', 'unos'));
});

test('si lo anotado es de otra tienda y no conviene, lo dice y el costo no cambia', async ({ page }) => {
  await open(page);
  await found(page);
  const total = sheet(page).locator('p.text-xl');
  const before = await total.innerText();
  await sheet(page).getByRole('button', { name: 'Anotar precio' }).click();
  await sheet(page).getByRole('combobox', { name: 'Tienda' }).selectOption({ index: 1 });
  await sheet(page).getByLabel('Precio en pesos').fill('900');
  await sheet(page).getByLabel('Cuánto trae').fill('1');
  await sheet(page).getByRole('button', { name: 'Guardar precio' }).click();
  await expect(sheet(page).getByText('Precio anotado. Tu compra sigue conviniendo en Walmart.')).toBeVisible();
  await expect(total).toHaveText(before);
});

test('la captura de la tienda llega a la lista del súper', async ({ page }) => {
  const server = await open(page);
  await found(page);
  await expect(sheet(page).getByText('haz una captura de sus precios y la app los lee', { exact: false })).toBeVisible();
  const png = await page.screenshot();
  await sheet(page).getByLabel('Leer una captura').setInputFiles({ name: 'captura.png', mimeType: 'image/png', buffer: png });
  await expect(page).toHaveURL(/\/nutricion\/super$/);
  await expect.poll(() => server.photos).toBe(1);
});

test('el formulario del súper sigue igual: se abre, guarda y se cierra', async ({ page }) => {
  const server = await open(page);
  await page.goto('/nutricion/super');
  await page.getByRole('button', { name: /^Huevo/ }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Huevo' });
  await dialog.getByRole('button', { name: 'Anotar precio' }).click();
  await expect(dialog.getByRole('button', { name: 'Ya lo tengo' })).toHaveCount(0);
  await expect(dialog.getByLabel('Precio en pesos')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Guardar precio' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Escribe el precio en pesos, por ejemplo 32.50.');
  await dialog.getByLabel('Precio en pesos').fill('80');
  await dialog.getByLabel('Cuánto trae').fill('30');
  server.saves = [500];
  await dialog.getByRole('button', { name: 'Guardar precio' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('No se pudo guardar el precio. Inténtalo otra vez.');
  await dialog.getByRole('button', { name: 'Guardar precio' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Precio anotado.');
  expect(server.saved[1].clientId).toBe(server.saved[0].clientId);
  await expect(dialog.getByRole('button', { name: 'Ya lo tengo' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Tus precios' })).toBeVisible();
  // Lo escrito antes se recuerda, menos el precio.
  await dialog.getByRole('button', { name: 'Anotar precio' }).click();
  await expect(dialog.getByLabel('Cuánto trae')).toHaveValue('30');
  await expect(dialog.getByLabel('Precio en pesos')).toHaveValue('');
});
