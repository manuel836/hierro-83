/** La foto reconoce una comida del menú, y «Voy a pesarlo», con la API simulada. */
import { expect, test, type Page } from '@playwright/test';
import foodsUsda from '../data/foods-usda.json';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildDayMenu } from '../lib/nutriplan/menu';
import { buildNutriPlan, startState } from '../lib/nutriplan/plan';
import { plannedAs } from '../lib/nutriplan/planned';
import type { NutriAnswers } from '../lib/nutriplan/types';
import { menuKey, stableId } from '../lib/nutrition/stable-id';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const PHOTO = 'evals/tickets/sams.jpg';
const TODAY = '2026-12-28';
const DRAFT = {
  goal: 'lose', sex: 'male', ageText: '32', heightText: '176', weightText: '90', trainingDays: 4, trainingMinutes: 60,
  trainTime: 'evening', meals: 4, method: 'mexican', knownText: '3040',
};
const LIBRARY = foodsUsda.map((f) => ({ ...f, id: `id-${f.slug}`, user_id: null, source: 'usda', barcode: null, brand: null, portions: [] }));
const idOf = (slug: string) => `id-${slug}`;

function planOf(over: Partial<NutriAnswers> = {}) {
  const answers = { ...toAnswers(DRAFT as Parameters<typeof toAnswers>[0])!, ...over };
  const built = buildNutriPlan(answers, { today: TODAY });
  return { id: 'plan', startedOn: TODAY, updatedAt: `${TODAY}T00:00:00Z`, answers, state: startState(built, TODAY), targets: built.targets };
}

/** La comida del menú de hoy y lo que el modelo contestaría al verla en una foto. */
function lunchOf(plan: ReturnType<typeof planOf>) {
  const menu = buildDayMenu({ answers: plan.answers, target: plan.targets.default, date: TODAY, overrides: {} });
  const meal = menu.meals.find((m) => m.slot === 'comida')!;
  // Con otros gramos que el plan: lo que se anota son los del plan.
  const items = meal.items
    .filter((i) => i.role !== 'fat')
    .map((i) => ({ said: i.name.toLowerCase(), foodId: idOf(i.slug), portion: null, amount: Math.round(i.grams * 0.9), grams: Math.round(i.grams * 0.9), guessed: false }));
  expect(plannedAs(items.map((i) => {
    const food = LIBRARY.find((f) => f.id === i.foodId)!;
    return { slug: food.slug, kcal: (food.kcal * i.grams) / food.serving_g };
  }), menu.meals)?.slot).toBe('comida');
  return { meal, seen: { sight: 'comida', items } };
}

async function open(page: Page, { over = {}, seen }: { over?: Partial<NutriAnswers>; seen?: object } = {}) {
  const plan = planOf(over);
  const lunch = lunchOf(plan);
  const server = {
    seen: seen ?? lunch.seen,
    /** Lo que contesta al anotar la comida del plan. */
    answer: 201,
    logs: [] as Record<string, unknown>[],
    sent: [] as { url: string; body: Record<string, any> }[],
  };
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const [method, url] = [request.method(), new URL(request.url()).pathname];
    const body = (method === 'GET' ? {} : (request.postDataJSON() ?? {})) as Record<string, any>;
    if (method !== 'GET') server.sent.push({ url, body });
    if (url === '/api/ai') return route.fulfill({ json: { available: true, allowed: true } });
    if (url === '/api/ai/plate') return route.fulfill({ json: { ...server.seen, left: 29 } });
    if (url === '/api/ai/food') return route.fulfill({ json: { items: (lunch.seen.items as object[]).slice(0, 1), left: 28 } });
    if (url === '/api/nutrition/plan/log') {
      if (server.answer !== 201) return route.fulfill({ status: server.answer, json: { error: 'server_error' } });
      for (const [i, { slug, grams }] of (body.items as { slug: string; grams: number }[]).entries()) {
        const food = LIBRARY.find((f) => f.slug === slug)!;
        const id = await stableId(body.requestId, menuKey(i, slug));
        server.logs.push({
          id, clientId: id, logDate: body.date, meal: body.meal, foodName: food.name, servingG: food.serving_g, servings: grams / 100,
          kcal: 1, proteinG: 1, carbsG: 1, fatG: 1,
        });
      }
      return route.fulfill({ status: 201, json: {} });
    }
    if (url === '/api/nutrition/logs') return route.fulfill({ status: 201, json: { logs: [] } });
    if (url === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
    if (url === '/api/foods') return route.fulfill({ json: { foods: LIBRARY } });
    if (url === '/api/nutrition/targets') return route.fulfill({ json: { targets: plan.targets } });
    const date = /^\/api\/nutrition\/(\d{4}-\d\d-\d\d)$/.exec(url)?.[1];
    if (date) {
      const logs = server.logs.filter((l) => l.logDate === date);
      return route.fulfill({ json: { logs, totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, dayType: 'default' } });
    }
    return route.fulfill({ status: 500, json: { error: 'server_error' } });
  });
  await page.clock.setFixedTime(new Date(`${TODAY}T15:30:00-06:00`));
  await page.goto('/nutricion');
  return { server, ...lunch };
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Añadir alimento' });
const card = (page: Page) => sheet(page).getByRole('region', { name: 'Comida de tu plan' });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const review = async (page: Page) => {
  await page.getByLabel('Foto del plato').setInputFiles(PHOTO);
  await expect(sheet(page).getByRole('heading', { name: 'Esto vi en tu foto' })).toBeVisible();
};
const logged = (server: { sent: { url: string; body: Record<string, any> }[] }) =>
  server.sent.filter(({ url }) => url === '/api/nutrition/plan/log').map(({ body }) => body);

test('pregunta, anota la comida con los gramos del plan y el menú la enseña registrada', async ({ page }) => {
  const { server, meal } = await open(page);
  await review(page);
  await expect(card(page).getByText(`${meal.label}: ${meal.title}`)).toBeVisible();
  const yes = card(page).getByRole('button', { name: 'Sí, anotarla' });
  for (const button of await card(page).getByRole('button').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  expect(await fits(page)).toBe(true);
  await yes.click();
  await expect(sheet(page)).toBeHidden();
  const [body] = logged(server);
  expect(body).toEqual({
    date: TODAY, meal: 'comida', items: meal.items.map(({ slug, grams }) => ({ slug, grams })), requestId: expect.any(String),
  });
  expect(server.sent.some(({ url }) => url === '/api/nutrition/logs')).toBe(false);
  await expect(page.getByRole('region', { name: 'Comida', exact: true }).getByRole('listitem').first()).toBeVisible();

  await page.goto('/nutricion/menu');
  await expect(page.getByRole('region', { name: meal.label, exact: true }).getByText('Registrada')).toBeVisible();
});

test('si falla lo dice y reintentar manda el mismo id', async ({ page }) => {
  const { server } = await open(page);
  await review(page);
  server.answer = 500;
  await card(page).getByRole('button', { name: 'Sí, anotarla' }).click();
  await expect(card(page).getByRole('alert')).toHaveText('No se pudo anotar. Inténtalo otra vez.');
  server.answer = 201;
  await card(page).getByRole('button', { name: 'Sí, anotarla' }).click();
  await expect(sheet(page)).toBeHidden();
  const [first, second] = logged(server);
  expect(second.requestId).toBe(first.requestId);
});

test('si ya anotó algo en esa comida, no pregunta; si lo anotó después, no pone otra encima', async ({ page }) => {
  const { server } = await open(page);
  await review(page);
  const other = { id: 'x', clientId: 'x', logDate: TODAY, meal: 'comida', foodName: 'Taco', servingG: 100, servings: 1, kcal: 1, proteinG: 1, carbsG: 1, fatG: 1 };
  server.logs.push(other);
  await card(page).getByRole('button', { name: 'Sí, anotarla' }).click();
  await expect(card(page).getByRole('alert')).toHaveText('Esa comida ya tiene algo anotado. Revisa tu diario.');
  expect(logged(server)).toEqual([]);
  await sheet(page).getByRole('button', { name: 'Empezar de nuevo' }).click();
  await sheet(page).getByLabel('Usar otra foto').or(sheet(page).getByLabel('Foto de tu comida')).setInputFiles(PHOTO);
  await expect(sheet(page).getByRole('button', { name: /^Guardar/ })).toBeEnabled();
  await expect(card(page)).toHaveCount(0);
});

test('«No» quita la tarjeta y deja la revisión; con otra foto sumada tampoco sale', async ({ page }) => {
  await open(page);
  await review(page);
  await card(page).getByRole('button', { name: 'No, es otra cosa' }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(sheet(page).getByRole('heading', { name: 'Esto vi en tu foto' })).toBeFocused();

  await sheet(page).getByRole('button', { name: 'Empezar de nuevo' }).click();
  await sheet(page).getByLabel('Usar otra foto').or(sheet(page).getByLabel('Foto de tu comida')).setInputFiles(PHOTO);
  await expect(card(page)).toBeVisible();
  await sheet(page).getByLabel('Sumar otra foto').setInputFiles(PHOTO);
  await expect(card(page)).toHaveCount(0);
});

test('en un teléfono chico se contesta sin deslizar, y «Guardar» espera la respuesta', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page);
  await review(page);
  const save = sheet(page).getByRole('button', { name: /^Guardar/ });
  await expect(save).toHaveCount(0);
  for (const button of await card(page).getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
  await card(page).getByRole('button', { name: 'No, es otra cosa' }).click();
  await expect(save).toBeEnabled();
});

test('con otra comida en la foto, o escrito, no pregunta', async ({ page }) => {
  await open(page, { seen: { sight: 'comida', items: [{ said: 'aceite', foodId: idOf('aceite-oliva'), portion: null, amount: 10, grams: 10, guessed: false }] } });
  await review(page);
  await expect(sheet(page).getByRole('button', { name: /^Guardar/ })).toBeEnabled();
  await expect(card(page)).toHaveCount(0);

  await sheet(page).getByRole('button', { name: 'Empezar de nuevo' }).click();
  await sheet(page).getByLabel('O escribe qué comiste').fill('lo de la comida');
  await sheet(page).getByRole('button', { name: 'Entender' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Esto entendí' })).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'Voy a pesarlo' })).toHaveCount(0);
});

test('por porciones pregunta sin enseñar calorías', async ({ page }) => {
  await open(page, { over: { tracking: 'portions' } });
  await review(page);
  await expect(card(page)).toBeVisible();
  await expect(sheet(page).getByText(/kcal/)).toHaveCount(0);
});

test('«Voy a pesarlo»: vacía las cantidades, pide gramos y se puede regresar', async ({ page }) => {
  const { server, seen } = await open(page);
  await review(page);
  const box = sheet(page);
  const inputs = box.getByRole('textbox', { name: /^Cantidad de/ });
  const save = box.getByRole('button', { name: /^Guardar/ });
  await box.getByRole('button', { name: 'Voy a pesarlo' }).click();
  await expect(inputs.first()).toBeFocused();
  for (const input of await inputs.all()) await expect(input).toHaveValue('');
  await expect(box.getByText('Pesa cada cosa sin el plato y escribe los gramos.')).toBeVisible();
  await expect(box.getByText('Las cantidades son un cálculo.', { exact: false })).toHaveCount(0);
  await expect(box.getByText('Escribe una cantidad válida.')).toHaveCount(0);
  await expect(save).toBeDisabled();
  expect(await fits(page)).toBe(true);

  await inputs.first().fill('120');
  await box.getByRole('button', { name: 'Usar lo de la foto' }).click();
  await expect(inputs.first()).toHaveValue('120');
  await expect(inputs.nth(1)).toHaveValue(String((seen.items as { amount: number }[])[1].amount));

  await box.getByRole('button', { name: 'Voy a pesarlo' }).click();
  const count = seen.items.length;
  for (let i = 0; i < count; i += 1) {
    await expect(save).toBeDisabled();
    await inputs.nth(i).fill(String(100 + i));
  }
  await expect(box.getByText(/^Total:/)).toBeVisible();
  await expect(box.getByText('Por foto, lo real suele andar', { exact: false })).toHaveCount(0);
  await save.click();
  await expect(box).toBeHidden();
  const body = server.sent.find(({ url }) => url === '/api/nutrition/logs')!.body as { items: { servings: number }[] };
  expect(body.items).toHaveLength(count);
  expect(body.items[1].servings).toBeGreaterThan(0);
});
