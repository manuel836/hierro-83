/**
 * De la serie del entreno al análisis por video, con la API simulada.
 */
import { test, expect, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const SESSION_ID = '44444444-4444-4444-8444-444444444444';
const SQUAT_ID = '00000000-0000-4000-8000-000000000000';
const OHP_ID = '00000000-0000-4000-8000-000000000001';
const SET_ID = '77777777-7777-4777-8777-777777777777';
const ANALYSIS_ID = '88888888-8888-4888-8888-888888888888';
const SQUAT = 'Sentadilla trasera con barra';
const OHP = 'Press militar con barra';

const exercise = (id: string, name: string, position: number) => ({
  id: `te-${position}`,
  exercise_id: id,
  exercise_name: name,
  position,
  target_sets: 4,
  target_rep_min: 3,
  target_rep_max: 6,
  target_rir: 2,
  target_rest_s: 240,
});

const set = (client_id: string, exercise_id: string, extra: object = {}) => ({
  id: client_id,
  client_id,
  session_id: SESSION_ID,
  user_id: 'u',
  exercise_id,
  set_index: 0,
  side: 'both',
  weight_kg: 100,
  reps: 5,
  rir: 2,
  is_warmup: false,
  set_type: 'normal',
  ...extra,
});

async function mock(page: Page, sets: object[], analyses: object[]) {
  await page.route('**/api/technique', (route) => route.fulfill({ json: { sets: analyses } }));
  await page.route(`**/api/sessions/${SESSION_ID}`, (route) =>
    route.fulfill({
      json: {
        session: {
          id: SESSION_ID,
          client_id: '55555555-5555-4555-8555-555555555555',
          user_id: 'u',
          started_at: new Date().toISOString(),
          status: 'active',
          sets,
          template: {
            name: 'Día A',
            exercises: [exercise(SQUAT_ID, SQUAT, 0), exercise(OHP_ID, OHP, 1)],
          },
          lastSets: {},
        },
      },
    }),
  );
  await page.route(`**/api/sessions/${SESSION_ID}/sets`, async (route) => {
    const body = route.request().postDataJSON();
    const saved = set(body.clientId, body.exerciseId, {
      id: SET_ID,
      weight_kg: body.weightKg,
      reps: body.reps,
    });
    sets.push(saved);
    await route.fulfill({ status: 201, json: { set: saved, deduped: false } });
  });
}

const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('una serie guardada de sentadilla lleva a analizarla', async ({ page }) => {
  const sets: Array<{ client_id?: string }> = [];
  await mock(page, sets, []);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/entreno/${SESSION_ID}`);

  await page.getByLabel(`Peso en kg, serie 1 de ${SQUAT}`, { exact: true }).fill('102.5');
  await page.getByLabel(`Repeticiones, serie 1 de ${SQUAT}`, { exact: true }).fill('5');
  await page.getByRole('button', { name: 'Guardar serie' }).first().click();

  const link = page.getByRole('link', { name: `Analizar la técnica: serie 1 de ${SQUAT}` });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute(
    'href',
    `/entreno/tecnica?serie=${sets[0].client_id}&de=${SESSION_ID}&que=squat&kg=102.5`,
  );
  const box = (await link.boundingBox())!;
  expect(box.width).toBe(48);
  expect(box.height).toBe(48);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(await fits(page)).toBe(true);
  // Hermano del botón de editar, nunca dentro.
  await expect(page.locator('button a')).toHaveCount(0);
});

test('sin enlace: otro ejercicio, calentamiento o sin peso', async ({ page }) => {
  await mock(
    page,
    [
      set('11111111-1111-4111-8111-111111111111', OHP_ID),
      set('22222222-2222-4222-8222-222222222222', SQUAT_ID, { is_warmup: true }),
      set('33333333-3333-4333-8333-333333333333', SQUAT_ID, { weight_kg: 0 }),
    ],
    [],
  );
  await page.goto(`/entreno/${SESSION_ID}`);
  await expect(page.getByText('Calentamiento: 100 kg × 5')).toBeVisible();
  // El press militar, plegado, se abre para ver su serie.
  await page.getByRole('button', { name: new RegExp(OHP) }).click();
  await expect(page.getByRole('button', { name: new RegExp(`Editar serie 1 de ${OHP}`) })).toBeVisible();
  await expect(page.getByRole('link', { name: /la técnica/ })).toHaveCount(0);
});

test('ya analizada: lleva a sus medidas, también sin sincronizar', async ({ page }) => {
  await mock(
    page,
    [set(SET_ID, SQUAT_ID, { id: undefined })],
    [{ clientId: ANALYSIS_ID, setClientId: SET_ID, lift: 'squat', kg: 100, day: '2026-10-01', reps: [], thigh: null }],
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/entreno/${SESSION_ID}`);

  await expect(page.getByText('Por sincronizar')).toBeVisible();
  const link = page.getByRole('link', { name: `Ver la técnica: serie 1 de ${SQUAT}` });
  await expect(link).toBeVisible();
  expect(await fits(page)).toBe(true);
  await link.click();
  await expect(page).toHaveURL(`/entreno/tecnica/analisis#${ANALYSIS_ID}`);
});

test('historial: solo las series analizadas llevan enlace', async ({ page }) => {
  const done = (id: string, setIndex: number) => ({
    id,
    clientId: id,
    setIndex,
    side: 'both',
    weightKg: 100,
    reps: 5,
    rir: 2,
    isWarmup: false,
    setType: 'normal',
    isPr: true,
  });
  await mock(page, [], [
    { clientId: ANALYSIS_ID, setClientId: SET_ID, lift: 'squat', kg: 100, day: '2026-10-01', reps: [], thigh: null },
  ]);
  await page.route(`**/api/history/${SESSION_ID}`, (route) =>
    route.fulfill({
      json: {
        session: {
          id: SESSION_ID,
          name: 'Día A',
          date: '2026-10-01',
          durationMin: 60,
          totalSets: 2,
          volumeKg: 1000,
          prCount: 2,
          templateId: null,
          notes: '',
          exercises: [
            {
              id: SQUAT_ID,
              name: SQUAT,
              imageUrl: null,
              sets: [done('99999999-9999-4999-8999-999999999999', 0), done(SET_ID, 1)],
            },
          ],
        },
      },
    }),
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/historial/${SESSION_ID}`);

  const link = page.getByRole('link', { name: `Ver la técnica: serie 2 de ${SQUAT}` });
  await expect(link).toHaveAttribute('href', `/entreno/tecnica/analisis#${ANALYSIS_ID}`);
  await expect(page.getByRole('link', { name: /la técnica/ })).toHaveCount(1);
  expect(await fits(page)).toBe(true);
});
