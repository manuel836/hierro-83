/**
 * E2E — avisos del plan de alimentación: relación con la comida, más de 10 horas de
 * cardio y alergia grave (plan sin menú). API simulada (page.route).
 */
import { expect, test, type Page } from '@playwright/test';
import { buildNutriPlan } from '../lib/nutriplan/plan';
import type { NutriAnswers } from '../lib/nutriplan/types';

const DRAFT_KEY = 'h83-nutriplan-draft';
const BASE = { goal: 'lose', sex: 'male', ageText: '30', heightText: '170', weightText: '80' };
const COUNTING = '¿Qué sientes cuando cuentas o vigilas lo que comes?';
const SEVERE = '¿Has tenido una reacción grave, o te recetaron adrenalina?';

test.use({ viewport: { width: 320, height: 700 } });

type Body = { answers: Record<string, unknown> };

/** Abre el cuestionario con lo ya escrito; guarda lo que se envía. */
async function open(page: Page, draft: Record<string, unknown> = {}) {
  const sent: Body[] = [];
  const requests: string[] = [];
  await page.route('**/api/**', (route) => {
    const request = route.request();
    requests.push(`${request.url()} ${request.postData() ?? ''}`);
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
  return { sent, requests };
}

const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
/** Recién llegado a una pregunta no se aceptan toques, para que uno doble no la salte. */
async function tap(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.getByRole('button', { name, exact: true }).click();
}

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

async function toCounting(page: Page) {
  await title(page, 'Por tu seguridad');
  await tap(page, 'Nada de esto');
  await title(page, COUNTING);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
}

/** Contesta las cinco preguntas con los primeros `yes` en «Sí». */
async function scoff(page: Page, yes: number) {
  await tap(page, 'A veces, culpa o ansiedad');
  const groups = page.getByRole('group', { name: /^¿(Usted|Le preocupa|Cree|Ha perdido)/ });
  await expect(groups).toHaveCount(5);
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  await expect(page.getByText('Contesta las cinco para seguir.')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    const button = groups.nth(i).getByRole('button', { name: i < yes ? 'Sí' : 'No', exact: true });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await button.click();
  }
  await fits(page);
  await tap(page, 'Siguiente');
}

/** Contesta lo que falta y empieza el plan; devuelve lo enviado y las preguntas que salieron. */
async function finish(page: Page, sent: Body[]) {
  const ready = page.getByRole('heading', { level: 1, name: 'Tu plan está listo' });
  const heading = page.getByRole('heading', { level: 1 });
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(400);
    if (await ready.isVisible()) break;
    const now = await heading.innerText();
    seen.push(now);
    const skip = page.getByRole('button', { name: /^(Siguiente|Saltar|Ninguna|Ninguno|No compito|No lo sé|Sin peso meta)$/ });
    if (now === '¿Cuánta grasa corporal tienes?') {
      await page.getByRole('button', { name: /^A ojo/ }).click();
      await page.waitForTimeout(400);
      await page.getByRole('button', { name: 'No sé', exact: true }).click();
    } else if (await skip.count()) {
      await skip.last().click();
    } else {
      await page.locator('main :is([role="group"], li) button:enabled').first().click();
    }
    await expect(heading).not.toHaveText(now);
  }
  await fits(page);
  await page.getByRole('button', { name: 'Empezar este plan' }).click();
  await expect.poll(() => sent.length).toBe(1);
  return { answers: sent[0].answers, seen };
}

test('mucha angustia: no arma plan y el teléfono se puede tocar', async ({ page }) => {
  const { sent } = await open(page);
  await toCounting(page);
  await tap(page, 'Mucha angustia');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('no te armo un plan');
  await expect(page.getByRole('link', { name: '800 911 2000' })).toHaveAttribute('href', 'tel:8009112000');
  await expect(page.getByRole('link', { name: 'Volver a nutrición' })).toBeInViewport();
  await expect(page.getByRole('button', { name: /^(Siguiente|Seguir)$/ })).toHaveCount(0);
  await fits(page);
  expect(sent).toHaveLength(0);
});

test('a veces culpa, con un «sí»: porciones y con calma, sin guardar las respuestas', async ({ page }) => {
  const { sent, requests } = await open(page);
  await toCounting(page);
  await scoff(page, 1);
  await expect(page.getByText(/^Te armo el plan por porciones, sin números y con calma/)).toBeVisible();
  await fits(page);
  const stored = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  expect(await stored()).not.toMatch(/counting|scoff|sometimes/i);
  await tap(page, 'Seguir');
  await title(page, 'Edad, estatura y peso');
  const { answers } = await finish(page, sent);
  expect(answers).toMatchObject({ tracking: 'portions', gentle: true });
  expect(JSON.stringify(requests)).not.toMatch(/counting|scoff|sometimes|vómito/i);
  expect(await stored()).not.toMatch(/counting|scoff|sometimes|vómito/i);
});

test('con dos «sí» no sigue; al cambiar de opción se borran', async ({ page }) => {
  const { sent } = await open(page);
  await toCounting(page);
  await scoff(page, 2);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('no te armo un plan');
  await expect(page.getByRole('link', { name: 'Volver a nutrición' })).toBeInViewport();
  await expect(page.getByRole('button', { name: /^(Siguiente|Seguir)$/ })).toHaveCount(0);
  await fits(page);
  await tap(page, 'Prefiero no decirlo');
  await tap(page, 'A veces, culpa o ansiedad');
  await expect(page.getByRole('button', { name: 'Sí', exact: true, pressed: true })).toHaveCount(0);
  expect(sent).toHaveLength(0);
});

test('prefiere no decirlo y quería bajar: se queda en mantenerse', async ({ page }) => {
  const { sent } = await open(page, { goalWeightText: '72' });
  await toCounting(page);
  await tap(page, 'Prefiero no decirlo');
  await expect(page.getByText(/sin números y sin recortar comida/)).toBeVisible();
  await fits(page);
  await tap(page, 'Seguir');
  await title(page, 'Edad, estatura y peso');
  const { answers } = await finish(page, sent);
  expect(answers).toMatchObject({ goal: 'maintain', tracking: 'portions', gentle: true, goalWeightKg: null });
});

test('más de 10 horas de cardio y bajar: no avanza hasta mantener el peso', async ({ page }) => {
  const { sent } = await open(page);
  await toCounting(page);
  await tap(page, 'Nada malo');
  const heading = page.getByRole('heading', { level: 1 });
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(400);
    const now = await heading.innerText();
    if (now === '¿Haces cardio u otro deporte?') break;
    if (now === '¿Cuánta grasa corporal tienes?') {
      await page.getByRole('button', { name: /^A ojo/ }).click();
      await tap(page, 'No sé');
    } else {
      const skip = page.getByRole('button', { name: /^(Siguiente|No compito|Sin peso meta)$/ });
      if (await skip.count()) await skip.last().click();
      else await page.locator('main [role="group"] button').first().click();
    }
    await expect(heading).not.toHaveText(now);
  }
  await tap(page, 'Más de 10 horas por semana');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('No te propongo bajar');
  await expect(page.getByRole('button', { name: 'Elegir otro objetivo' })).toBeInViewport();
  await title(page, '¿Haces cardio u otro deporte?');
  await fits(page);
  await tap(page, 'Mantener mi peso');
  await title(page, '¿Cómo es tu día normal?');
  const { answers } = await finish(page, sent);
  expect(answers).toMatchObject({ goal: 'maintain', cardio: 'extreme' });
});

test('alergia grave al cacahuate: plan sin menú que termina en el diario', async ({ page }) => {
  const { sent } = await open(page);
  await toCounting(page);
  await tap(page, 'Nada malo');
  const heading = page.getByRole('heading', { level: 1 });
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(400);
    const now = await heading.innerText();
    if (now === '¿Alguna alergia o intolerancia?') break;
    if (now === '¿Cuánta grasa corporal tienes?') {
      await page.getByRole('button', { name: /^A ojo/ }).click();
      await tap(page, 'No sé');
    } else {
      const skip = page.getByRole('button', { name: /^(Siguiente|No compito|Sin peso meta|No lo sé)$/ });
      if (await skip.count()) await skip.last().click();
      else await page.locator('main :is([role="group"], li) button:enabled').first().click();
    }
    await expect(heading).not.toHaveText(now);
  }
  await tap(page, 'Cacahuate');
  await expect(page.getByText(SEVERE)).toBeInViewport();
  await tap(page, 'Siguiente');
  await expect(page.getByText('Dime si has tenido una reacción grave.')).toBeVisible();
  await page.getByRole('group', { name: SEVERE }).getByRole('button', { name: 'Sí', exact: true }).click();
  await expect(page.getByText(/^Tu plan irá sin menú ni recetas/)).toBeInViewport();
  await fits(page);
  await tap(page, 'Siguiente');
  const { answers, seen } = await finish(page, sent);
  expect(answers.noMenu).toBe(true);
  expect(seen.join()).not.toMatch(/Qué te gusta|Cuánto cocinas|presupuesto/);
  await expect(page).toHaveURL(/\/nutricion$/);
});

/** Un plan sin menú, como lo contesta el servidor. */
function withoutMenu(over: Partial<NutriAnswers> = {}) {
  const answers: NutriAnswers = {
    goal: 'maintain', sex: 'male', age: 30, heightCm: 170, weightKg: 70, goalWeightKg: null,
    bodyFat: 'average', experience: 'mid', job: 'sitting', steps: '5-8k', trainingDays: 3,
    trainingMinutes: 60, cardio: 'none', trainTime: 'evening', sleep: '7-plus', dayPattern: 'same',
    pace: 'normal', meals: 4, hungry: 'even', method: 'flexible', diet: 'omnivore',
    allergens: ['peanut'], noMenu: true, excluded: [], unavailable: [], favorites: [], cooking: 'quick',
    budget: 'normal', eatingOut: 'rarely', tracking: 'macros', knownMaintenance: null, dietedWeeks: 0,
    obstacles: [], sugaryDrinks: 'none', alcohol: 'none', caffeine: 'none', bedtime: 23,
    supplements: [], gentle: false, lowSodium: false, meet: null, ...over,
  };
  const { targets } = buildNutriPlan(answers, { today: '2026-12-31' });
  return { id: 'p1', startedOn: '2026-12-31', updatedAt: '2026-12-31T00:00:00Z', answers, state: { maintenance: 2500, source: 'formula', caloriesSince: '2026-12-31', dietSince: '2026-12-31', break: null }, targets };
}

test('con un plan sin menú, la tarjeta no ofrece menú y sus pantallas solo avisan', async ({ page }) => {
  const plan = withoutMenu();
  // Lo que quedó guardado de un plan anterior, con menú.
  await page.addInitScript(
    (old) => {
      localStorage.setItem('hierro83-super-ultimo', old);
      localStorage.setItem('h83-sin-menu', '1');
    },
    JSON.stringify({ on: '2026-12-30', plan: { ...plan, answers: { ...plan.answers, noMenu: false } } }),
  );
  await page.route('**/api/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/nutrition/plan') return route.fulfill({ json: { plan, start: null } });
    if (pathname === '/api/market') return route.fulfill({ json: { prefs: { city: null, stores: [] }, prices: [] } });
    // Lo mínimo para que el diario se pinte.
    const target = plan.targets.default;
    const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    if (pathname === '/api/nutrition/targets') return route.fulfill({ json: { target } });
    if (pathname === '/api/foods') return route.fulfill({ json: { foods: [] } });
    if (pathname === '/api/meals') return route.fulfill({ json: { meals: [] } });
    if (pathname === '/api/review') return route.fulfill({ json: { review: null } });
    if (pathname.startsWith('/api/nutrition/')) return route.fulfill({ json: { logs: [], totals, days: [] } });
    return route.fulfill({ json: {} });
  });
  await page.goto('/nutricion');
  const card = page.getByRole('region', { name: 'Plan de alimentación' });
  await expect(card.getByText('Tus metas del día; tú eliges los alimentos')).toBeVisible();
  await expect(card.getByRole('link')).toHaveCount(1);
  await expect(card.getByRole('link')).toHaveAttribute('href', '/nutricion/plan');
  await fits(page);
  for (const path of ['menu', 'super', 'cocina']) {
    await page.goto(`/nutricion/${path}`);
    await title(page, 'Tu plan va sin menú');
    await expect(page.getByRole('link', { name: 'Ir a mi diario' })).toHaveAttribute('href', '/nutricion');
    await expect(page.getByRole('link', { name: 'Rehacer mi plan' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('heading')).toHaveCount(1);
    await fits(page);
  }
  await page.goto('/nutricion/plan');
  await expect(page.getByRole('link', { name: 'Ir a mi diario' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver mi menú' })).toHaveCount(0);
});

test('solo lactosa: no pregunta por la reacción', async ({ page }) => {
  await open(page);
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [DRAFT_KEY, JSON.stringify({ draft: { ...BASE, trend: 'same' }, step: 'allergens' })] as const,
  );
  await page.reload();
  await toCounting(page);
  await tap(page, 'Nada malo');
  await title(page, '¿Alguna alergia o intolerancia?');
  await tap(page, 'Lactosa');
  await expect(page.getByText(SEVERE)).toHaveCount(0);
  await tap(page, 'Siguiente');
  await title(page, '¿Qué te gusta y qué no?');
});

/** El diario con ese plan. */
async function diary(page: Page, plan: ReturnType<typeof withoutMenu>, sent: Body[] = []) {
  await page.route('**/api/**', (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === '/api/nutrition/plan') {
      if (request.method() !== 'POST') return route.fulfill({ json: { plan, start: null } });
      sent.push(request.postDataJSON());
      return route.fulfill({ status: 201, json: { plan } });
    }
    const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
    if (pathname === '/api/nutrition/targets') return route.fulfill({ json: { target: plan.targets.default } });
    if (pathname === '/api/foods') return route.fulfill({ json: { foods: [] } });
    if (pathname === '/api/meals') return route.fulfill({ json: { meals: [] } });
    if (pathname === '/api/review') return route.fulfill({ json: { review: null } });
    if (pathname.startsWith('/api/nutrition/')) return route.fulfill({ json: { logs: [], totals, days: [] } });
    return route.fulfill({ json: {} });
  });
}

test('con angustia y un plan en marcha: se le quitan los números y el recorte', async ({ page }) => {
  const sent: Body[] = [];
  await diary(page, withoutMenu({ goal: 'lose', weightKg: 90, noMenu: undefined, allergens: [] }), sent);
  await page.goto('/nutricion/plan?rehacer=1');
  await page.getByRole('button', { name: /^Bajar grasa/ }).click();
  await tap(page, 'Hombre');
  await toCounting(page);
  await tap(page, 'Mucha angustia');
  await expect(page.getByText(/^Ya tienes un plan/)).toBeVisible();
  await fits(page);
  await tap(page, 'Sí, quitarlos de mi plan');
  await expect(page.getByText(/^Listo: tu plan va por porciones/)).toBeVisible();
  // Nutrición pinta primero lo que recuerda: desde ya, sin calorías.
  expect(await page.evaluate(() => localStorage.getItem('h83-porciones'))).toBe('1');
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ replace: true, answers: { goal: 'maintain', tracking: 'portions', gentle: true, noCut: true, goalWeightKg: null } });
  await expect(page.getByRole('link', { name: 'Volver a nutrición' })).toBeVisible();

  // Cambiar la respuesta sin cerrar la página no devuelve los números.
  await tap(page, 'Nada malo');
  await expect(page.getByText(/^Por lo que marcaste antes/)).toBeVisible();
  await fits(page);
  await tap(page, 'Seguir');
  await title(page, 'Edad, estatura y peso');
  // Tampoco el recorte, ni se ofrece otra vez quitarlo.
  await tap(page, 'Pregunta anterior');
  await title(page, COUNTING);
  await tap(page, 'Mucha angustia');
  await expect(page.getByText(/^Ya tienes un plan/)).toHaveCount(0);
});

test('sin un plan en marcha no se ofrece quitarle nada', async ({ page }) => {
  await open(page);
  await toCounting(page);
  await tap(page, 'Mucha angustia');
  await expect(page.getByText(/^Ya tienes un plan/)).toHaveCount(0);
});

test('a un plan de antes se le avisa de la alergia, y «No es mi caso» lo quita', async ({ page }) => {
  await diary(page, withoutMenu({ noMenu: undefined }));
  await page.goto('/nutricion');
  const notice = page.getByRole('region', { name: 'Pregunta nueva sobre tus alergias' });
  await expect(notice).toContainText('reacción grave');
  await expect(notice.getByRole('link')).toHaveAttribute('href', '/nutricion/plan?rehacer=1');
  await fits(page);
  await notice.getByRole('button', { name: 'No es mi caso' }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Plan de alimentación' })).toBeVisible();
  await expect(notice).toHaveCount(0);
});
