/**
 * E2E de cierre: la raíz de la PWA (manifest start_url "/") y los
 * errores de la pantalla de acceso.
 */
import { expect, test } from '@playwright/test';

test('la raíz / redirige a /hoy', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/hoy$/);
});

test('un código equivocado muestra el error y deja reintentar', async ({
  page,
}) => {
  await page.route('**/api/auth/send-code', (route) =>
    route.fulfill({ json: { ok: true } }),
  );
  await page.route('**/api/auth/verify-code', (route) =>
    route.fulfill({ status: 400, json: { error: 'invalid_code' } }),
  );
  await page.goto('/entrar');
  await page.getByRole('button', { name: 'No tengo contraseña o la olvidé' }).click();
  await page.getByLabel('Correo').fill('atleta@example.com');
  await page.getByRole('button', { name: 'Enviarme un código' }).click();
  await page.getByLabel('Código').fill('000000');
  await page.getByLabel('Contraseña nueva').fill('sentadilla-profunda');
  await page.getByRole('button', { name: 'Guardar y entrar' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'El código no es correcto o ya venció',
  );
  await expect(page.getByLabel('Código')).toBeEditable();
});

test('el menú inferior lleva a cada sección', async ({ page }) => {
  await page.goto('/entreno');
  const menu = page.getByRole('navigation', { name: 'Principal' });
  for (const [name, path] of [
    ['Nutrición', '/nutricion'],
    ['Progreso', '/progreso'],
    ['Ajustes', '/ajustes'],
    ['Entreno', '/entreno'],
    ['Hoy', '/hoy'],
  ]) {
    await menu.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(menu.getByRole('link', { name })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }
});
