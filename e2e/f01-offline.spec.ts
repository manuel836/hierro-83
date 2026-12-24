/**
 * E2E F01-offline — registrar una serie sin conexión (T8).
 *
 * Flujo real en el navegador contra `next dev`, con la API
 * interceptada (page.route): no hay backend vivo
 * en este entorno. Lo que se prueba aquí es el flujo
 * offline-first: con la red cortada (context.setOffline +
 * POST abortado como fallo de red), la serie se guarda local
 * en Dexie y queda en cola; al recuperar la conexión, el
 * SyncBadgeLive la sube vía /api/sync/push y el contador
 * vuelve a cero. El temporizador y el autofill no esperan
 * red: la serie aparece en la lista en el acto.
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

test('F01-offline: serie sin conexión se guarda local y se sincroniza al volver', async ({
  page,
  context,
}) => {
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
          sets: [],
          template: TEMPLATE,
          lastSets: {
            [SQUAT_ID]: { weightKg: 100, reps: 5, rir: 2 },
          },
        },
      }),
    });
  });

  // El POST de series falla como fallaría sin red.
  await page.route(`**/api/sessions/${SESSION_ID}/sets`, async (route) => {
    await route.abort('failed');
  });

  // El push de sync, interceptado: aplica todo lo que se le envíe.
  await page.route('**/api/sync/push', async (route) => {
    const body = (await route.request().postDataJSON()) as {
      changes: Array<{ entity: string; clientId: string }>;
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        applied: body.changes.map((c) => ({
          entity: c.entity,
          clientId: c.clientId,
        })),
        conflicts: [],
      }),
    });
  });

  // 1. Entrar en la sesión con red.
  await page.goto('/entreno');
  await expect(page.getByText('Día A — Sentadilla')).toBeVisible();
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('En línea');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page).toHaveURL(`/entreno/${SESSION_ID}`);
  await expect(
    page.getByRole('heading', { name: 'Día A — Sentadilla' }),
  ).toBeVisible();

  // 2. Cortar la red: el badge lo refleja.
  await context.setOffline(true);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('Sin conexión');

  // 3. Guardar la serie sin conexión: se guarda local, aparece
  // en la lista, arranca el temporizador y queda en cola.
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
  await expect(
    page.getByText('Guardada sin conexión · se sincronizará'),
  ).toBeVisible();
  await expect(page.getByText('Serie 1: 100 kg × 5 · RIR 2')).toBeVisible();
  await expect(page.getByText('Descansando')).toBeVisible();
  await expect(page.getByRole('banner').getByRole('status')).toHaveText(
    'Sin conexión · 1 por sincronizar',
  );

  // 4. Recuperar la conexión: el badge sincroniza solo y el
  // contador vuelve a cero.
  await context.setOffline(false);
  await expect(page.getByRole('banner').getByRole('status')).toHaveText('En línea');
});
