/** El respaldo, con la API simulada: la copia diaria que va sola y recuperar lo que falte desde Ajustes. */
import { gunzipSync } from 'node:zlib';
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 } });

/** Mediodía en México: lejos de la medianoche. */
const NOW = new Date('2026-12-31T18:00:00Z');
const GROUPS = [
  { id: 'entrenos', missing: 1200 },
  { id: 'rutinas', missing: 0 },
  { id: 'comida', missing: 3 },
  { id: 'cuerpo', missing: 1 },
];

interface Sent {
  path: string;
  search: string;
  type: string;
  body: Buffer | null;
}

async function app(page: Page, path = '/ajustes') {
  const server = {
    days: ['2026-12-31', '2026-12-30', '2026-12-28'],
    off: false,
    /** Lo que contesta cada ruta; un número es el código del error. */
    make: 200,
    groups: GROUPS as object[],
    compare: 200,
    restore: 200,
    lost: undefined as number | undefined,
    backupsLeft: false,
    /** Mientras no se cumpla, comparar no contesta. */
    comparing: Promise.resolve(),
    sent: [] as Sent[],
    of: (route: string) => server.sent.filter((s) => s.path === route),
  };
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const error = (status: number) =>
      route.fulfill({ status, json: { error: status === 503 ? 'backup_off' : 'server_error' } });
    if (method === 'POST') {
      server.sent.push({
        path: url.pathname,
        search: url.search,
        type: request.headers()['content-type'] ?? '',
        body: request.postDataBuffer(),
      });
    }
    if (url.pathname === '/api/backup') {
      if (server.off) return error(503);
      if (method === 'GET') return route.fulfill({ json: { days: server.days } });
      return server.make === 200 ? route.fulfill({ json: { day: '2026-12-31', made: true } }) : error(server.make);
    }
    if (url.pathname === '/api/backup/compare') {
      const groups = server.groups;
      await server.comparing;
      return server.compare === 200
        ? route.fulfill({ json: { groups, savedAt: NOW.toISOString(), lost: server.lost } })
        : error(server.compare);
    }
    if (url.pathname === '/api/backup/restore') {
      return server.restore === 200 ? route.fulfill({ json: { restored: 1203 } }) : error(server.restore);
    }
    if (url.pathname === '/api/me' && method === 'DELETE') {
      return route.fulfill({ json: server.backupsLeft ? { backupsLeft: true } : {} });
    }
    // Lo demás de la pantalla no hace falta aquí.
    return route.fulfill({ status: 500, json: { error: 'server_error' } });
  });
  await page.clock.install({ time: NOW });
  await page.goto(path);
  return server;
}

const section = (page: Page) => page.getByRole('region', { name: 'Respaldo' });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const open = (page: Page) => section(page).getByText('Recuperar datos').click();
const look = (page: Page) => section(page).getByRole('button', { name: 'Ver qué falta' }).click();

test('la copia va sola una vez al día, y si falla no insiste antes de una hora', async ({ page }) => {
  const server = await app(page);
  server.make = 500;
  const made = () => server.of('/api/backup').length;
  const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(section(page).getByText('Última copia: hoy')).toBeVisible();
  expect(made()).toBe(0);
  await page.clock.runFor(11_000);
  await expect.poll(made).toBe(1);

  await page.clock.fastForward('30:00');
  await back();
  await page.clock.runFor(11_000);
  expect(made()).toBe(1);

  server.make = 200;
  await page.clock.fastForward('31:00');
  await back();
  await page.clock.runFor(11_000);
  await expect.poll(made).toBe(2);
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('h83-respaldo')))
    .toBe('{"day":"2026-12-31","triedAt":0}');

  // Hecha la de hoy, ni al volver ni al abrir otra vez.
  await page.clock.fastForward('02:00:00');
  await back();
  await page.clock.runFor(11_000);
  await page.reload();
  await expect(section(page).getByText('Última copia: hoy')).toBeVisible();
  await page.clock.runFor(11_000);
  expect(made()).toBe(2);

  // Al día siguiente, otra.
  await page.clock.fastForward('24:00:00');
  await back();
  await page.clock.runFor(11_000);
  await expect.poll(made).toBe(3);
});

test('sin sesión no se anota el intento: al entrar se copia sin esperar la hora', async ({ page }) => {
  const server = await app(page);
  server.make = 401;
  const made = () => server.of('/api/backup').length;
  const back = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(section(page).getByText('Última copia: hoy')).toBeVisible();
  await page.clock.runFor(11_000);
  await expect.poll(made).toBe(1);
  // Sin volver a la app no pregunta otra vez.
  await page.clock.runFor(60_000);
  expect(made()).toBe(1);

  server.make = 200;
  await back();
  await page.clock.runFor(11_000);
  await expect.poll(made).toBe(2);
});

test('sin poder guardar en el teléfono, la copia se hace igual y sin insistir', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('prohibido');
    };
    Storage.prototype.setItem = () => {
      throw new Error('prohibido');
    };
  });
  const server = await app(page);
  await expect(section(page).getByText('Última copia: hoy')).toBeVisible();
  await page.clock.runFor(11_000);
  await expect.poll(() => server.of('/api/backup').length).toBe(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.clock.runFor(11_000);
  expect(server.of('/api/backup').length).toBe(1);
});

test('dice cuánto falta y recupera solo lo marcado', async ({ page }) => {
  const server = await app(page);
  await open(page);
  const box = section(page);
  await expect(box.getByLabel('De dónde recuperar').locator('option')).toHaveText([
    'Copia de hoy',
    'Copia de ayer',
    'Copia de 28 de diciembre',
    'Usar un archivo exportado',
  ]);
  await box.getByLabel('De dónde recuperar').selectOption('2026-12-28');
  await look(page);
  await expect(box.getByRole('checkbox')).toHaveCount(3);
  await expect(box.getByText('Rutinas, programas y metas')).toHaveCount(0);
  await expect(box.getByRole('button', { name: 'Recuperar 1,204 registros' })).toBeEnabled();
  expect(await fits(page)).toBe(true);

  for (const name of [/Entrenos/, /Comida/, /Peso/]) await box.getByRole('checkbox', { name }).uncheck();
  await expect(box.getByRole('button', { name: 'Recuperar 0 registros' })).toBeDisabled();
  await box.getByRole('checkbox', { name: /Entrenos/ }).check();
  await box.getByRole('checkbox', { name: /Comida/ }).check();
  await box.getByRole('button', { name: 'Recuperar 1,203 registros' }).click();
  await expect(box.getByText('Listo: se recuperaron 1,203 registros.')).toBeVisible();
  await expect(box.getByRole('checkbox')).toHaveCount(0);

  const [compared] = server.of('/api/backup/compare');
  const [restored] = server.of('/api/backup/restore');
  expect(restored.search).toBe('?groups=entrenos,comida');
  expect(restored.type).toBe('application/json');
  expect(JSON.parse(restored.body!.toString())).toEqual({ day: '2026-12-28' });
  expect(restored.body).toEqual(compared.body);
});

test('un archivo exportado va comprimido, y uno demasiado grande no se manda', async ({ page }) => {
  const server = await app(page);
  server.days = [];
  await page.reload();
  const box = section(page);
  await expect(box.getByText('Todavía no hay copia.', { exact: false })).toBeVisible();
  await open(page);
  await expect(box.getByRole('button', { name: 'Ver qué falta' })).toBeDisabled();

  const file = Buffer.from(JSON.stringify({ sets: Array.from({ length: 50 }, (_, i) => ({ id: i, nota: 'peso ñ' })) }));
  const input = box.getByLabel('Archivo exportado (.json)');
  await input.setInputFiles({ name: 'export.json', mimeType: 'application/json', buffer: file });
  await look(page);
  await box.getByRole('button', { name: 'Recuperar 1,204 registros' }).click();
  await expect(box.getByText('Listo:', { exact: false })).toBeVisible();
  for (const path of ['/api/backup/compare', '/api/backup/restore']) {
    const [sent] = server.of(path);
    expect(sent.type).toBe('application/gzip');
    expect(gunzipSync(sent.body!).equals(file)).toBe(true);
  }

  // Bytes al azar: comprimidos siguen pasando de 4 MB.
  await input.setInputFiles({
    name: 'enorme.json',
    mimeType: 'application/json',
    buffer: (await import('node:crypto')).randomBytes(5 * 1024 * 1024),
  });
  await look(page);
  await expect(box.getByRole('alert')).toContainText('demasiado grande');
  expect(server.of('/api/backup/compare')).toHaveLength(1);
});

test('nada que falte, y una copia vieja se avisa', async ({ page }) => {
  const server = await app(page);
  server.days = ['2026-12-20'];
  server.groups = GROUPS.map((g) => ({ ...g, missing: 0 }));
  await page.reload();
  const box = section(page);
  await expect(box.getByText('Última copia: el 20 de diciembre. Hace más de una semana.')).toHaveClass(/text-warning/);
  await open(page);
  await look(page);
  await expect(box.getByText('No falta nada: todo lo de esa copia sigue en tu cuenta.')).toBeVisible();
  await expect(box.getByRole('checkbox')).toHaveCount(0);
});

test('dice lo que ya no se puede recuperar', async ({ page }) => {
  const server = await app(page);
  const box = section(page);
  await open(page);
  server.lost = 1;
  await look(page);
  await expect(
    box.getByText('1 registro de esta copia no se puede recuperar porque su ejercicio, alimento o entreno ya no existe.'),
  ).toBeVisible();
  await expect(box.getByRole('button', { name: 'Recuperar 1,204 registros' })).toBeEnabled();

  server.lost = 1500;
  server.groups = GROUPS.map((g) => ({ ...g, missing: 0 }));
  await look(page);
  await expect(box.getByText('No queda nada por recuperar.')).toBeVisible();
  await expect(box.getByText('1,500 registros de esta copia no se pueden recuperar', { exact: false })).toBeVisible();
  await expect(box.getByText('No falta nada', { exact: false })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

for (const left of [false, true]) {
  test(`al borrar la cuenta dice si las copias ${left ? 'se quedaron' : 'se fueron'}`, async ({ page }) => {
    const server = await app(page);
    server.backupsLeft = left;
    const account = page.getByRole('region', { name: 'Cuenta' });
    await account.getByRole('button', { name: 'Borrar mi cuenta' }).click();
    await account.getByRole('checkbox').check();
    await account.getByRole('button', { name: 'Borrar definitivamente' }).click();
    await expect(account.getByRole('status')).toContainText(left ? 'no se pudieron borrar todavía' : 'se cerró en todos');
  });
}

test('los errores se dicen, y lo que quedó a medias se puede repetir', async ({ page }) => {
  const server = await app(page);
  const box = section(page);
  await open(page);
  for (const [status, text] of [
    [401, 'Tu sesión caducó. Vuelve a entrar.'],
    [404, 'Esa copia ya no está.'],
    [400, 'No pude leer ese archivo.'],
  ] as const) {
    server.compare = status;
    await look(page);
    await expect(box.getByRole('alert')).toHaveText(text);
  }
  server.compare = 200;
  await look(page);
  const halfway = 'Se quedó a medias. Vuelve a intentarlo: no se duplica nada.';
  const restore = () => box.getByRole('button', { name: 'Recuperar 1,204 registros' }).click();
  for (const [status, text] of [
    [401, 'Tu sesión caducó. Vuelve a entrar.'],
    [404, 'Esa copia ya no está.'],
    [400, halfway],
    [500, halfway],
  ] as const) {
    server.restore = status;
    await restore();
    await expect(box.getByRole('alert')).toHaveText(text);
  }
  await page.context().setOffline(true);
  // Con setOffline, lo simulado seguiría contestando: se corta también ahí.
  await page.route('**/api/backup/restore*', (route) => route.abort('internetdisconnected'));
  await restore();
  await expect(box.getByRole('alert')).toHaveText(halfway);
  await page.unroute('**/api/backup/restore*');
  await page.context().setOffline(false);
  server.restore = 200;
  await box.getByRole('button', { name: 'Recuperar 1,204 registros' }).click();
  await expect(box.getByText('Listo:', { exact: false })).toBeVisible();
  await expect(box.getByRole('alert')).toHaveCount(0);

  await page.context().setOffline(true);
  await look(page);
  await expect(box.getByRole('alert')).toHaveText('No hay señal. Inténtalo cuando vuelva.');
});

test('al cambiar de copia, lo que conteste la anterior se ignora', async ({ page }) => {
  const server = await app(page);
  let answer = () => {};
  server.comparing = new Promise<void>((resolve) => { answer = resolve; });
  const box = section(page);
  await open(page);
  await look(page);
  await expect(box.getByRole('button', { name: 'Revisando…' })).toBeDisabled();
  await expect.poll(() => server.of('/api/backup/compare').length).toBe(1);
  await box.getByLabel('De dónde recuperar').selectOption('2026-12-30');
  const late = page.waitForResponse('**/api/backup/compare');
  answer();
  await late;
  await expect(box.getByRole('button', { name: 'Ver qué falta' })).toBeEnabled();
  await expect(box.getByRole('checkbox')).toHaveCount(0);

  // La nueva sí cuenta, y cambiar otra vez la quita.
  await look(page);
  await expect(box.getByRole('checkbox')).toHaveCount(3);
  await box.getByLabel('De dónde recuperar').selectOption('2026-12-28');
  await expect(box.getByRole('checkbox')).toHaveCount(0);
});

test('con el respaldo apagado solo se dice eso, sin errores', async ({ page }) => {
  const server = await app(page);
  server.off = true;
  await page.reload();
  const box = section(page);
  await expect(box.getByText('El respaldo todavía no está activado.')).toBeVisible();
  await expect(box.getByText('Recuperar datos')).toHaveCount(0);
  await page.clock.runFor(11_000);
  await expect.poll(() => server.of('/api/backup').length).toBe(1);
  await expect(box.getByRole('alert')).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

test('en /entrar no se copia nada', async ({ page }) => {
  const server = await app(page, '/entrar');
  await expect(page.locator('main')).toBeVisible();
  await page.clock.runFor(11_000);
  expect(server.sent.filter((s) => s.path.startsWith('/api/backup'))).toHaveLength(0);
});

test('con el tope del día, comparar dice cuándo se renueva', async ({ page }) => {
  const server = await app(page);
  server.compare = 429;
  await open(page);
  await look(page);
  await expect(section(page).getByRole('alert')).toContainText('Ya lo hiciste muchas veces hoy. Se renueva a las ');
});
