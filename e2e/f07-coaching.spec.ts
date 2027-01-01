/**
 * E2E F07 — revisión de sesión y mensajería, con la API simulada: el coach revisa un entreno,
 * manda un mensaje y la nota le sale a su atleta en la siguiente sesión (S10).
 */
import { expect, test } from '@playwright/test';
import type { Athlete } from '../lib/coach/types';

test.use({ serviceWorkers: 'block' });

const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

const athlete: Athlete = {
  clientId: CLIENT_ID,
  name: 'Atleta',
  email: 'atleta@ejemplo.local',
  day: null,
  week: { workouts: 1, weightKg: 90, weightChangeKg: null, sleepHours: null, cardioMin: null, foodDays: 0, kcal: null, proteinG: null },
  weeks: [],
  sessions: [{ id: SESSION_ID, date: '2026-12-14', name: 'Día A', sets: 3, volumeKg: 1200, lifts: [{ name: 'Sentadilla', asked: ['2 series: 5 × 100 kg'], sets: [{ kg: 100, reps: 5, rir: 2 }, { kg: 100, reps: 5, rir: 1 }] }], reviewed: false }],
  messages: [],
};

test('F07: revisar sesión, mensajear y ver la nota en S10', async ({ page }) => {
  const reviews: unknown[] = [];
  const messages: Athlete['messages'] = [];
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route(`**/api/coach/clients/${CLIENT_ID}`, (route) =>
    route.fulfill({ json: { athlete: { ...athlete, messages } } }),
  );
  await page.route(`**/api/coach/clients/${CLIENT_ID}/routine`, (route) =>
    route.fulfill({ json: { desk: { sources: [], lifts: {}, current: null, sent: null, last: null } } }),
  );
  await page.route('**/messages', (route) => {
    const { body } = route.request().postDataJSON() as { body: string };
    const message = { id: 'm1', mine: true, body, at: '2026-12-14T18:00:00.000Z' };
    messages.push(message);
    return route.fulfill({ status: 201, json: { message } });
  });
  await page.route('**/review', (route) => {
    reviews.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { review: { id: 'rev-1' } } });
  });

  await page.goto(`/coach/${CLIENT_ID}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Atleta' })).toBeVisible();

  await page.getByRole('button', { name: /14 dic( 2026)? · Día A/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('list', { name: 'Lo que hizo' })).toContainText('Hizo: 100\u00a0kg × 5, 5 (RIR 2, 1)');
  await expect(sheet.getByRole('list', { name: 'Lo que hizo' })).toContainText('Tenía previsto: 2 series: 5 × 100 kg');
  await sheet.getByRole('button', { name: 'Guardar revisión' }).click();
  await expect(sheet.getByText('Escribe qué viste en este entreno.')).toBeVisible();
  await sheet.getByLabel('¿Qué viste?').fill('Baja 2.5 kg en la 4ª serie');
  await sheet.getByLabel('Nota para su siguiente sesión (opcional)').fill('Sentadilla 4x5 a 97.5');
  await sheet.getByRole('button', { name: 'Guardar revisión' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText('Revisión guardada.')).toBeVisible();
  expect(reviews).toEqual([
    { sessionId: SESSION_ID, feedback: 'Baja 2.5 kg en la 4ª serie', nextSessionNote: 'Sentadilla 4x5 a 97.5' },
  ]);

  await page.getByLabel('Mensaje', { exact: true }).fill('Buen trabajo hoy.');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await expect(page.getByRole('region', { name: 'Mensajes' }).getByRole('listitem')).toContainText(['Tú']);
  await expect(page.getByText('Buen trabajo hoy.')).toBeVisible();
  await expect(page.getByLabel('Mensaje', { exact: true })).toHaveValue('');

  await page.route(`**/api/sessions/${SESSION_ID}`, (route) =>
    route.fulfill({
      json: {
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
      },
    }),
  );
  await page.goto(`/entreno/${SESSION_ID}`);
  await expect(page.getByRole('heading', { name: 'Nota de tu coach' })).toBeVisible();
  await expect(page.getByText('Sentadilla 4x5 a 97.5')).toBeVisible();
});
