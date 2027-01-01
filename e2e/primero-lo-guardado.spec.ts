/**
 * E2E — Nutrición y Progreso pintan lo último guardado mientras el servidor contesta, y se corrigen
 * solas. API simulada, con respuestas que esperan a que la prueba las suelte.
 */
import { expect, test, type Page } from '@playwright/test';
import { buildNutriPlan } from '../lib/nutriplan/plan';
import { addDays } from '../lib/stats/calendar';
import { profile } from '../tests/nutriplan-menus';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 700 } });

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const FOOD = '11111111-1111-4111-8111-111111111111';
const TARGET = { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 };
const VIEWS = 'h83-vista:';

function planView(tracking: 'macros' | 'portions') {
  const answers = profile({ tracking });
  const { targets } = buildNutriPlan(answers, { today: TODAY });
  const state = { maintenance: 2500, source: 'formula', caloriesSince: TODAY, dietSince: TODAY, break: null };
  return { id: 'p1', answers, state, targets, startedOn: TODAY, updatedAt: `${TODAY}T00:00:00Z` };
}

/** Un servidor que se puede callar (`hold`), tirar o dejar sin sesión. */
async function server(page: Page) {
  const box = {
    kcal: 500,
    kg: 90,
    squat: 180,
    plan: null as ReturnType<typeof planView> | null,
    status: 200,
    /** Lo único que falla. */
    broken: /^$/,
    asked: [] as string[],
    waiting: null as Promise<void> | null,
    release: () => {},
    hold() {
      box.waiting = new Promise((resolve) => (box.release = resolve));
    },
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    // La respuesta es de cuando se pidió, aunque llegue después.
    box.asked.push(url.pathname);
    const json = answer(url.pathname);
    const { status, waiting } = box;
    await waiting;
    if (status === 0 || box.broken.test(url.pathname)) return route.abort();
    if (status !== 200) return route.fulfill({ status, json: { error: 'x' } });
    return route.fulfill({ json });
  });
  function answer(path: string): object {
    const totals = { kcal: box.kcal, proteinG: 40, carbsG: 30, fatG: 10 };
    if (path === `/api/nutrition/${TODAY}` || path === `/api/nutrition/${addDays(TODAY, -1)}`) {
      const logs = [{ id: 'l1', clientId: 'c1', foodId: FOOD, foodName: 'Pollo', servingG: 100, logDate: TODAY, meal: 'comida', servings: 1, ...totals }];
      return { date: path.slice(-10), logs, totals, dayType: 'default' };
    }
    if (path === '/api/foods') return { foods: [], favoriteIds: [], recentIds: [], usual: {} };
    if (path === '/api/nutrition/targets') return { targets: { default: TARGET, training: TARGET, rest: TARGET } };
    if (path === '/api/nutrition/plan') return { plan: box.plan };
    if (path === '/api/nutrition/summary') return { daysCounted: 0, mean: TARGET };
    if (path === '/api/meals') return { meals: [] };
    if (path === '/api/progress/weight') {
      const photos = [{ id: 'f1', side: 'front', logDate: TODAY, storagePath: 'x/1.jpg', signedUrl: 'https://fotos.ejemplo/secreto' }];
      return { points: [{ logDate: TODAY, weightKg: box.kg, mean7: null }], mean7: null, daysCounted: 0, latest: { logDate: TODAY, weightKg: box.kg }, goalKg: 83, startKg: 90, progressPct: 0, measurements: [], photos };
    }
    if (path === '/api/progress/prs') return { prs: [] };
    if (path === '/api/stats') return { weeklySets: [], lifts: { squat: [], bench: [], deadlift: [] }, total: { kg: box.squat + 300, squatKg: box.squat, benchKg: 100, deadliftKg: 200 }, bodyweightKg: 88 };
    if (path === '/api/goals') return { today: TODAY, goals: [], now: {}, bodyweightKg: 88, meetOn: null };
    return {};
  }
  return box;
}

// Lo que siga detenido no debe atorar el cierre de la prueba.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

const loader = (page: Page) => page.getByText(/^Cargando/);
const note = (page: Page) => page.getByText('Sin señal. Esto es lo último que se guardó en tu teléfono.');
const stored = (page: Page) =>
  page.evaluate((prefix) => Object.entries(localStorage).filter(([key]) => key.startsWith(prefix)).map(([, value]) => value).join(), VIEWS);

test('Nutrición: al volver se ve lo guardado antes de que conteste el servidor, y luego lo de ahora', async ({ page }) => {
  const box = await server(page);
  await page.goto('/nutricion');
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  box.kcal = 800;
  box.hold();
  await page.reload();
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  await expect(loader(page)).toHaveCount(0);
  await expect(note(page)).toHaveCount(0);
  // Añadir ya se puede tocar: la hoja abre en cuanto llegan los alimentos.
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  box.release();
  await expect(page.getByRole('dialog', { name: 'Añadir alimento' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByText('800 kcal').first()).toBeVisible();
  await expect(page.getByText('500 kcal')).toHaveCount(0);
});

test('Nutrición: otro día no enseña lo de hoy', async ({ page }) => {
  const box = await server(page);
  await page.goto('/nutricion');
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  box.hold();
  await page.getByRole('button', { name: 'Día anterior' }).click();
  await expect(loader(page).first()).toBeAttached();
  await expect(page.getByText('500 kcal')).toHaveCount(0);
  box.release();
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  box.hold();
  await page.goto(`/nutricion?fecha=${addDays(TODAY, -1)}`);
  await expect(loader(page).first()).toBeAttached();
  await expect(page.getByText('500 kcal')).toHaveCount(0);
  box.release();
});

test('Nutrición: sin señal avisa que es de antes y no deja añadir; con la sesión vencida no lo enseña', async ({ page }) => {
  const box = await server(page);
  await page.goto('/nutricion');
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  box.status = 0;
  await page.reload();
  await expect(note(page)).toBeVisible();
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  await expect(page.getByText('Sin señal no se puede añadir comida.')).toBeVisible();
  box.status = 200;
  box.kcal = 900;
  await page.getByRole('button', { name: 'Reintentar' }).first().click();
  await expect(page.getByText('900 kcal').first()).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  box.status = 401;
  await page.reload();
  await expect(page.getByText('No se pudo cargar el diario.')).toBeVisible();
  await expect(page.getByText('900 kcal')).toHaveCount(0);
});

test('Nutrición: si tarda mucho, avisa; y una respuesta vieja no pisa a la nueva', async ({ page }) => {
  const box = await server(page);
  await page.goto('/nutricion');
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  box.hold();
  const { release } = box;
  await page.reload();
  await expect(note(page)).toBeVisible({ timeout: 6000 });
  box.waiting = null;
  box.kcal = 700;
  await page.getByRole('button', { name: 'Reintentar' }).first().click();
  await expect(page.getByText('700 kcal').first()).toBeVisible();
  const late = page.waitForResponse((res) => res.url().endsWith(`/api/nutrition/${TODAY}`));
  release();
  await late;
  await page.waitForTimeout(200);
  await expect(page.getByText('700 kcal').first()).toBeVisible();
  await expect(page.getByText('500 kcal')).toHaveCount(0);
});

test('Nutrición: quien pasó a porciones no ve calorías ni un momento', async ({ page }) => {
  const box = await server(page);
  box.plan = planView('macros');
  await page.goto('/nutricion');
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  // Lo que deja guardar el plan nuevo (PlanProposal).
  await page.evaluate(() => localStorage.setItem('h83-porciones', '1'));
  box.plan = planView('portions');
  box.hold();
  await page.reload();
  await expect(loader(page).first()).toBeAttached();
  await expect(page.getByText(/\d kcal/)).toHaveCount(0);
  box.release();
  await expect(page.getByText('Mi diario con números')).toBeVisible();
  // Y la siguiente vez, lo guardado ya es por porciones.
  box.hold();
  await page.reload();
  await expect(page.getByText('Mi diario con números')).toBeVisible();
  await expect(loader(page)).toHaveCount(0);
  await expect(page.getByText(/\d kcal/).filter({ visible: true })).toHaveCount(0);
});

test('Progreso: las tres pestañas pintan lo guardado; las fotos no se quedan en el teléfono', async ({ page }) => {
  const box = await server(page);
  await page.goto('/progreso');
  await expect(page.getByText('480 kg')).toBeVisible();
  await page.getByRole('tab', { name: 'Cuerpo' }).click();
  await expect(page.getByText('90.0 kg')).toBeVisible();
  await expect(page.getByRole('img', { name: /Foto de progreso/ })).toBeVisible();
  expect(await stored(page)).not.toContain('secreto');
  expect(await stored(page)).not.toContain('x/1.jpg');

  box.kg = 88;
  box.squat = 190;
  box.hold();
  await page.reload();
  await expect(page.getByText('90.0 kg')).toBeVisible();
  await expect(page.getByText('Cargando tus fotos…')).toBeVisible();
  // Lo que escribe mientras llega no se pierde.
  await page.getByLabel('Peso (kg)').fill('87.5');
  await page.getByRole('tab', { name: 'Fuerza' }).click();
  await expect(page.getByText('480 kg')).toBeVisible();
  box.release();
  await expect(page.getByText('490 kg')).toBeVisible();
  await page.getByRole('tab', { name: 'Cuerpo' }).click();
  await expect(page.getByText('88.0 kg')).toBeVisible();
  await expect(page.getByLabel('Peso (kg)')).toHaveValue('87.5');

  box.status = 0;
  await page.reload();
  await expect(note(page).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText('88.0 kg')).toBeVisible();
  await expect(page.getByText('Sin señal no se ven tus fotos.')).toBeVisible();
});

test('Nutrición: si la recarga falla tras un cambio, reintentar no enseña lo de antes', async ({ page }) => {
  const box = await server(page);
  await page.goto('/nutricion');
  await page.getByRole('button', { name: /^Pollo/ }).click();
  box.broken = /^\/api\/foods/;
  await page.getByLabel('Porciones de Pollo').fill('2');
  await page.getByRole('button', { name: 'Corregir' }).click();
  await expect(page.getByText('No se pudo cargar el diario.')).toBeVisible();
  box.broken = /^$/;
  box.kcal = 800;
  box.hold();
  await page.getByRole('button', { name: 'Reintentar' }).first().click();
  await expect(loader(page).first()).toBeAttached();
  await expect(page.getByText('500 kcal')).toHaveCount(0);
  box.release();
  await expect(page.getByText('800 kcal').first()).toBeVisible();
});

test('Nutrición: sin señal, ni la foto ni la hoja quedan esperando para abrirse solas', async ({ page }) => {
  const box = await server(page);
  await page.goto('/nutricion');
  await expect(page.getByText('500 kcal').first()).toBeVisible();
  // Toca antes de que se sepa que no hay señal.
  box.hold();
  box.status = 0;
  await page.reload();
  await page.getByRole('button', { name: 'Escribirlo' }).click();
  await expect(page.getByText('Abriendo…')).toBeVisible();
  box.release();
  await expect(page.getByText('Sin señal no se puede añadir comida.')).toBeVisible();
  await expect(page.getByText('Abriendo…')).toHaveCount(0);
  const photo = { name: 'plato.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgo=', 'base64') };
  await page.getByLabel('Foto del plato').setInputFiles(photo);
  box.status = 200;
  box.waiting = null;
  // Al volver la señal se pone al día sola.
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(note(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(box.asked.filter((path) => path.startsWith('/api/ai'))).toEqual([]);
});

test('Progreso: al volver la señal se corrige solo, y sin récords nuevos conserva los de antes', async ({ page }) => {
  const box = await server(page);
  await page.goto('/progreso');
  await expect(page.getByText('480 kg')).toBeVisible();
  box.status = 0;
  await page.reload();
  await expect(note(page).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Poner una meta' })).toBeDisabled();
  box.status = 200;
  box.squat = 190;
  box.broken = /prs$/;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('490 kg')).toBeVisible();
  await expect(note(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Poner una meta' })).toBeEnabled();
  await expect(page.getByText('No se pudieron cargar tus récords.')).toHaveCount(0);
});
