/**
 * Recorrido real del análisis por video ligado al entreno: se abre desde una serie, sus medidas
 * se guardan en la base, se ven en el historial, se comparan, se exportan y se borran.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIResponse } from '@playwright/test';
import type { LoggedSet } from '../lib/technique/log';
import { newAccount, openedSession, uploaded } from './cuenta';

/** Desde memoria queda con fecha de ahora: la del archivo cae, según el día, junto a otra serie. */
const PERSON = {
  name: 'persona.webm',
  mimeType: 'video/webm',
  buffer: readFileSync(path.join(__dirname, '../e2e/fixtures/persona.webm')),
};
const LIFT = 'Sentadilla trasera con barra';

const ok = async (response: APIResponse) => {
  expect(response.ok(), `${response.url()} ${response.status()} ${await response.text()}`).toBe(true);
  return response.json();
};

test('de la serie al análisis, de regreso, y contra semanas pasadas', async ({ browser }) => {
  const { page } = await newAccount(browser, { viewport: { width: 390, height: 844 } });
  const api = page.request;
  const { exercises } = await ok(await api.get('/api/exercises'));
  const squat = exercises.find(({ name }: { name: string }) => name === LIFT);
  await ok(
    await api.post('/api/templates', {
      data: {
        name: 'Prueba',
        folder: 'Prueba',
        exercises: [
          {
            exercise_id: squat.id,
            position: 0,
            target_sets: 2,
            target_rep_min: 3,
            target_rep_max: 5,
            target_rir: 2,
            target_rest_s: 300,
          },
        ],
      },
    }),
  );
  await page.goto('/entreno');
  await page.getByRole('article').filter({ hasText: 'Prueba' }).getByRole('button', { name: 'Empezar' }).click();
  const session = await openedSession(page);
  await page.getByLabel(/^Peso en kg, serie 1 de/).fill('140');
  await page.getByLabel(/^Repeticiones, serie 1 de/).fill('3');
  await page.getByRole('button', { name: 'Guardar serie' }).click();
  await page.getByRole('link', { name: `Analizar la técnica: serie 1 de ${LIFT}` }).click();

  await expect(page.getByText('Tu serie: sentadilla con 140 kg')).toBeVisible();
  await page.setInputFiles('input[type="file"]', PERSON);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  const canvas = page.locator('main canvas');
  const box = (await canvas.boundingBox())!;
  const scale = Math.min(box.width / 360, box.height / 640);
  await canvas.click({
    position: { x: (box.width - 360 * scale) / 2 + 175 * scale, y: (box.height - 640 * scale) / 2 + 307 * scale },
  });
  await expect(page.getByText('Haz que el anillo rodee la orilla de afuera del disco.')).toBeVisible();
  await page.getByRole('button', { name: 'Analizar', exact: true }).click();
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible({ timeout: 40_000 });

  const { sets } = (await ok(await api.get('/api/technique'))) as { sets: LoggedSet[] };
  expect(sets).toHaveLength(1);
  expect(sets[0]).toMatchObject({ lift: 'squat', kg: 140 });
  expect(sets[0].reps).toHaveLength(3);
  expect(sets[0].setClientId).toMatch(/^[0-9a-f-]{36}$/);

  // De regreso el descanso sigue corriendo y la serie ya lleva a sus medidas.
  await page.getByRole('link', { name: 'Volver a tu entreno' }).click();
  await expect(page).toHaveURL(new RegExp(`/entreno/sesion#${session}$`));
  await expect(page.getByRole('link', { name: `Ver la técnica: serie 1 de ${LIFT}` })).toBeVisible();
  await expect(page.getByText(/^4:\d\d$/).first()).toBeVisible();
  // El que se salta no revive al ir y volver.
  await page.getByRole('button', { name: 'Saltar' }).click();
  await page.getByRole('link', { name: `Ver la técnica: serie 1 de ${LIFT}` }).click();
  await expect(page.getByRole('heading', { name: 'Tus análisis' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Terminar sesión' })).toBeVisible();
  await expect(page.getByText('Descansando')).toHaveCount(0);

  // Corregir la serie corrige su análisis.
  await page.getByRole('button', { name: /^Editar serie 1 de/ }).click();
  await page.getByLabel('Peso (kg)', { exact: true }).last().fill('142.5');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Serie 1: 142.5 kg × 3')).toBeVisible();
  await expect
    .poll(async () => ((await ok(await api.get('/api/technique'))) as { sets: LoggedSet[] }).sets)
    .toMatchObject([{ kg: 142.5 }]);
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText(/1 serie · 427.5 kg de volumen/)).toBeVisible();
  await uploaded(page);

  // Hace dos semanas subía más lento con el mismo peso.
  const day = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const slower = { ...sets[0], clientId: randomUUID(), setClientId: null, day };
  slower.reps = slower.reps.map((rep) => ({ ...rep, up: 0.4 }));
  await ok(await api.post('/api/technique', { data: slower }));
  await page.goto(`/historial/${session}`);
  await page.getByRole('link', { name: `Ver la técnica: serie 1 de ${LIFT}` }).click();
  await expect(page.getByRole('heading', { name: 'Tus análisis' })).toBeVisible();
  await expect(page.getByText('Vas más fuerte')).toBeVisible();
  await expect(page.getByRole('table', { name: /Series parecidas/ }).getByRole('columnheader')).toHaveCount(2);

  // Otra cuenta no los ve ni los borra.
  const other = await newAccount(browser);
  expect(await ok(await other.page.request.get('/api/technique'))).toEqual({ sets: [] });
  expect((await other.page.request.delete(`/api/technique/${sets[0].clientId}`)).status()).toBe(404);

  const dump = await ok(await api.get('/api/export'));
  expect(dump.techniqueSets).toHaveLength(2);
  await ok(await api.delete('/api/me', { data: { confirm: true } }));
});
