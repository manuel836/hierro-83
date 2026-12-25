/**
 * E2E F01-offline — entrenar sin señal (T8, modo gimnasio). El teléfono guarda primero y sube
 * después: aquí se corta la red en cada paso y al final el servidor debe tener exactamente lo que
 * se registró. Que la app abra sin red desde cero se prueba en la versión compilada (e2e-live).
 */
import { test, expect, type Page } from '@playwright/test';
import { sessionServer, SQUAT_ID } from './servidor-entreno';

const badge = (page: Page) => page.getByRole('banner').getByRole('status');
const save = (page: Page) => page.getByRole('button', { name: 'Guardar serie' }).first();

async function log(page: Page, n: number, kg: string, reps: string) {
  const field = (name: string) => page.getByLabel(new RegExp(`^${name}, serie ${n} de`)).first();
  await field('Peso en kg').fill(kg);
  await field('Repeticiones').fill(reps);
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(page.getByText(`Serie ${n}: ${kg} kg × ${reps}`)).toBeVisible();
}

test('F01-offline: serie sin conexión se guarda local y se sincroniza al volver', async ({
  page,
  context,
}) => {
  const { sessions, signal } = await sessionServer(page);
  await page.goto('/entreno');
  await expect(badge(page)).toHaveText('En línea');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(save(page)).toBeVisible();

  signal.on = false;
  await context.setOffline(true);
  await expect(badge(page)).toHaveText('Sin conexión');
  await log(page, 1, '100', '5');
  await expect(page.getByText('Guardada sin conexión · se sincronizará')).toBeVisible();
  await expect(page.getByText('Descansando')).toBeVisible();
  await expect(badge(page)).toHaveText('Sin conexión · 1 por sincronizar');

  // Al volver la señal se sube sola y deja de decir que falta.
  signal.on = true;
  await context.setOffline(false);
  await expect(badge(page)).toHaveText('En línea');
  await expect(page.getByText('Por sincronizar')).toHaveCount(0);
  const [session] = sessions.values();
  expect(session.sets).toMatchObject([{ exercise_id: SQUAT_ID, weight_kg: 100, reps: 5 }]);
});

test('sin señal se empieza, corrige, borra y termina; al volver sube todo una sola vez', async ({
  page,
}) => {
  const { sessions, uploads, signal } = await sessionServer(page);
  await page.goto('/entreno');
  await expect(page.getByText('Día A — Sentadilla')).toBeVisible();
  // Lo que se podría empezar ya está en el teléfono.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('h83-listos'))).toContain('Día A');
  // `next dev` no guarda pantallas: aquí solo falla la API, como con señal que no llega a nada.
  signal.on = false;
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page).toHaveURL(/\/entreno\/sesion#[0-9a-f-]{36}$/);

  await log(page, 1, '100', '5');
  await log(page, 2, '105', '4');
  await page.getByRole('button', { name: /^Editar serie 1 de/ }).click();
  await page.getByLabel('Peso (kg)', { exact: true }).fill('102.5');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Serie 1: 102.5 kg × 5')).toBeVisible();

  // Como si el iPhone cerrara la app: al abrirla sigue todo.
  await page.reload();
  await expect(page.getByText('Serie 1: 102.5 kg × 5')).toBeVisible();
  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: /^Editar serie 2 de/ }).click();
  await page.getByRole('button', { name: /^Borrar serie 2 de/ }).click();
  await expect(page.getByText('Serie 2: 105 kg × 4')).toHaveCount(0);

  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText(/1 serie · 512.5 kg de volumen/)).toBeVisible();
  await expect(page.getByText('Guardado en tu teléfono. Se sube cuando vuelva la señal.')).toBeVisible();
  expect(uploads).toHaveLength(0);

  signal.on = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => uploads.length).toBe(1);
  await expect(page.getByText('Se sube cuando vuelva la señal')).toHaveCount(0);
  await expect(badge(page)).toHaveText('En línea');
  expect(uploads).toHaveLength(1);
  const [session] = sessions.values();
  expect(session).toMatchObject({ status: 'completed', sets: [{ weight_kg: 102.5, reps: 5 }] });
  expect(session.sets).toHaveLength(1);
});
