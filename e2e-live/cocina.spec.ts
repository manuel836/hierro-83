/** Cocina de la semana con el plan de la base: se empieza, sigue al volver y se va al cerrar sesión. */
import { expect, test } from '@playwright/test';
import { newAccount, nutritionPlan } from './cuenta';

test('del plan de verdad a la cocina, y nada se queda al salir', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  await page.goto('/nutricion/cocina');
  await expect(page.getByRole('link', { name: 'Armar mi plan' })).toBeVisible();

  await nutritionPlan(page, email);
  await page.goto('/nutricion');
  await page.getByRole('link', { name: 'Cocina de la semana' }).click();
  const back = page.getByRole('button', { name: 'Cocinar antes' });
  await expect(page.getByRole('region', { name: 'Resumen' })).toBeVisible();
  while (await back.isEnabled()) await back.click();
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  const first = page.getByRole('region', { name: 'Cuece en este orden' }).getByRole('checkbox').first();
  await first.click();
  await expect(first).toBeChecked();
  await page.reload();
  await expect(first).toBeChecked();

  // Desde el menú y desde la lista del súper también se llega.
  for (const path of ['/nutricion/menu', '/nutricion/super']) {
    await page.goto(path);
    await page.getByRole('link', { name: 'Cocina de la semana' }).click();
    await expect(first).toBeChecked();
  }

  const kept = () => page.evaluate(() => localStorage.getItem('hierro83-cocina'));
  expect(await kept()).not.toBeNull();
  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  expect(await kept()).toBeNull();
});
