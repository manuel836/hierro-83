/**
 * E2E F01 — registrar una sesión (T3).
 *
 * Flujo real en el navegador contra `next dev`, con la API
 * interceptada (page.route): no hay backend vivo
 * en este entorno, así que los mocks devuelven lo mismo que
 * devolverían las rutas (mismos shapes de T3). Lo que se
 * prueba aquí es el flujo de UI: elegir plantilla → empezar
 * sesión → guardar serie → temporizador → terminar → resumen.
 */
import { test, expect } from '@playwright/test';

const TEMPLATE_ID = '33333333-3333-4333-8333-333333333333';
const SQUAT_ID = '00000000-0000-4000-8000-000000000000';
const PRESS_ID = '00000000-0000-4000-8000-000000000001';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

const TEMPLATE = {
  id: TEMPLATE_ID,
  user_id: 'usuario-manuel',
  folder: 'Powerlifting',
  name: 'Día A — Sentadilla',
  exercises: [
    {
      id: 'te-1',
      template_id: TEMPLATE_ID,
      exercise_id: SQUAT_ID,
      exercise_name: 'Sentadilla trasera con barra',
      position: 0,
      target_sets: 4,
      target_rep_min: 3,
      target_rep_max: 6,
      target_rir: 2,
      target_rest_s: 240,
    },
    {
      id: 'te-2',
      template_id: TEMPLATE_ID,
      exercise_id: PRESS_ID,
      exercise_name: 'Press de banca',
      position: 1,
      target_sets: 4,
      target_rep_min: 3,
      target_rep_max: 6,
      target_rir: 2,
      target_rest_s: 240,
    },
  ],
};

test('F01: empezar desde una plantilla, guardar una serie y terminar', async ({
  page,
}) => {
  const savedSets: Array<Record<string, unknown>> = [];

  await page.route('**/api/templates', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        templates: [TEMPLATE],
        folders: ['Powerlifting'],
      }),
    });
  });

  await page.route('**/api/sessions', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        session: {
          id: SESSION_ID,
          client_id: '55555555-5555-4555-8555-555555555555',
          user_id: 'usuario-manuel',
          template_id: TEMPLATE_ID,
          started_at: new Date().toISOString(),
          status: 'active',
        },
      }),
    });
  });

  await page.route(`**/api/sessions/${SESSION_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        session: {
          id: SESSION_ID,
          client_id: '55555555-5555-4555-8555-555555555555',
          user_id: 'usuario-manuel',
          template_id: TEMPLATE_ID,
          started_at: new Date().toISOString(),
          status: 'active',
          sets: savedSets,
          template: TEMPLATE,
          lastSets: {
            [SQUAT_ID]: { weightKg: 100, reps: 5, rir: 2 },
          },
        },
      }),
    });
  });

  await page.route(`**/api/sessions/${SESSION_ID}/sets`, async (route) => {
    const body = (await route.request().postDataJSON()) as Record<
      string,
      unknown
    >;
    const set = {
      id: '66666666-6666-4666-8666-666666666666',
      client_id: body.clientId,
      session_id: SESSION_ID,
      user_id: 'usuario-manuel',
      exercise_id: body.exerciseId,
      set_index: body.setIndex,
      side: body.side,
      weight_kg: body.weightKg,
      reps: body.reps,
      rir: body.rir ?? null,
      is_warmup: false,
    };
    savedSets.push(set);
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ set, deduped: false }),
    });
  });

  await page.route(`**/api/sessions/${SESSION_ID}/finish`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        session: {
          id: SESSION_ID,
          template_id: TEMPLATE_ID,
          started_at: new Date().toISOString(),
          ended_at: new Date().toISOString(),
          status: 'completed',
        },
        summary: {
          sessionId: SESSION_ID,
          totalSets: 1,
          totalVolumeKg: 500,
          durationMin: 12,
          perExercise: [
            {
              exerciseId: SQUAT_ID,
              exerciseName: 'Sentadilla trasera con barra',
              bestSet: { weightKg: 100, reps: 5, rir: 2 },
              previousBestSet: { weightKg: 100, reps: 5, rir: 2 },
              deltaKg: 0,
            },
          ],
        },
      }),
    });
  });

  await page.setViewportSize({ width: 375, height: 667 });

  // 1. Elegir plantilla y empezar.
  await page.goto('/entreno');
  await expect(
    page.getByRole('heading', { name: 'Entreno' }),
  ).toBeVisible();
  await expect(page.getByText('Día A — Sentadilla')).toBeVisible();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page).toHaveURL(`/entreno/${SESSION_ID}`);

  // 2. La sesión muestra la plantilla y la última vez.
  await expect(
    page.getByRole('heading', { name: 'Día A — Sentadilla' }),
  ).toBeVisible();
  await expect(page.getByText(/^Serie 1 de \d+$/).first()).toBeVisible();
  await expect(page.getByText('última vez: 100 kg × 5 · RIR 2')).toBeVisible();

  // En un teléfono los campos caben lado a lado, sin encimarse, y el
  // botón no se sale de la pantalla.
  const boxes = await Promise.all(
    [/^Peso en kg, serie 1/, /^Repeticiones, serie 1/, /^RIR, serie 1/].map(
      (label) => page.getByLabel(label).first().boundingBox(),
    ),
  );
  for (const [i, box] of boxes.entries()) {
    expect(box!.width).toBeGreaterThan(56);
    if (i > 0) {
      expect(box!.x).toBeGreaterThanOrEqual(
        boxes[i - 1]!.x + boxes[i - 1]!.width,
      );
    }
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);

  // 3. Guardar la primera serie: autocompletar y guardar.
  await page
    .getByLabel('Peso en kg, serie 1 de Sentadilla trasera con barra', { exact: true })
    .fill('100');
  await page
    .getByLabel('Repeticiones, serie 1 de Sentadilla trasera con barra', { exact: true })
    .fill('5');
  await page
    .getByLabel('RIR, serie 1 de Sentadilla trasera con barra', { exact: true })
    .fill('2');
  await page.getByRole('button', { name: 'Guardar serie' }).first().click();

  // 4. La serie aparece y el temporizador arranca.
  await expect(page.getByText('Serie 1: 100 kg × 5 · RIR 2')).toBeVisible();
  await expect(page.getByText('Descansando')).toBeVisible();

  // 5. Terminar y ver el resumen vs la última vez.
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText('Resumen de sesión')).toBeVisible();
  await expect(page.getByText(/1 serie · 500 kg de volumen/)).toBeVisible();
  await expect(page.getByText(/última vez: 100 kg × 5/)).toBeVisible();
});
