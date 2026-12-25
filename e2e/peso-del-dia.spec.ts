/**
 * El peso del día en el entreno, con la API y los videos simulados: se ofrece, se acepta con un
 * toque, no se aplica dos veces, se corrige con el video y no mueve el botón de guardar.
 */
import { test, expect, type Page } from '@playwright/test';
import type { LoggedSet } from '../lib/technique/log';
import { EXERCISES, PRESS_ID, sessionServer } from './servidor-entreno';

test.use({ serviceWorkers: 'block' });

const day = (ago: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(Date.now() - ago * 86_400_000);
const film = (n: number, ago: number, up: number, setClientId: string | null = null): LoggedSet => ({
  clientId: `88888888-8888-4888-8888-00000000000${n}`, setClientId, lift: 'squat', kg: 140, day: day(ago), thigh: null,
  reps: [{ cm: 60, up, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null }],
});

/** Un entreno con su primera serie de 140 kg guardada; `videos` es lo que contesta la API. */
async function firstSet(page: Page) {
  const videos = [film(1, 3, 0.5), film(2, 8, 0.52)];
  await page.route('**/api/technique', (route) => route.fulfill({ json: { sets: videos } }));
  const server = await sessionServer(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await field(page, 'Peso en kg', 1).fill('140');
  await field(page, 'Repeticiones', 1).fill('5');
  await save(page).click();
  const saved = () => [...server.sessions.values()][0]?.sets ?? [];
  await expect.poll(() => saved().length).toBe(1);
  return { videos, saved, setId: saved()[0].client_id };
}
const field = (page: Page, name: string, n: number) =>
  page.getByLabel(`${name}, serie ${n} de ${EXERCISES[0].exercise_name}`, { exact: true });
const save = (page: Page) => page.getByRole('button', { name: 'Guardar serie' }).first();
const top = async (page: Page) => (await save(page).boundingBox())!.y;

test('viene más lento: baja con un toque, una sola vez, y se puede deshacer', async ({ page }) => {
  const { videos, saved, setId } = await firstSet(page);
  await expect(page.getByText('Graba tu primera o segunda serie y analízala: te digo cómo vienes hoy.')).toBeVisible();
  videos.unshift(film(3, 0, 0.4, setId));
  await page.reload();

  await expect(page.getByText('Hoy vienes más lento.')).toBeVisible();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('140');
  const before = await top(page);
  const offer = page.getByRole('button', { name: 'Bajar a 132.5 kg' });
  // Aunque ya hubiera escrito otro: si no, diría «7.5 kg menos» con el peso de antes.
  await field(page, 'Peso en kg', 2).fill('145');
  const box = (await offer.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  await offer.click();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('132.5');
  await expect(page.getByText('7.5 kg menos: vienes lento.')).toBeVisible();
  // Un segundo toque sin querer cae en «Deshacer», que está ahí mismo: no cuenta.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('132.5');
  expect(await top(page)).toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Sigue así si iOS cierra la app, y se puede deshacer.
  await page.reload();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('132.5');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('140');
  await page.waitForTimeout(800);
  await offer.click();

  await save(page).click();
  await expect.poll(() => saved().map(({ weight_kg }) => weight_kg)).toEqual([140, 132.5]);
  await expect(field(page, 'Peso en kg', 3)).toHaveValue('132.5');
  await expect(page.getByText('Como tu serie anterior de hoy.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Bajar a|Deshacer)/ })).toHaveCount(0);
});

test('si la siguiente sale lenta ofrece volver, y al corregir el video se quita lo aceptado', async ({ page }) => {
  const { videos, saved, setId } = await firstSet(page);
  videos.unshift(film(3, 0, 0.6, setId));
  await page.reload();
  await page.getByRole('button', { name: 'Subir a 142.5 kg' }).click();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('142.5');
  // El mismo video, medido otra vez, ya no lo pide.
  videos[0] = film(3, 0, 0.5, setId);
  await page.reload();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('140');
  await expect(page.getByText('Quité el cambio de peso.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Subir a|Deshacer)/ })).toHaveCount(0);

  videos[0] = film(3, 0, 0.6, setId);
  await page.reload();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('142.5');
  await save(page).click();
  await expect.poll(() => saved().length).toBe(2);
  videos.unshift({ ...film(4, 0, 0.35, saved()[1].client_id), kg: 142.5 });
  await page.reload();
  await expect(page.getByText('Esta salió más lenta.')).toBeVisible();
  await expect(field(page, 'Peso en kg', 3)).toHaveValue('142.5');
  const before = await top(page);
  const back = page.getByRole('button', { name: 'Volver a 140 kg' });
  const box = (await back.boundingBox())!;
  // Con doble toque: el segundo no debe caer en «Guardar serie».
  await back.dblclick();
  await expect(field(page, 'Peso en kg', 3)).toHaveValue('140');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 1);
  expect(saved().length).toBe(2);
  await expect(page.getByText('De vuelta a tu peso.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Volver a 140 kg' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await top(page)).toBe(before);
});

test('viene como siempre o ya contestó que no: no se ofrece nada', async ({ page }) => {
  const { videos, setId } = await firstSet(page);
  videos.unshift(film(3, 0, 0.5, setId));
  await page.reload();
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('140');
  await expect(page.getByRole('link', { name: /^Ver la técnica: serie 1/ })).toBeVisible();
  await expect(page.getByText(/^(Hoy vienes|Graba tu primera)/)).toHaveCount(0);

  // Más rápido, pero en el resultado del video eligió dejarlo igual.
  videos[0] = film(3, 0, 0.6, setId);
  const sessionId = new URL(page.url()).hash.slice(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Subir a 142.5 kg' })).toBeVisible();
  await page.evaluate(
    ([id, exercise, analysisId]) =>
      localStorage.setItem(
        'h83-hoy',
        JSON.stringify({
          sessionId: id,
          choices: { [exercise]: { analysisId, said: 'faster 140', change: 0, kg: null, done: [], seen: [analysisId], left: null } },
        }),
      ),
    [sessionId, EXERCISES[0].exercise_id, videos[0].clientId],
  );
  await page.reload();
  await expect(page.getByRole('link', { name: /^Ver la técnica: serie 1/ })).toBeVisible();
  await expect(page.getByText(/^Hoy vienes/)).toHaveCount(0);
  await expect(field(page, 'Peso en kg', 2)).toHaveValue('140');
  // El otro ejercicio no se entera.
  expect(EXERCISES[1].exercise_id).toBe(PRESS_ID);
});
