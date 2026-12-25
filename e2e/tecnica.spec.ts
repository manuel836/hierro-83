/**
 * E2E del análisis por video: todo pasa en el navegador, así que aquí corre
 * de verdad (leer, seguir el disco, reconocer el cuerpo, medir y armar el
 * video de regreso). Los dos videos son fabricados, con medidas conocidas:
 * - `persona.webm`: alguien dibujado hace tres sentadillas de 68 cm con un
 *   disco de 45 cm. Abajo su muslo va 20° pasando la horizontal y su espalda,
 *   a 31° de la vertical.
 * - `tres-reps.webm`: solo un disco, que baja y sube 50 cm tres veces.
 */
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** Dónde está el centro del disco en el primer cuadro; los dos miden 360 × 640. */
const PERSON = { file: path.join(__dirname, 'fixtures/persona.webm'), x: 175, y: 307 };
const DISC = { file: path.join(__dirname, 'fixtures/tres-reps.webm'), x: 215, y: 190 };

async function choose(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/entreno/tecnica');
  await page.setInputFiles('input[type="file"]', file);
}

async function markDisc(page: Page, { x, y }: { x: number; y: number }) {
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  const canvas = page.locator('main canvas');
  const box = (await canvas.boundingBox())!;
  // El cuadro va completo y centrado dentro del lienzo.
  const scale = Math.min(box.width / 360, box.height / 640);
  await canvas.click({
    position: {
      x: (box.width - 360 * scale) / 2 + x * scale,
      y: (box.height - 640 * scale) / 2 + y * scale,
    },
  });
  await expect(page.getByText('Haz que el anillo rodee el disco.')).toBeVisible();
}

// Sin service worker: lo que él pide no se puede interceptar desde la prueba.
test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

/** La columna `name` de cada repetición, por su nombre a la vista. */
async function column(page: Page, name: string): Promise<string[]> {
  const heads = await page.locator('thead th').allInnerTexts();
  const index = heads.findIndex((head) => head.startsWith(name));
  const rows: Locator[] = await page.locator('tbody tr').all();
  return Promise.all(rows.map((row) => row.locator('th, td').nth(index).innerText()));
}

test('cuenta, mide la barra y el cuerpo, y regresa el video con el análisis', async ({ page }) => {
  await page.goto('/entreno');
  await page.getByRole('link', { name: 'Técnica' }).click();
  await page.getByLabel(/Kilos/).fill('100');
  await page.setInputFiles('input[type="file"]', PERSON.file);
  await markDisc(page, PERSON);
  await page.getByRole('button', { name: 'Analizar' }).click();

  await expect(page.getByRole('heading', { name: 'Tu serie' })).toBeVisible({ timeout: 50_000 });
  await expect(page.getByText('Recorrido parejo en las 3.')).toBeVisible();
  const range = (await column(page, 'Recorrido')).map(Number);
  expect(range).toHaveLength(3);
  for (const cm of range) expect(Math.abs(cm - 68)).toBeLessThanOrEqual(3);
  expect(await column(page, 'Fondo')).toEqual(['Bien', 'Bien', 'Bien']);
  for (const back of (await column(page, 'Espalda')).map(parseFloat)) {
    expect(Math.abs(back - 31)).toBeLessThanOrEqual(8);
  }
  await expect(page.getByText(/Tu espalda se inclina \d+°\. A tu cuerpo le tocan cerca de \d+°/)).toBeVisible();

  // El video dura lo mismo más el resumen y se puede reproducir.
  const video = page.locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  const { duration, width, height } = await video.evaluate((v: HTMLVideoElement) => ({
    duration: v.duration,
    width: v.videoWidth,
    height: v.videoHeight,
  }));
  expect(duration).toBeGreaterThan(14);
  expect(duration).toBeLessThan(16);
  expect(height).toBeGreaterThan(width);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Guardar video' }).click();
  expect((await download).suggestedFilename()).toMatch(/^sentadilla-\d{4}-\d{2}-\d{2}\.mp4$/);
});

test('sin lo que reconoce el cuerpo, la barra se mide igual y se explica', async ({ page }) => {
  await page.route('**/pose/**', (route) => route.abort());
  await choose(page, DISC.file);
  await markDisc(page, DISC);
  await page.getByRole('button', { name: 'Analizar' }).click();

  await expect(page.getByRole('heading', { name: 'Tu serie' })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText(/No medí tu cuerpo: no pude bajar lo que lo reconoce/)).toBeVisible();
  const range = (await column(page, 'Recorrido')).map(Number);
  expect(range).toHaveLength(3);
  for (const cm of range) expect(Math.abs(cm - 50)).toBeLessThanOrEqual(2);
  await expect(page.locator('thead')).not.toContainText('Fondo');
});

test('cancelar regresa con el disco marcado, y un archivo que no es video se explica', async ({ page }) => {
  await choose(page, DISC.file);
  await markDisc(page, DISC);
  await page.getByRole('button', { name: 'Analizar' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('heading', { name: 'Marca el disco' })).toBeVisible();
  await expect(page.getByText('Haz que el anillo rodee el disco.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analizar' })).toBeEnabled();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);

  await choose(page, { name: 'nota.mp4', mimeType: 'video/mp4', buffer: Buffer.from('esto no es un video') });
  await expect(page.getByRole('main').getByRole('alert')).toContainText('No pude abrir ese archivo');
});
