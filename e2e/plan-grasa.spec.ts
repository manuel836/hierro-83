/**
 * E2E — cuestionario de nutrición: grasa corporal, peso de los últimos 3 meses,
 * meta recomendada y visto bueno médico. API simulada (page.route).
 */
import { expect, test, type Page } from '@playwright/test';
import { activityOf, formulaMaintenance } from '../lib/nutriplan/energy';
import type { NutriAnswers } from '../lib/nutriplan/types';

const DRAFT_KEY = 'h83-nutriplan-draft';
const BASE = { goal: 'lose', sex: 'male', ageText: '30', heightText: '170', weightText: '80' };

test.use({ viewport: { width: 320, height: 700 } });

type Body = { answers: Record<string, unknown> };

/** Abre el cuestionario con lo ya escrito y llega a «Edad, estatura y peso». */
async function open(page: Page, draft: Record<string, unknown> = {}) {
  const sent: Body[] = [];
  await page.route('**/api/**', (route) => {
    const request = route.request();
    if (new URL(request.url()).pathname !== '/api/nutrition/plan') return route.fulfill({ json: {} });
    if (request.method() !== 'POST') return route.fulfill({ json: { plan: null, start: null } });
    sent.push(request.postDataJSON());
    return route.fulfill({ status: 201, json: { plan: {} } });
  });
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    [DRAFT_KEY, JSON.stringify({ draft: { ...BASE, ...draft }, step: 'body' })] as const,
  );
  await page.goto('/nutricion/plan');
  return sent;
}

const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
/** Recién llegado a una pregunta no se aceptan toques, para que uno doble no la salte. */
async function tap(page: Page, name: string, role: 'button' | 'checkbox' = 'button') {
  await page.waitForTimeout(400);
  await page.getByRole(role, { name, exact: role === 'button' }).click();
}
const option = async (page: Page, start: string) => {
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: new RegExp(`^${start}`) }).click();
};

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

async function toBody(page: Page) {
  await title(page, 'Por tu seguridad');
  await tap(page, 'Nada de esto');
  await tap(page, 'Nada malo');
  await title(page, 'Edad, estatura y peso');
}

async function toTrend(page: Page) {
  await toBody(page);
  await tap(page, 'Siguiente');
  await title(page, '¿Qué hizo tu peso en los últimos 3 meses?');
}

async function toFat(page: Page) {
  await toTrend(page);
  await option(page, 'No sé');
  await option(page, 'De 1 a 3 años');
  await title(page, '¿Cuánta grasa corporal tienes?');
}

/** Contesta lo que falta hasta el plan y lo empieza. */
async function finish(page: Page, sent: Body[]) {
  const ready = page.getByRole('heading', { level: 1, name: 'Tu plan está listo' });
  const heading = page.getByRole('heading', { level: 1 });
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(400);
    if (await ready.isVisible()) break;
    const now = await heading.innerText();
    const skip = page.getByRole('button', { name: /^(Siguiente|Saltar|Ninguna|Ninguno|No compito|No lo sé|Sin peso meta)$/ });
    if (now === '¿Cuánta grasa corporal tienes?') {
      await option(page, 'A ojo');
      await option(page, 'No sé');
    } else if (await skip.count()) {
      await skip.last().click();
    } else {
      await page.locator('main :is([role="group"], li) button:enabled').first().click();
    }
    await expect(heading).not.toHaveText(now);
  }
  await page.getByRole('button', { name: 'Empezar este plan' }).click();
  await expect.poll(() => sent.length).toBe(1);
  return sent[0].answers;
}

async function leanAdvice(page: Page) {
  const sent = await open(page);
  await toFat(page);
  await option(page, 'Sé mi porcentaje');
  await page.getByLabel('Porcentaje de grasa').fill('10');
  await tap(page, 'Siguiente');
  await expect(page.getByText('Elige con qué lo mediste.')).toBeVisible();
  await tap(page, 'Báscula o plicómetro');
  await fits(page);
  await tap(page, 'Siguiente');
  await title(page, 'Mejor ganar músculo');
  await expect(page.getByText(/Ya tienes poca grasa \(10 %\)/)).toBeVisible();
  await fits(page);
  return sent;
}

function expectDevice(answers: Record<string, unknown>) {
  expect(answers.fat).toEqual({ pct: 10, from: 'device', atKg: 80 });
  expect(JSON.stringify(answers)).not.toMatch(/waist|neck|hip|trend|lostOnPurpose/);
}

test('poca grasa y quiere bajar: acepta ganar músculo', async ({ page }) => {
  const sent = await leanAdvice(page);
  await tap(page, 'Cambiar a ganar músculo');
  await title(page, '¿Tienes un peso meta?');
  // Volver atrás cae en la grasa: el aviso ya no sale.
  await tap(page, 'Pregunta anterior');
  await title(page, '¿Cuánta grasa corporal tienes?');
  await tap(page, 'Siguiente');
  await title(page, '¿Tienes un peso meta?');
  const answers = await finish(page, sent);
  expect(answers.goal).toBe('gain');
  expectDevice(answers);
});

test('poca grasa y sigue con su objetivo', async ({ page }) => {
  const sent = await leanAdvice(page);
  await tap(page, 'Seguir con mi objetivo');
  await title(page, '¿Tienes un peso meta?');
  const answers = await finish(page, sent);
  expect(answers.goal).toBe('lose');
  expectDevice(answers);
});

test('con cinta: enseña el resultado y con medidas que no cuadran no avanza', async ({ page }) => {
  await open(page);
  await toFat(page);
  await option(page, 'Medirme con cinta');
  await expect(page.getByLabel('Cadera')).toHaveCount(0);
  const next = page.getByRole('button', { name: 'Siguiente', exact: true });
  // Lo abierto queda a la vista, debajo del encabezado.
  const header = (await page.getByRole('banner').boundingBox())!;
  const hint = page.getByText('Mide sin apretar y soltando el aire.');
  await expect(hint).toBeInViewport();
  expect((await hint.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
  const place = () => next.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  const before = await place();
  await page.getByLabel('Cintura').fill('55');
  await page.getByLabel('Cuello').fill('55');
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Revisa tus medidas: no cuadran.');
  await tap(page, 'Siguiente');
  await title(page, '¿Cuánta grasa corporal tienes?');
  await page.getByLabel('Cintura').fill('100');
  await page.getByLabel('Cuello').fill('38');
  await expect(page.getByRole('main').getByRole('status')).toHaveText('Te sale cerca de 28 %. La cinta puede fallar unos 4 puntos.');
  expect(await place()).toBe(before);
  await fits(page);
  // Las medidas se quedan en el borrador del teléfono.
  expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).toContain('"waistText":"100"');
  await tap(page, 'Siguiente');
  await expect(page.getByRole('heading', { level: 1, name: '¿Cuánta grasa corporal tienes?' })).toHaveCount(0);
});

test('bajó sin buscarlo: no puede seguir y no se guarda', async ({ page }) => {
  await open(page);
  await toTrend(page);
  await option(page, 'Bajó');
  await tap(page, 'Siguiente');
  await expect(page.getByText('Dime si lo buscabas.')).toBeVisible();
  await tap(page, 'No');
  await expect(page.getByText(/Bajar de peso sin buscarlo puede tener muchas causas/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver a nutrición' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Siguiente', exact: true })).toHaveCount(0);
  await fits(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), DRAFT_KEY)).not.toContain('lostOnPurpose');
  // Al volver se pregunta otra vez.
  await page.reload();
  await title(page, 'Por tu seguridad');
  await tap(page, 'Nada de esto');
  await tap(page, 'Nada malo');
  await title(page, '¿Qué hizo tu peso en los últimos 3 meses?');
  await tap(page, 'Siguiente');
  await expect(page.getByText('Dime si lo buscabas.')).toBeVisible();
});

test('un porcentaje que no cabe en su cuerpo no avanza', async ({ page }) => {
  await open(page, { weightText: '110' });
  await toFat(page);
  await option(page, 'Sé mi porcentaje');
  await page.getByLabel('Porcentaje de grasa').fill('10');
  await tap(page, 'Báscula o plicómetro');
  await tap(page, 'Siguiente');
  await expect(page.getByText(/^No cuadra con tu peso y tu estatura/)).toBeVisible();
  await fits(page);
  await page.getByLabel('Porcentaje de grasa').fill('30');
  await tap(page, 'Siguiente');
  await title(page, '¿Tienes un peso meta?');
});

test('un borrador de antes regresa a la pregunta de su peso', async ({ page }) => {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [DRAFT_KEY, JSON.stringify({ draft: { ...BASE, bodyFat: 'average', experience: 'mid', trainingDays: 4 }, step: 'job' })] as const,
  );
  await open(page);
  await title(page, 'Por tu seguridad');
  await tap(page, 'Nada de esto');
  await tap(page, 'Nada malo');
  await title(page, '¿Qué hizo tu peso en los últimos 3 meses?');
});

test('presión alta: puede hacer el plan sin bajar', async ({ page }) => {
  const sent = await open(page, { goalWeightText: '72' });
  await title(page, 'Por tu seguridad');
  await tap(page, 'Presión alta', 'checkbox');
  await tap(page, 'Seguir');
  await expect(page.getByRole('button', { name: 'Ya tengo el visto bueno de mi médico' })).toBeVisible();
  await fits(page);
  await tap(page, 'Todavía no: hacerlo sin bajar');
  await tap(page, 'Nada malo');
  const answers = await finish(page, sent);
  expect(answers).toMatchObject({ goal: 'maintain', lowSodium: true, gentle: false, goalWeightKg: null });
});

test('presión alta y quería subir: si acepta bajar, antes pide el visto bueno', async ({ page }) => {
  await open(page, { goal: 'gain' });
  await title(page, 'Por tu seguridad');
  await tap(page, 'Presión alta', 'checkbox');
  await tap(page, 'Seguir');
  await tap(page, 'Entendido, seguir');
  await tap(page, 'Nada malo');
  await tap(page, 'Siguiente');
  await option(page, 'No sé');
  await option(page, 'De 1 a 3 años');
  await option(page, 'Sé mi porcentaje');
  await page.getByLabel('Porcentaje de grasa').fill('30');
  await tap(page, 'Escáner DEXA');
  await tap(page, 'Siguiente');
  await title(page, 'Mejor bajar primero');
  await tap(page, 'Cambiar a bajar grasa');
  await title(page, 'Por tu seguridad');
  await tap(page, 'Seguir');
  await expect(page.getByRole('button', { name: 'Entendido, seguir' })).toHaveCount(0);
  await tap(page, 'Ya tengo el visto bueno de mi médico');
  await tap(page, 'Nada malo');
  // Sigue donde iba.
  await title(page, '¿Tienes un peso meta?');
});

test('diabetes sin visto bueno: no arma plan', async ({ page }) => {
  const sent = await open(page);
  await title(page, 'Por tu seguridad');
  await tap(page, 'Diabetes', 'checkbox');
  await tap(page, 'Seguir');
  await tap(page, 'Todavía no lo tengo');
  await expect(page.getByRole('main').getByRole('status')).toHaveText(/^Habla primero con tu médico/);
  await expect(page.getByRole('link', { name: 'Volver a nutrición' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ya tengo el visto bueno de mi médico' })).toHaveCount(0);
  await fits(page);
  await tap(page, 'Me equivoqué, corregir');
  await expect(page.getByRole('checkbox', { name: /^Diabetes/ })).toHaveAttribute('aria-checked', 'true');
  expect(sent).toHaveLength(0);
});

test('bajó 4 kg a propósito: de lo que comía sale su gasto', async ({ page }) => {
  const sent = await open(page, { knownText: '2000' });
  await toTrend(page);
  await option(page, 'Bajó');
  await page.getByLabel('¿Cuántos kilos?').fill('4');
  await tap(page, 'Sí');
  await fits(page);
  await tap(page, 'Siguiente');
  await option(page, 'De 1 a 3 años');
  const heading = page.getByRole('heading', { level: 1 });
  await title(page, '¿Cuánta grasa corporal tienes?');
  await option(page, 'A ojo');
  await option(page, 'No sé');
  // Hasta la pregunta de las calorías, lo primero de cada una.
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(400);
    const now = await heading.innerText();
    if (now === '¿Sabes cuántas calorías comías en esos meses?') break;
    const skip = page.getByRole('button', { name: /^(Siguiente|No compito|Sin peso meta)$/ });
    if (await skip.count()) await skip.last().click();
    else await page.locator('main [role="group"] button').first().click();
    await expect(heading).not.toHaveText(now);
  }
  await title(page, '¿Sabes cuántas calorías comías en esos meses?');
  await expect(page.getByLabel('Calorías que comías al día')).toHaveValue('');
  // Lo que no cuadra con su cuerpo se dice, no se ignora.
  await page.getByLabel('Calorías que comías al día').fill('1100');
  await tap(page, 'Siguiente');
  await expect(page.getByText(/^Con esas calorías tu peso no habría cambiado así/)).toBeVisible();
  await page.getByLabel('Calorías que comías al día').fill('2500');
  await fits(page);
  await tap(page, 'Siguiente');
  const answers = await finish(page, sent);
  // 2500 + 4 × 7700 / 91 = 2838; la mitad la pone la ecuación.
  const a = answers as unknown as NutriAnswers;
  expect(answers.knownMaintenance).toBe(Math.round((2838.46 + formulaMaintenance(a, activityOf(a).pal)) / 20) * 10);
});
