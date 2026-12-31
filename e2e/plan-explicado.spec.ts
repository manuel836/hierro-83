/** «Explícamelo en corto» en Tu plan, con la API simulada. */
import { expect, test, type Page } from '@playwright/test';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildNutriPlan, startState } from '../lib/nutriplan/plan';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const TODAY = '2026-12-28';
const DRAFT = {
  goal: 'lose', sex: 'male', ageText: '32', heightText: '176', weightText: '90', trainingDays: 4, trainingMinutes: 60,
  trainTime: 'evening', meals: 4, method: 'mexican', knownText: '3040',
};
const EXPLAINED = [
  { title: 'Qué busca tu plan', text: 'Bajar grasa cuidando tu músculo.' },
  { title: 'Por qué esas cantidades', text: 'Comes un poco menos de lo que gastas.' },
  { title: 'En qué fijarte', text: 'Llega a tu proteína del día.' },
];

async function open(page: Page, { allowed = true }: { allowed?: boolean } = {}) {
  const answers = toAnswers(DRAFT as Parameters<typeof toAnswers>[0])!;
  const built = buildNutriPlan(answers, { today: TODAY });
  const plan = { id: 'plan', startedOn: TODAY, updatedAt: `${TODAY}T00:00:00Z`, answers, state: startState(built, TODAY), targets: built.targets };
  const server = { allowed, answers: [] as (number | 'wait')[], sent: [] as unknown[] };
  await page.route(/\/api\//, async (route) => {
    const [method, url] = [route.request().method(), new URL(route.request().url()).pathname];
    if (url === '/api/ai') {
      if (method === 'PUT') server.allowed = true;
      return route.fulfill({ json: { available: true, allowed: server.allowed } });
    }
    if (url === '/api/ai/explain') {
      server.sent.push(route.request().postDataJSON());
      const next = server.answers.shift();
      if (next === 'wait') return;
      if (next) return route.fulfill({ status: next, json: { error: next === 429 ? 'ai_limit' : 'ai_failed' } });
      return route.fulfill({ json: { explained: EXPLAINED, left: 20 } });
    }
    if (url === '/api/nutrition/plan') return route.fulfill({ json: { plan, start: null } });
    return route.fulfill({ status: 500, json: { error: 'server_error' } });
  });
  await page.clock.setFixedTime(new Date(`${TODAY}T15:30:00-06:00`));
  await page.goto('/nutricion/plan');
  return server;
}
const card = (page: Page) => page.getByRole('region', { name: 'Tu plan en corto' });
const button = (page: Page, name = 'Explícamelo en corto') => card(page).getByRole('button', { name });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('primero el aviso; al aceptar, el plan en tres partes', async ({ page }) => {
  const server = await open(page, { allowed: false });
  await button(page).click();
  await expect(page.getByRole('heading', { name: 'Antes de usar la IA' })).toBeFocused();
  await expect(page.getByText('para explicarte tu plan, sus números', { exact: false })).toBeVisible();
  expect(server.sent).toEqual([]);
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  for (const { title, text } of EXPLAINED) {
    await expect(card(page).getByRole('heading', { name: title })).toBeVisible();
    await expect(card(page).getByText(text)).toBeVisible();
  }
  expect(server.sent).toEqual([{}]);
  await expect(card(page).getByRole('link', { name: 'revisión de la semana' })).toHaveAttribute('href', '/revision');
  expect(await fits(page)).toBe(true);
});

test('si falla lo dice y se reintenta; sin usos ya no hay botón', async ({ page }) => {
  const server = await open(page);
  server.answers = [502, 429];
  await button(page).click();
  await expect(card(page).getByRole('alert')).toHaveText('No pude resumirlo. Inténtalo otra vez.');
  await button(page, 'Reintentar').click();
  await expect(card(page).getByRole('alert')).toContainText('dudas y revisiones');
  await expect(card(page).getByRole('button')).toHaveCount(0);
});

test('se puede cancelar y volver a pedir', async ({ page }) => {
  const server = await open(page);
  server.answers = ['wait'];
  await button(page).click();
  await expect(card(page).getByText('Resumiendo tu plan…')).toBeVisible();
  await button(page, 'Cancelar').click();
  await button(page).click();
  await expect(card(page).getByText(EXPLAINED[0].text)).toBeVisible();
});
