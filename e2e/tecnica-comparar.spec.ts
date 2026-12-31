/**
 * E2E de guardar y comparar los análisis por video. El análisis corre de verdad
 * (ver tecnica.spec.ts); el servidor es simulado y recuerda lo que se le manda.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { LoggedSet } from '../lib/technique/log';
import { techniqueSetSchema } from '../lib/validation/technique';

/** Desde memoria queda con fecha de ahora: la del archivo cae, según el día, junto a otra serie. */
const PERSON = {
  name: 'persona.webm',
  mimeType: 'video/webm',
  buffer: readFileSync(path.join(__dirname, 'fixtures/persona.webm')),
};
const SERIE = '3f0c2a1e-7b1d-4c55-9f3a-0d2b6a7c8e91';
const SESSION = '9b7d5c3a-1e2f-4a6b-8c0d-5e4f3a2b1c0d';
const DAY_MS = 86_400_000;
const daysAgo = (n: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date(Date.now() - n * DAY_MS));

const past = (n: number, up: number, depth = 10): LoggedSet => ({
  clientId: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  setClientId: null,
  lift: 'squat',
  kg: 100,
  day: daysAgo(n),
  thigh: 0.78,
  reps: [0, 1, 2].map(() => ({ cm: 68, up, down: 1.2, pause: 0, drift: 2, depth, lean: 38, mark: null })),
});

/** Un servidor que recuerda. `down`: sin red. */
async function backend(page: Page, sets: LoggedSet[] = []) {
  const server = { sets: [...sets], posts: [] as LoggedSet[], down: false };
  await page.route('**/api/**', (route) => route.fulfill({ status: 200, json: {} }));
  await page.route('**/api/technique**', async (route) => {
    if (server.down) return route.abort();
    const request = route.request();
    if (request.method() === 'POST') {
      const set = request.postDataJSON() as LoggedSet;
      // Con las mismas reglas que el de verdad.
      if (!techniqueSetSchema.safeParse(set).success) return route.fulfill({ status: 400, json: {} });
      server.posts.push(set);
      server.sets = [set, ...server.sets.filter(({ clientId }) => clientId !== set.clientId)];
    }
    if (request.method() === 'DELETE') {
      const id = request.url().split('/').pop();
      server.sets = server.sets.filter(({ clientId }) => clientId !== id);
    }
    return route.fulfill({ json: request.method() === 'GET' ? { sets: server.sets } : { ok: true } });
  });
  return server;
}

/** Marca el disco y analiza. */
async function mark(page: Page) {
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  const canvas = page.locator('main canvas');
  const box = (await canvas.boundingBox())!;
  const scale = Math.min(box.width / 360, box.height / 640);
  await canvas.click({
    position: { x: (box.width - 360 * scale) / 2 + 175 * scale, y: (box.height - 640 * scale) / 2 + 307 * scale },
  });
  await expect(page.getByText('Haz que el anillo rodee la orilla de afuera del disco.')).toBeVisible();
  await page.getByRole('button', { name: 'Analizar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tu serie' })).toBeVisible({ timeout: 50_000 });
}

async function analyze(page: Page) {
  await page.setInputFiles('input[type="file"]', PERSON);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await mark(page);
}

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

test('se guarda solo, se compara con semanas pasadas, y se corrige o se quita', async ({ page }) => {
  const server = await backend(page, [past(7, 0.6), past(14, 0.55)]);
  await page.goto('/entreno/tecnica');
  await expect(page.getByRole('link', { name: /Tus análisis 2 guardados/ })).toBeVisible();
  await page.getByLabel(/Kilos/).fill('100');
  await analyze(page);

  // La persona dibujada sube a 0.75 m/s.
  await expect(page.getByText(/Vas más fuerte/)).toBeVisible();
  await expect(page.getByText(/más rápido que el .* con el mismo peso/)).toBeVisible();
  const table = page.getByRole('table', { name: 'Series parecidas, de la más vieja a esta' });
  await expect(table.getByRole('columnheader')).toHaveCount(3);
  await expect(table.getByRole('row', { name: /^Kilos/ })).toContainText('100');
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible();
  expect(server.posts).toHaveLength(1);
  const [first] = server.posts;
  expect(first).toMatchObject({ lift: 'squat', kg: 100, setClientId: null });
  expect(first.reps).toHaveLength(3);

  // Era de hace 10 días: ya solo se compara con la de hace 14, y no se duplica.
  await page.getByLabel('Día').fill(daysAgo(10));
  await page.getByLabel('Día').blur();
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  await expect.poll(() => server.posts.length).toBe(2);
  expect(server.posts[1]).toMatchObject({ clientId: first.clientId, day: daysAgo(10) });
  expect(server.sets).toHaveLength(3);

  await page.getByRole('button', { name: 'Quitar' }).click();
  await expect(page.getByText('Quitado de tus análisis.')).toBeVisible();
  await expect.poll(() => server.sets.length).toBe(2);
});

test('lo corregido se queda: al analizar otra vez el mismo video y al salir sin dejar el campo', async ({ page }) => {
  const server = await backend(page);
  await page.goto('/entreno');
  await page.getByRole('link', { name: 'Técnica' }).click();
  // Unos kilos imposibles se avisan y no tiran el análisis.
  await page.getByLabel(/Kilos/).fill('1025');
  await expect(page.getByText(/Escribe un número de hasta 1,000/)).toBeVisible();
  await analyze(page);
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible();
  await page.getByLabel('Kilos').fill('102.5');
  await page.getByLabel('Día').fill(daysAgo(10));
  await page.getByLabel('Día').blur();
  await expect.poll(() => server.sets).toMatchObject([{ kg: 102.5, day: daysAgo(10) }]);

  await page.getByRole('button', { name: 'Regresar' }).click();
  await page.getByRole('button', { name: 'Analizar', exact: true }).click();
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible({ timeout: 40_000 });
  expect(server.sets).toMatchObject([{ kg: 102.5, day: daysAgo(10) }]);

  await page.getByLabel('Kilos').fill('110');
  await page.goBack();
  await expect.poll(() => server.sets).toMatchObject([{ kg: 110, day: daysAgo(10) }]);

  // Y al volver y seguir con el mismo video, también.
  await page.getByRole('link', { name: 'Técnica' }).click();
  await page.getByRole('button', { name: 'Seguir con el mismo video' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Analizar', exact: true }).click();
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible({ timeout: 40_000 });
  expect(server.sets).toMatchObject([{ kg: 110, day: daysAgo(10) }]);

  // Quitar con un cambio a medias no lo revive, aunque el campo no haya perdido el foco.
  await page.getByLabel('Kilos').fill('130');
  await page.getByRole('button', { name: 'Quitar' }).dispatchEvent('click');
  await expect(page.getByText('Quitado de tus análisis.')).toBeVisible();
  await page.getByRole('link', { name: 'Entreno', exact: true }).click();
  await expect.poll(() => server.sets).toEqual([]);
});

test('sin señal queda en el teléfono y sube al volver, una sola vez', async ({ page }) => {
  const server = await backend(page);
  await page.goto('/entreno/tecnica');
  server.down = true;
  await analyze(page);
  await expect(page.getByText('Quedó en tu teléfono. Se sube cuando haya señal.')).toBeVisible();
  // Sin kilos no hay con qué comparar: los pide ahí mismo.
  await expect(page.getByText('Escribe los kilos para compararla con tus otras series.')).toBeVisible();
  await page.getByLabel('Kilos').fill('102.5');
  await page.getByLabel('Kilos').blur();
  await expect(page.getByText(/Cuando analices otra sentadilla con un peso parecido/)).toBeVisible();

  server.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible();
  expect(server.sets).toMatchObject([{ kg: 102.5 }]);
  expect(server.posts).toHaveLength(1);
});

test('desde una serie del entreno ya trae todo, y regresa a él', async ({ page }) => {
  const server = await backend(page);
  await page.goto(`/entreno/tecnica?serie=${SERIE}&de=${SESSION}&que=squat&kg=142.5`);
  await expect(page.getByText('Tu serie: sentadilla con 142.5 kg')).toBeVisible();
  await expect(page.getByLabel(/Kilos/)).toHaveCount(0);
  await analyze(page);
  await expect(page.getByText('Se guardaron las medidas, no el video.')).toBeVisible();
  expect(server.posts).toMatchObject([{ setClientId: SERIE, kg: 142.5, lift: 'squat', day: daysAgo(0) }]);
  await expect(page.getByRole('link', { name: 'Volver a tu entreno' })).toHaveAttribute('href', `/entreno/sesion#${SESSION}`);

  // El mismo video, ya sin venir de la serie: sigue siendo de ella y con el peso corregido.
  await page.getByLabel('Kilos').fill('145');
  await page.getByLabel('Kilos').blur();
  await expect.poll(() => server.sets).toMatchObject([{ kg: 145 }]);
  await page.getByRole('link', { name: 'Entreno', exact: true }).click();
  await page.getByRole('link', { name: 'Técnica' }).click();
  await page.getByRole('button', { name: 'Seguir con el mismo video' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Analizar', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Volver a tu entreno' })).toBeVisible({ timeout: 40_000 });
  await expect.poll(() => server.posts.length).toBe(3);
  expect(server.sets).toMatchObject([{ setClientId: SERIE, kg: 145 }]);
});

test('en «Tus análisis» se abre el pedido, se cambia de levantamiento y se quita con confirmación', async ({ page }) => {
  const bench: LoggedSet = { ...past(3, 0.3), clientId: '00000000-0000-4000-8000-0000000000aa', lift: 'bench', kg: 90 };
  const server = await backend(page, [bench, past(7, 0.6), past(14, 0.5, -9)]);
  await page.goto(`/entreno/tecnica/analisis#${past(7, 0).clientId}`);
  const items = page.locator('main li').filter({ has: page.locator('button[aria-expanded]') });
  await expect(items).toHaveCount(2);
  await expect(items.first().locator('button[aria-expanded]')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByText(/Bajas más que antes/)).toBeVisible();
  await expect(items.nth(1)).toContainText('Faltó fondo');

  await page.getByRole('button', { name: 'Quitar este análisis' }).click();
  await page.getByRole('button', { name: 'Conservar' }).click();
  expect(server.sets).toHaveLength(3);
  await page.getByRole('button', { name: 'Quitar este análisis' }).click();
  await page.getByRole('button', { name: 'Quitar', exact: true }).click();
  await expect(items).toHaveCount(1);
  await expect.poll(() => server.sets.length).toBe(2);

  await page.getByRole('button', { name: 'Banca' }).click();
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('90 kg × 3');
});
