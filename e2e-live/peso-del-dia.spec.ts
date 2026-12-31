/**
 * Recorrido real del peso del día: se analiza el video de la primera serie, la app dice cómo viene
 * contra sus otros días, se acepta y la siguiente serie ya trae el peso. Luego, sin señal.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import type { LoggedSet } from '../lib/technique/log';
import { newAccount, openedSession, uploaded } from './cuenta';

/** Desde memoria queda con fecha de ahora: la del archivo cae, según el día, junto a otra serie. */
const PERSON = {
  name: 'persona.webm',
  mimeType: 'video/webm',
  buffer: readFileSync(path.join(__dirname, '../e2e/fixtures/persona.webm')),
};
const LIFT = 'Sentadilla trasera con barra';

const film = (ago: number, up: number): LoggedSet => ({
  clientId: randomUUID(), setClientId: null, lift: 'squat', kg: 140, thigh: null,
  day: new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10),
  reps: [up, up - 0.02].map((one) => ({ cm: 60, up: one, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null })),
});

const weight = (page: Page, n: number) =>
  page.getByLabel(`Peso en kg, serie ${n} de ${LIFT}`, { exact: true });

/** Guarda la serie que sigue y analiza su video, hasta ver el resultado. */
async function filmSet(page: Page, n: number) {
  await page.getByLabel(`Repeticiones, serie ${n} de ${LIFT}`, { exact: true }).fill('3');
  await page.getByRole('button', { name: 'Guardar serie' }).first().click();
  await page.getByRole('link', { name: `Analizar la técnica: serie ${n} de ${LIFT}` }).click();
  await analyze(page);
  await expect(page.getByRole('heading', { name: 'Cómo vienes hoy' })).toBeVisible({ timeout: 40_000 });
}

async function analyze(page: Page) {
  await page.setInputFiles('input[type="file"]', PERSON);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  const canvas = page.locator('main canvas');
  const box = (await canvas.boundingBox())!;
  const scale = Math.min(box.width / 360, box.height / 640);
  await canvas.click({
    position: { x: (box.width - 360 * scale) / 2 + 175 * scale, y: (box.height - 640 * scale) / 2 + 307 * scale },
  });
  await expect(page.getByText('Haz que el anillo rodee el disco.')).toBeVisible();
  await page.getByRole('button', { name: 'Analizar', exact: true }).click();
}

/** false: es la versión de desarrollo, que no guarda nada para cuando no hay señal. */
async function readyForNoSignal(page: Page) {
  if (!(await page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration())))) return false;
  await expect
    .poll(() => page.evaluate(async () => Boolean(await caches.match('/entreno/tecnica'))), { timeout: 20_000 })
    .toBe(true);
  return true;
}

test('del video a la siguiente serie, con y sin señal', async ({ browser }) => {
  const { page } = await newAccount(browser, { viewport: { width: 390, height: 844 } });
  const api = page.request;
  const { exercises } = await (await api.get('/api/exercises')).json();
  const squat = exercises.find(({ name }: { name: string }) => name === LIFT);
  const target = { position: 0, target_sets: 4, target_rep_min: 3, target_rep_max: 5, target_rir: 2, target_rest_s: 180 };
  const created = await api.post('/api/templates', {
    data: { name: 'Prueba', folder: '', exercises: [{ exercise_id: squat.id, ...target }] },
  });
  expect(created.status(), await created.text()).toBe(201);
  // Otros dos días subió bastante más rápido que en el video de prueba.
  for (const past of [film(3, 0.95), film(9, 0.93)]) {
    expect((await api.post('/api/technique', { data: past })).ok()).toBe(true);
  }

  await page.goto('/entreno');
  await page.getByRole('article').filter({ hasText: 'Prueba' }).getByRole('button', { name: 'Empezar' }).click();
  const id = await openedSession(page);
  await weight(page, 1).fill('140');
  await filmSet(page, 1);
  await expect(page.getByText('Hoy vienes más lento')).toBeVisible();
  await expect(page.getByText(/m\/s más lento que lo normal en ti con este peso/)).toBeVisible();
  await page.getByRole('button', { name: 'Bajar a 132.5 kg y seguir' }).click();
  expect(await openedSession(page)).toBe(id);
  await expect(weight(page, 2)).toHaveValue('132.5');
  await expect(page.getByText('7.5 kg menos: vienes lento.')).toBeVisible();

  // En el gimnasio no hay señal: grabar y analizar la siguiente funciona igual, y no baja otra vez.
  if (await readyForNoSignal(page)) await page.context().setOffline(true);
  await filmSet(page, 2);
  await expect(page.getByText('Ya cambiaste el peso de lo que falta. Con un ajuste al día basta.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Bajar|Subir)/ })).toHaveCount(0);
  await page.getByRole('link', { name: 'Volver a tu entreno' }).click();
  await expect(weight(page, 3)).toHaveValue('132.5');
  await page.context().setOffline(false);
  await uploaded(page);
  const { session } = await (await api.get(`/api/sessions/${id}`)).json();
  expect(session.sets.map(({ weight_kg }: { weight_kg: number }) => weight_kg)).toEqual([140, 132.5]);
  await expect
    .poll(async () => (await (await api.get('/api/technique')).json()).sets.length, { timeout: 30_000 })
    .toBe(4);
});

test('sin señal también la primera vez: basta con haber abierto la app', async ({ browser }) => {
  const { page } = await newAccount(browser, { viewport: { width: 390, height: 844 } });
  await page.goto('/hoy');
  test.skip(!(await readyForNoSignal(page)), 'solo con la versión compilada');
  await page.context().setOffline(true);
  await page.goto('/entreno/tecnica');
  await analyze(page);
  await expect(page.getByRole('heading', { name: 'Tu serie' })).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('main video')).toBeVisible();
});
