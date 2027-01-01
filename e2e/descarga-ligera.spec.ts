/**
 * E2E — Entreno no baja al abrir lo que casi nunca se usa, y aun así sin señal abre todo lo del
 * gimnasio; lo que dejaron versiones anteriores se sigue subiendo. API simulada.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 } });

async function server(page: Page) {
  const pushed: { changes: { clientId: string }[] }[] = [];
  await page.route('**/api/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/api/templates') return route.fulfill({ json: { templates: [] } });
    if (pathname === '/api/programs') return route.fulfill({ json: { programs: [], active: null } });
    if (pathname === '/api/sync/push') {
      const body = route.request().postDataJSON() as { changes: { clientId: string }[] };
      pushed.push(body);
      return route.fulfill({ json: { applied: body.changes.map(({ clientId }) => ({ entity: 'sets', clientId })), conflicts: [] } });
    }
    return route.fulfill({ status: 500, json: { error: 'x' } });
  });
  return pushed;
}

const guarded = (page: Page) =>
  page.evaluate(async () => {
    const pages = ['/entreno', '/entreno/competencia', '/entreno/tecnica'];
    return (await Promise.all(pages.map((url) => caches.match(url)))).every(Boolean);
  });

test('sin haberlas abierto nunca, Competencia y Técnica abren sin señal', async ({ page, context }) => {
  await server(page);
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await page.goto('/entreno');
  await expect(page.getByRole('link', { name: 'Competencia' })).toBeVisible();
  await expect.poll(() => guarded(page), { timeout: 15_000 }).toBe(true);
  // Las pesadas no las pide la pantalla por adelantado; las de siempre, sí.
  expect(asked).toContain('/historial');
  for (const path of ['/dudas', '/entreno/competencia', '/entreno/tecnica']) expect(asked).not.toContain(path);

  await context.setOffline(true);
  await page.getByRole('link', { name: 'Competencia' }).click();
  await expect(page).toHaveURL(/\/entreno\/competencia$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Esta pantalla necesita internet.')).toHaveCount(0);
  await page.goBack();
  await page.getByRole('link', { name: 'Técnica' }).click();
  await expect(page).toHaveURL(/\/entreno\/tecnica$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Esta pantalla necesita internet.')).toHaveCount(0);
});

test('con una red que no contesta, Competencia abre igual', async ({ page, context }) => {
  await server(page);
  await page.goto('/entreno');
  await expect.poll(() => guarded(page), { timeout: 15_000 }).toBe(true);
  // Ni contesta ni falla: lo peor del gimnasio.
  let mute = 0;
  await context.route(/\/entreno\/competencia/, () => void mute++);
  await page.getByRole('link', { name: 'Competencia' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /ompetencia/ })).toBeVisible({ timeout: 8000 });
  expect(mute).toBeGreaterThan(0);
  await context.unrouteAll({ behavior: 'ignoreErrors' });
});

test('con señal, una pantalla pesada empieza a bajarse al poner el dedo', async ({ page }) => {
  await server(page);
  await page.goto('/entreno');
  const link = page.getByRole('link', { name: 'Pregunta una duda' });
  await expect(link).toBeVisible();
  const early = page.waitForRequest((request) => new URL(request.url()).pathname === '/dudas');
  await link.dispatchEvent('pointerdown');
  await early;
  await link.click();
  await expect(page).toHaveURL(/\/dudas\?desde=entreno$/);
});

test('un teléfono nuevo no crea la base vieja; con series viejas sin subir, las cuenta y las sube', async ({ page }) => {
  const pushed = await server(page);
  await page.goto('/entreno');
  await page.waitForTimeout(800);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map(({ name }) => name))).not.toContain('hierro83');

  // Como la deja Dexie: su versión 1 es la 10 del navegador.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('hierro83', 10);
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => {
          const data: Record<string, string[]> = {
            sessions: ['syncState', 'updatedAt', 'createdAt'],
            sets: ['sessionId', 'syncState', 'updatedAt', 'createdAt'],
            foodLogs: ['logDate', 'syncState', 'updatedAt', 'createdAt'],
            weightLogs: ['logDate', 'syncState', 'updatedAt', 'createdAt'],
            checkIns: ['logDate', 'syncState', 'updatedAt', 'createdAt'],
            syncQueue: ['entity', 'entityClientId', 'createdAt'],
          };
          for (const [name, indexes] of Object.entries(data)) {
            const store = request.result.createObjectStore(name, { keyPath: 'id', autoIncrement: true });
            if (name !== 'syncQueue') store.createIndex('clientId', 'clientId', { unique: true });
            for (const index of indexes) store.createIndex(index, index);
          }
        };
        request.onsuccess = () => {
          const at = '2026-01-01T00:00:00Z';
          const transaction = request.result.transaction('syncQueue', 'readwrite');
          const payload = JSON.stringify({ operation: 'create', payload: { weightKg: 100, reps: 5 }, updatedAt: at });
          transaction.objectStore('syncQueue').add({ entity: 'sets', entityClientId: 'vieja-1', operation: 'create', payload, createdAt: at });
          transaction.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
  );
  await page.reload();
  await expect.poll(() => pushed.flatMap(({ changes }) => changes.map(({ clientId }) => clientId))).toEqual(['vieja-1']);
  await page.reload();
  await page.waitForTimeout(800);
  expect(pushed).toHaveLength(1);
});
