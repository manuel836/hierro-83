/** Competencia de verdad: sin señal de principio a fin, y al volver queda en el historial con sus marcas. */
import { expect, test, type Page } from '@playwright/test';
import { newAccount, uploaded } from './cuenta';

async function tap(page: Page, name: string) {
  await page.waitForTimeout(520);
  await page.getByRole('button', { name, exact: true }).click();
}

test('sin señal, y al volver queda en el historial una sola vez', async ({ browser }) => {
  const { page } = await newAccount(browser, { viewport: { width: 390, height: 844 } });
  const api = page.request;
  await page.goto('/hoy');
  if (await page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()))) {
    await expect
      .poll(() => page.evaluate(async () => Boolean(await caches.match('/entreno/competencia'))), { timeout: 20_000 })
      .toBe(true);
    await page.context().setOffline(true);
  }
  await page.goto('/entreno/competencia');
  await page.getByLabel('Sentadilla', { exact: true }).fill('180');
  await page.getByLabel('Peso muerto', { exact: true }).fill('200');
  await tap(page, 'Empezar la competencia');
  for (const feel of ['Como esperaba', 'Me sobró']) {
    await tap(page, 'Ya calenté');
    await tap(page, 'Válido');
    await tap(page, feel);
    await tap(page, 'Ya lo pedí');
    await tap(page, 'Nulo');
    await tap(page, 'No pude con el peso');
    await tap(page, 'No hacer más intentos aquí');
  }
  await expect(page.getByRole('heading', { name: '342.5 kg' })).toBeVisible();
  // Sin programa no se sabe con qué estilo jala: son dos ejercicios distintos.
  await expect(page.getByRole('button', { name: 'Guardar en mi historial' })).toBeDisabled();
  await page.getByRole('button', { name: 'Sumo' }).click();
  if (!(await page.evaluate(() => navigator.onLine))) {
    await tap(page, 'Guardar en mi historial');
    await expect(page.getByText('No se pudo todavía.', { exact: false })).toBeVisible();
    await page.context().setOffline(false);
  }
  // Hoy se lo recuerda, y salir de la cuenta avisa antes de perderlo.
  await page.goto('/hoy');
  await expect(page.getByRole('link', { name: 'Guarda tu competencia' })).toBeVisible();
  await page.goto('/ajustes');
  await tap(page, 'Cerrar sesión');
  await expect(page.getByText('El resultado de tu competencia solo está en este teléfono.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Guárdalo en tu historial' }).click();
  await tap(page, 'Guardar en mi historial');
  await expect(page.getByText('Ya está en tu historial', { exact: false })).toBeVisible();
  await uploaded(page);

  const { sessions } = await (await api.get('/api/history')).json();
  expect(sessions).toHaveLength(1);
  expect(sessions[0]).toMatchObject({ name: 'Competencia', totalSets: 2, volumeKg: 343, prCount: 2 });
  await page.getByRole('link', { name: 'Ver en mi historial' }).click();
  await expect(page.getByRole('heading', { name: 'Peso muerto sumo' })).toBeVisible();
  await expect(page.getByText('Competencia. Sentadilla: 162.5 válido, 172.5 nulo. Peso muerto: 180 válido, 195 nulo. Total: 342.5 kg.')).toBeVisible();
  // Ya guardada, Hoy no insiste.
  await page.goto('/hoy');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /competencia/i })).toHaveCount(0);
});
