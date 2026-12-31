/** Lo que cuesta una comida del menú, con la API simulada: en la tarjeta y en su hoja de precios. */
import { expect, test, type Page } from '@playwright/test';
import { GOOD_BY_FOOD, GOOD_BY_ID } from '../lib/market/goods';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildDayMenu } from '../lib/nutriplan/menu';
import { buildNutriPlan, startState } from '../lib/nutriplan/plan';
import type { NutriAnswers } from '../lib/nutriplan/types';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const TODAY = '2026-12-28';
const DRAFT = {
  goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '88', trainingDays: 4, trainingMinutes: 60,
  trainTime: 'evening', meals: 4, method: 'mexican',
  // Fijo, para que el menú no dependa de cómo se estime el gasto.
  knownText: '3020',
};
const STORES = ['walmart', 'soriana'];

const answersWith = (over: Partial<NutriAnswers>) => ({ ...toAnswers(DRAFT as Parameters<typeof toAnswers>[0])!, ...over });

/** La primera comida de hoy, la que sale abierta, y lo que se compra para ella. */
function firstMeal(over: Partial<NutriAnswers> = {}) {
  const answers = answersWith(over);
  const { targets } = buildNutriPlan(answers, { today: TODAY });
  const meal = buildDayMenu({ answers, target: targets.default, date: TODAY, overrides: {} }).meals[0];
  const goods = [...new Set(meal.items.map(({ slug }) => GOOD_BY_FOOD.get(slug)!.id))];
  return { meal, goods, searched: goods.filter((good) => GOOD_BY_ID.get(good)!.search).sort() };
}

// De Sam's no hay precios guardados: ahí solo cuenta lo que se anote.
/** Un precio a granel de $1 el gramo: nada que ver con los guardados. */
const offer = (good: string, over: object = {}) => ({
  good, store: 'walmart', label: 'x', grams: 1000, loose: true, price: 1000, seenOn: TODAY, source: 'local', ...over,
});

interface Options {
  over?: Partial<NutriAnswers>;
  stores?: string[];
  prices?: object[];
}

async function open(page: Page, { over = {}, stores = STORES, prices = [] }: Options = {}) {
  const answers = answersWith(over);
  const built = buildNutriPlan(answers, { today: TODAY });
  const plan = {
    id: 'plan', startedOn: TODAY, updatedAt: `${TODAY}T00:00:00Z`, answers, state: startState(built, TODAY), targets: built.targets,
  };
  /** `market` y `profeco`: si contestan. `hold`: PROFECO espera a que se suelte. */
  const server = { market: true, profeco: true, hold: null as Promise<void> | null, asked: [] as string[][] };
  await page.route(/\/api\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
    if (url.pathname === '/api/market') {
      if (!server.market) return route.fulfill({ status: 500, json: {} });
      return route.fulfill({ json: { prefs: { stores, maxStops: 1, minSaving: 100, city: null }, prices } });
    }
    if (url.pathname === '/api/market/prices') {
      const goods = url.searchParams.get('goods')!.split(',');
      server.asked.push(goods);
      await server.hold;
      if (!server.profeco) return route.fulfill({ status: 500, json: {} });
      return route.fulfill({ json: { offers: goods.map((good) => offer(good)), late: [] } });
    }
    if (/^\/api\/nutrition\/\d/.test(url.pathname)) return route.fulfill({ json: { logs: [], dayType: 'default' } });
    return route.fulfill({ json: {} });
  });
  await page.clock.setFixedTime(new Date(`${TODAY}T08:00:00-06:00`));
  await page.goto('/nutricion/menu');
  return server;
}

const card = (page: Page, over: Partial<NutriAnswers> = {}) =>
  page.getByRole('region', { name: firstMeal(over).meal.label, exact: true });
const row = (page: Page) => card(page).getByRole('button', { name: /Ver precios/ });
const sheet = (page: Page) => page.getByRole('dialog', { name: firstMeal().meal.title });
const lines = (page: Page) => sheet(page).getByRole('list', { name: 'Ingredientes' }).getByRole('listitem');
const fits = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('[role=dialog] .overflow-y-auto')].every(
      (el) => el.scrollWidth <= el.clientWidth,
    ),
  );

test('al abrir la comida dice cuánto cuesta; la hoja pide solo sus productos y el total cambia', async ({ page }) => {
  const server = await open(page);
  const { meal, searched } = firstMeal();
  await expect(row(page)).toContainText(/^Cuesta (unos )?\$[\d,]+/);
  expect((await row(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const before = await row(page).innerText();
  expect(server.asked).toEqual([]);

  let release = () => {};
  server.hold = new Promise<void>((done) => (release = done));
  await row(page).click();
  await expect(sheet(page).getByRole('status')).toHaveText('Buscando precios de hoy…');
  await expect(lines(page)).toHaveCount(meal.items.length);
  await expect(lines(page).first()).toContainText(meal.items[0].name);
  await expect(lines(page).first()).toContainText(/(g|kg|ml|L) de compra/);
  await expect(lines(page).first()).toContainText('PROFECO de otra ciudad');
  const total = sheet(page).locator('p.text-xl');
  const saved = await total.innerText();
  const at = (await lines(page).first().boundingBox())!.y;

  release();
  await expect(lines(page).first()).toContainText('Walmart · PROFECO, 28 dic');
  await expect(total).not.toHaveText(saved);
  await expect(sheet(page).getByRole('status')).toHaveText('');
  // El panel puede crecer un renglón de tienda, pero el aviso no deja hueco que brinque.
  expect(Math.abs((await lines(page).first().boundingBox())!.y - at)).toBeLessThan(24);
  expect(server.asked.flat().sort()).toEqual(searched);
  await expect(sheet(page).getByText('en la tienda pagas el paquete completo', { exact: false })).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: 'Ver lista del súper' })).toHaveAttribute('href', '/nutricion/super');
  expect(await fits(page)).toBe(true);

  // La tarjeta queda igual que la hoja, y al volver a abrirla no se pregunta otra vez.
  await page.keyboard.press('Escape');
  await expect(row(page)).toBeFocused();
  await expect(row(page)).not.toHaveText(before);
  const times = server.asked.length;
  await row(page).click();
  await expect(lines(page).first()).toContainText('PROFECO, 28 dic');
  expect(server.asked).toHaveLength(times);
});

test('el precio que anotó manda', async ({ page }) => {
  const { goods } = firstMeal();
  await open(page, {
    stores: ['soriana'],
    prices: [offer(goods[0], { id: 'mio', store: 'soriana', price: 2000, seenOn: '2026-12-20', source: 'mine' })],
  });
  await row(page).click();
  await expect(lines(page).filter({ hasText: 'tu precio' })).toContainText('Soriana · tu precio, 20 dic');
});

test('si falta un precio lo dice, y si faltan todos solo ofrece verlos', async ({ page }) => {
  const { meal, goods } = firstMeal();
  const missing = meal.items.filter(({ slug }) => GOOD_BY_FOOD.get(slug)!.id !== goods[0]).length;
  await open(page, { stores: ['sams'], prices: [offer(goods[0], { id: 'mio', store: 'sams', source: 'mine' })] });
  await expect(row(page)).toContainText(`, sin contar ${missing} ingrediente${missing === 1 ? '' : 's'}`);
  await row(page).click();
  await expect(lines(page).filter({ hasText: 'sin precio' })).toHaveCount(missing);
  expect(await fits(page)).toBe(true);
});

test('sin ningún precio, el renglón solo dice «Ver precios»', async ({ page }) => {
  await open(page, { stores: ['sams'] });
  await expect(row(page)).toHaveText('Ver precios');
  await row(page).click();
  await expect(sheet(page).getByText('No hay precio de estos ingredientes.')).toBeVisible();
});

test('PROFECO no contesta: se queda con lo que tenía y se puede reintentar', async ({ page }) => {
  const server = await open(page);
  server.profeco = false;
  await row(page).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Faltan algunos precios de hoy: esos son los últimos que tenía.');
  await expect(lines(page).first()).toContainText('PROFECO de otra ciudad');
  expect(await fits(page)).toBe(true);
  server.profeco = true;
  await sheet(page).getByRole('button', { name: 'Reintentar' }).click();
  await expect(lines(page).first()).toContainText('PROFECO, 28 dic');
  await expect(sheet(page).getByRole('button', { name: 'Reintentar' })).toBeHidden();
});

test('sin conexión usa los guardados, lo dice y no pregunta', async ({ page, context }) => {
  const server = await open(page);
  await expect(row(page)).toBeVisible();
  await context.setOffline(true);
  await row(page).click();
  await expect(sheet(page).getByRole('status')).toHaveText('Sin conexión: son los precios guardados.');
  expect(server.asked).toEqual([]);
});

test('si /api/market falla, sale lo guardado en el teléfono; sin nada guardado, no sale el costo', async ({ page }) => {
  const server = await open(page);
  server.market = false;
  await page.reload();
  await expect(card(page).getByRole('listitem').first()).toBeVisible();
  await expect(row(page)).toHaveCount(0);

  // La lista del súper deja guardado lo último.
  server.market = true;
  await page.goto('/nutricion/super');
  await expect(page.getByRole('button', { name: 'Mis tiendas' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('hierro83-super-ultimo'))).not.toBeNull();
  server.market = false;
  await page.goto('/nutricion/menu');
  await expect(row(page)).toContainText('Cuesta');
  await row(page).click();
  await expect(sheet(page).getByRole('status')).toHaveText('No se pudo actualizar: son los precios guardados.');
});

test('por porciones se ve el costo y ninguna caloría', async ({ page }) => {
  const over = { tracking: 'portions' } as const;
  await open(page, { over });
  const button = card(page, over).getByRole('button', { name: /Ver precios/ });
  await expect(button).toContainText('Cuesta');
  await button.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('body')).not.toContainText('kcal');
  expect(await fits(page)).toBe(true);
});
