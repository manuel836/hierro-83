/**
 * E2E de cierre T14 (S2): la raíz de la PWA y el callback de
 * magic link existían como destino (manifest start_url "/",
 * emailRedirectTo /auth/callback) pero no como ruta hasta T14.
 */
import { expect, test } from '@playwright/test';

test('la raíz / redirige a /entreno', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/entreno$/);
});

test('callback sin código redirige con error genérico, sin detalle', async ({
  page,
}) => {
  await page.goto('/auth/callback');
  await expect(page).toHaveURL(/\/entrar\?auth=error$/);
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'El enlace no es válido o ya venció',
  );
});
