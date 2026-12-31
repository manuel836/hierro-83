/**
 * La IA en el análisis por video, con la API simulada: el disco que busca y la segunda mirada. El video
 * se lee y se mide de verdad.
 */
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });

/** Un disco que baja y sube 50 cm tres veces; mide 360 × 640. */
const FILE = path.join(__dirname, 'fixtures/tres-reps.webm');
const DISC = { x: 215, y: 190 };
/** Pared lisa: ahí la app no distingue nada. */
const WALL = { x: 90, y: 480 };
/** El anillo que «halla» la IA, en pixeles de la imagen de trabajo. */
const BOX = { cx: 215, cy: 190, rx: 55, ry: 55 };
const LOOK = {
  summary: 'Recorriste 50 cm. Prueba subir igual de parejo.',
  notes: [
    { tone: 'warn', text: 'En la 3 se te levantan los talones abajo.' },
    { tone: 'good', text: 'Terminas extendido arriba.' },
    { tone: 'unseen', text: 'No se alcanza a ver si se te meten las rodillas.' },
  ],
};

async function open(page: Page, { allowed = true }: { allowed?: boolean } = {}) {
  const server = {
    allowed,
    /** Lo que contesta, por turnos; un número es un error. */
    disc: [{ box: BOX }] as (object | number)[],
    look: [{ look: LOOK }] as (object | number)[],
    /** Mientras no se cumpla, no contesta. */
    waiting: Promise.resolve(),
    sent: [] as { url: string; body: Record<string, unknown> }[],
  };
  await page.route('**/pose/**', (route) => route.abort());
  await page.route(/\/api\/ai(\/|$)/, async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    if (request.method() === 'PUT') server.allowed = true;
    if (url === '/api/ai') return route.fulfill({ json: { available: true, allowed: server.allowed } });
    server.sent.push({ url, body: request.postDataJSON() as Record<string, unknown> });
    const turns = url === '/api/ai/disc' ? server.disc : server.look;
    const answer = turns.length > 1 ? turns.shift()! : turns[0];
    await server.waiting;
    // Si la canceló, ya no hay a quién contestar.
    if (typeof answer === 'number') return route.fulfill({ status: answer, json: { error: answer === 429 ? 'ai_limit' : 'ai_busy' } }).catch(() => {});
    return route.fulfill({ json: { ...answer, left: 20 } }).catch(() => {});
  });
  await page.goto('/entreno/tecnica');
  return server;
}

async function touch(page: Page, { x, y }: { x: number; y: number }) {
  const canvas = page.locator('main canvas');
  const box = (await canvas.boundingBox())!;
  const scale = Math.min(box.width / 360, box.height / 640);
  await canvas.click({
    position: { x: (box.width - 360 * scale) / 2 + x * scale, y: (box.height - 640 * scale) / 2 + y * scale },
  });
}

async function toDisc(page: Page, point: { x: number; y: number }) {
  await page.setInputFiles('input[type="file"]', FILE);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  await touch(page, point);
}

async function analyze(page: Page) {
  await page.getByRole('button', { name: 'Analizar' }).click();
  await expect(page.getByRole('heading', { name: 'Tu serie' })).toBeVisible({ timeout: 40_000 });
}

const wait = () => {
  let done = () => {};
  const promise = new Promise<void>((resolve) => { done = resolve; });
  return { promise, done };
};
const sizeOf = (page: Page, photo: string) =>
  page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return Math.max(image.naturalWidth, image.naturalHeight);
  }, photo);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const ask = (page: Page) => page.getByRole('button', { name: 'Que la IA busque el disco' });
const review = (page: Page) => page.getByRole('button', { name: 'Que la IA la revise' });

test('nada se manda sin tocar, el aviso va primero y el anillo de la IA sirve para medir', async ({ page }) => {
  const server = await open(page, { allowed: false });
  await page.setInputFiles('input[type="file"]', FILE);
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await expect(page.getByText('Toca el centro del disco.')).toBeVisible();
  await expect(ask(page)).toHaveCount(0);
  await touch(page, WALL);
  await expect(page.getByText('No distingo el disco.', { exact: false })).toBeVisible();
  await expect(page.getByText('Manda esta imagen a Google.')).toBeVisible();
  expect(server.sent).toEqual([]);

  await ask(page).click();
  await expect(page.getByRole('heading', { name: 'Antes de usar la IA' })).toBeVisible();
  await expect(page.getByText('De tu video de técnica van unas imágenes', { exact: false })).toBeVisible();
  expect(server.sent).toEqual([]);
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();

  await expect(page.getByText('Revisa que rodee la orilla de afuera.')).toBeVisible();
  expect(server.sent).toHaveLength(1);
  const { photo, x, y, width, height } = server.sent[0].body as { photo: string; x: number; y: number; width: number; height: number };
  expect([width, height]).toEqual([360, 640]);
  expect(Math.abs(x - WALL.x / 360)).toBeLessThan(0.02);
  expect(Math.abs(y - WALL.y / 640)).toBeLessThan(0.02);
  expect(await sizeOf(page, photo)).toBeLessThanOrEqual(768);

  await analyze(page);
  // Con el anillo en la pared no habría repeticiones.
  await expect(page.locator('tbody tr')).toHaveCount(3);
});

test('si la IA tampoco lo halla lo dice, y el anillo se queda como estaba', async ({ page }) => {
  const server = await open(page);
  server.disc = [{ box: null }, 503];
  await toDisc(page, WALL);
  await ask(page).click();
  await expect(page.getByText('La IA tampoco lo distingue. Pon el anillo tú.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Analizar' })).toBeDisabled();
  await ask(page).click();
  await expect(page.getByRole('main').getByRole('alert').filter({ hasText: 'Está tardando' })).toBeVisible();
});

test('si mueve el anillo mientras contesta, se cancela y no lo pisa', async ({ page }) => {
  const server = await open(page);
  const answer = wait();
  server.waiting = answer.promise;
  await toDisc(page, WALL);
  await ask(page).click();
  await expect(page.getByText('La IA lo está buscando…')).toBeVisible();
  const zoom = page.getByRole('slider', { name: 'Acercar' });
  await zoom.press('ArrowRight');
  const mine = await zoom.inputValue();
  await expect(page.getByText('La IA lo está buscando…')).toHaveCount(0);
  await expect(ask(page)).toBeEnabled();
  answer.done();
  await page.waitForTimeout(300);
  await expect(page.getByText('Revisa que rodee la orilla de afuera.')).toHaveCount(0);
  await expect(zoom).toHaveValue(mine);
});

test('la segunda mirada: se puede cancelar, reintentar, y enseña lo que vio', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const server = await open(page);
  server.look = [{ look: LOOK }, 503, { look: LOOK }];
  const answer = wait();
  server.waiting = answer.promise;
  await toDisc(page, DISC);
  await expect(page.getByText('Haz que el anillo rodee la orilla de afuera del disco.')).toBeVisible();
  await analyze(page);
  await expect(page.getByText('La IA ve 6 imágenes de tu serie y tus medidas. El video no se manda.')).toBeVisible();
  expect(server.sent).toEqual([]);

  await review(page).click();
  await expect(page.getByText('La IA está viendo tu serie…')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(review(page)).toBeVisible();
  answer.done();

  await review(page).click();
  await expect(page.getByRole('main').getByRole('alert').filter({ hasText: 'Está tardando' })).toBeVisible();
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText(LOOK.summary)).toBeVisible();
  for (const note of LOOK.notes) await expect(page.getByText(note.text)).toBeVisible();
  await expect(page.getByText('Puede equivocarse. Tus medidas no cambian.')).toBeVisible();
  expect(await fits(page)).toBe(true);

  const { lift, reps, shots } = server.sent.at(-1)!.body as { lift: string; reps: { cm: number }[]; shots: { rep: number; moment: string; photo: string }[] };
  expect(lift).toBe('squat');
  expect(reps).toHaveLength(3);
  expect(shots.map(({ rep, moment }) => `${rep} ${moment}`)).toEqual(['1 low', '1 mid', '1 top', '3 low', '3 mid', '3 top']);
  // El video mide 640 de alto: no se agranda.
  expect(await sizeOf(page, shots[0].photo)).toBe(640);

  await page.getByRole('button', { name: 'Analizar otro video' }).click();
  await toDisc(page, DISC);
  await analyze(page);
  await expect(review(page)).toBeVisible();
  await expect(page.getByText(LOOK.summary)).toHaveCount(0);
});

test('sin usos lo dice y no ofrece reintentar', async ({ page }) => {
  const server = await open(page);
  server.look = [429];
  await toDisc(page, DISC);
  await analyze(page);
  await review(page).click();
  await expect(page.getByText('Ya usaste tus 25 dudas y revisiones de hoy.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
  await expect(review(page)).toHaveCount(0);
});

test('en banca no hay segunda mirada', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: /Banca/ }).click();
  await toDisc(page, DISC);
  await analyze(page);
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect(page.getByText('Segunda mirada')).toHaveCount(0);
});
