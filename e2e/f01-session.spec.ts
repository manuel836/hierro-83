/**
 * E2E F01 — registrar una sesión con señal (T3): elegir rutina, empezar, guardar una serie,
 * descansar, terminar y ver el resumen. La API es la de e2e/servidor-entreno.ts.
 */
import { test, expect } from '@playwright/test';
import { sessionServer } from './servidor-entreno';

test('F01: empezar desde una plantilla, guardar una serie y terminar', async ({ page }) => {
  const { sessions, uploads } = await sessionServer(page);
  await page.setViewportSize({ width: 375, height: 667 });

  // 1. Elegir plantilla y empezar.
  await page.goto('/entreno');
  await expect(page.getByRole('heading', { name: 'Entreno' })).toBeVisible();
  await expect(page.getByText('Día A — Sentadilla')).toBeVisible();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page).toHaveURL(/\/entreno\/sesion#[0-9a-f-]{36}$/);

  // 2. La sesión muestra la plantilla y la última vez.
  await expect(page.getByRole('heading', { name: 'Día A — Sentadilla' })).toBeVisible();
  await expect(page.getByText(/^Serie 1 de \d+$/).first()).toBeVisible();
  await expect(page.getByText('última vez: 100 kg × 5 · RIR 2')).toBeVisible();

  // En un teléfono los campos caben lado a lado, sin encimarse, y el botón no se sale.
  const boxes = await Promise.all(
    [/^Peso en kg, serie 1/, /^Repeticiones, serie 1/, /^RIR, serie 1/].map((label) =>
      page.getByLabel(label).first().boundingBox(),
    ),
  );
  for (const [i, box] of boxes.entries()) {
    expect(box!.width).toBeGreaterThan(56);
    if (i > 0) expect(box!.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);

  // 3. Guardar la primera serie: aparece y el temporizador arranca.
  const field = (name: string) =>
    page.getByLabel(`${name}, serie 1 de Sentadilla trasera con barra`, { exact: true });
  await field('Peso en kg').fill('100');
  await field('Repeticiones').fill('5');
  await field('RIR').fill('2');
  await page.getByRole('button', { name: 'Guardar serie' }).first().click();
  await expect(page.getByText('Serie 1: 100 kg × 5 · RIR 2')).toBeVisible();
  await expect(page.getByText('Descansando')).toBeVisible();
  // Con señal no dice que falte subir nada.
  await expect(page.getByText('Por sincronizar')).toHaveCount(0);
  await expect.poll(() => uploads.length).toBe(1);

  // 4. Terminar y ver el resumen contra la última vez.
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText('Resumen de sesión')).toBeVisible();
  await expect(page.getByText(/1 serie · 500 kg de volumen/)).toBeVisible();
  await expect(page.getByText(/última vez: 100 kg × 5/)).toBeVisible();
  await expect
    .poll(() => [...sessions.values()].map((s) => [s.status, s.sets.length]))
    .toEqual([['completed', 1]]);
});
