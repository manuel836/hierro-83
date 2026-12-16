/**
 * E2E F07 — revisión de sesión, check-ins y mensajería (T11).
 *
 * Flujo real en el navegador contra `next dev`, con la API
 * interceptada (page.route): no hay proyecto Supabase vivo
 * en este entorno, así que los mocks devuelven lo mismo que
 * devolverían las rutas (mismos shapes de T10/T11). Lo que
 * se prueba aquí es el flujo de UI: el coach revisa una
 * sesión con feedback y nota, crea un check-in, envía un
 * mensaje, y el cliente ve la nota del coach al abrir su
 * siguiente sesión (S10).
 */
import { test, expect } from '@playwright/test';

const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

const OVERVIEW = {
  client: { id: CLIENT_ID, name: 'Atleta', email: 'atleta@ejemplo.local' },
  sessions: [
    {
      id: SESSION_ID,
      status: 'completed',
      startedAt: '2026-12-14T17:00:00.000Z',
      setsCount: 3,
    },
  ],
  weightLogs: [{ logDate: '2026-12-14', weightKg: 90 }],
  nutritionTargets: [
    { appliesTo: 'default', kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 },
  ],
  recentFoodLogs: [],
};

test('F07: revisar sesión, crear check-in, mensajear y ver la nota en S10', async ({
  page,
}) => {
  const checkIns: Array<Record<string, unknown>> = [];
  const messages: Array<Record<string, unknown>> = [];
  let seq = 0;

  await page.route('**/api/coach/clients/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.endsWith(`/api/coach/clients/${CLIENT_ID}`)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ overview: OVERVIEW }),
      });
      return;
    }
    if (url.endsWith('/messages') && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ messages }),
      });
      return;
    }
    if (url.endsWith('/messages') && method === 'POST') {
      const body = (await route.request().postDataJSON()) as Record<
        string,
        unknown
      >;
      seq += 1;
      messages.push({
        id: `msg-${seq}`,
        senderId: '11111111-1111-4111-8111-111111111111',
        body: body.body,
        createdAt: '2026-12-14T18:00:00.000Z',
      });
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ message: messages[messages.length - 1] }),
      });
      return;
    }
    if (url.endsWith('/review') && method === 'POST') {
      const body = (await route.request().postDataJSON()) as Record<
        string,
        unknown
      >;
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          review: {
            id: 'rev-1',
            sessionId: body.sessionId,
            feedback: body.feedback,
            nextSessionNote: body.nextSessionNote,
          },
        }),
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'not_found' }),
    });
  });

  await page.route('**/api/check-ins*', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ checkIns }),
      });
      return;
    }
    if (method === 'POST') {
      const body = (await route.request().postDataJSON()) as Record<
        string,
        unknown
      >;
      seq += 1;
      checkIns.push({
        id: `ci-${seq}`,
        coachClientId: 'cc-1',
        clientId: CLIENT_ID,
        coachId: '11111111-1111-4111-8111-111111111111',
        dueDate: body.dueDate,
        answers: {},
        photoPath: null,
        status: 'pending',
      });
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ checkIn: checkIns[checkIns.length - 1] }),
      });
      return;
    }
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'not_found' }),
    });
  });

  // 1. Panel del coach: cliente y su sesión completada.
  await page.goto(`/coach/${CLIENT_ID}`);
  await expect(page.getByRole('heading', { name: 'Atleta' })).toBeVisible();
  await expect(page.getByText('2026-12-14 · completed · 3 series')).toBeVisible();

  // 2. Revisión: feedback + nota para la siguiente sesión.
  await page.getByLabel('Feedback').fill('Baja 2.5 kg en la 4ª serie');
  await page
    .getByLabel('Nota para la siguiente sesión')
    .fill('Sentadilla 4x5 a 97.5');
  await page.getByRole('button', { name: 'Guardar revisión' }).click();
  await expect(page.getByText('Revisión guardada.')).toBeVisible();

  // 3. Check-in: fecha límite, queda pendiente (no cero, no perdido).
  await page
    .getByLabel('Fecha límite del próximo check-in')
    .fill('2026-12-15');
  await page.getByRole('button', { name: 'Crear check-in' }).click();
  await expect(page.getByText('Check-in creado.')).toBeVisible();
  await expect(page.getByText('Check-in · 2026-12-15')).toBeVisible();
  await expect(page.getByText('Pendiente').first()).toBeVisible();

  // 4. Mensaje del coach al cliente.
  await page.getByLabel('Mensaje').fill('Buen trabajo hoy.');
  await page.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.getByText('Buen trabajo hoy.')).toBeVisible();

  // 5. El cliente abre su siguiente sesión y ve la nota del coach.
  await page.route(`**/api/sessions/${SESSION_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        session: {
          id: SESSION_ID,
          client_id: 'client',
          user_id: CLIENT_ID,
          template_id: null,
          status: 'active',
          started_at: '2026-12-14T18:00:00.000Z',
          sets: [],
          template: null,
          lastSets: {},
          coachNote: 'Sentadilla 4x5 a 97.5',
        },
      }),
    });
  });
  await page.goto(`/entreno/${SESSION_ID}`);
  await expect(
    page.getByRole('heading', { name: 'Nota de tu coach' }),
  ).toBeVisible();
  await expect(page.getByText('Sentadilla 4x5 a 97.5')).toBeVisible();
});
