/**
 * E2E del análisis por video: todo pasa en el navegador, así que aquí corre
 * de verdad (leer, seguir el disco, medir y armar el video de regreso).
 * `tres-reps.webm` es un video fabricado: un disco de 45 cm que baja y sube
 * 50 cm tres veces.
 */
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const VIDEO = path.join(__dirname, 'fixtures/tres-reps.webm');
/** Centro del disco en el primer cuadro, sobre el tamaño del video (360 × 640). */
const DISC = { x: 215 / 360, y: 190 / 640 };

async function choose(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/entreno/tecnica');
  await page.setInputFiles('input[type="file"]', file);
}

async function markDisc(page: Page) {
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  const canvas = page.locator('main canvas');
  const box = (await canvas.boundingBox())!;
  // El cuadro va completo y centrado dentro del lienzo.
  const scale = Math.min(box.width / 360, box.height / 640);
  await canvas.click({
    position: {
      x: (box.width - 360 * scale) / 2 + DISC.x * 360 * scale,
      y: (box.height - 640 * scale) / 2 + DISC.y * 640 * scale,
    },
  });
  await expect(page.getByText('Haz que el anillo rodee el disco.')).toBeVisible();
}

test.use({ viewport: { width: 390, height: 844 } });

test('cuenta, mide y regresa el video con el análisis', async ({ page }) => {
  await page.goto('/entreno');
  await page.getByRole('link', { name: 'Técnica' }).click();
  await page.getByLabel(/Kilos/).fill('100');
  await page.setInputFiles('input[type="file"]', VIDEO);
  await markDisc(page);
  await page.getByRole('button', { name: 'Analizar' }).click();

  await expect(page.getByRole('heading', { name: 'Tu serie' })).toBeVisible({ timeout: 40_000 });
  await expect(page.getByText('Las 3 llegaron completas.')).toBeVisible();
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    const cm = Number(await row.locator('td').first().innerText());
    expect(cm).toBeGreaterThanOrEqual(48);
    expect(cm).toBeLessThanOrEqual(52);
  }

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

test('cancelar regresa con el disco marcado, y un archivo que no es video se explica', async ({ page }) => {
  await choose(page, VIDEO);
  await markDisc(page);
  await page.getByRole('button', { name: 'Analizar' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('heading', { name: 'Marca el disco' })).toBeVisible();
  await expect(page.getByText('Haz que el anillo rodee el disco.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analizar' })).toBeEnabled();
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);

  await choose(page, { name: 'nota.mp4', mimeType: 'video/mp4', buffer: Buffer.from('esto no es un video') });
  await expect(page.getByRole('main').getByRole('alert')).toContainText('No pude abrir ese archivo');
});
