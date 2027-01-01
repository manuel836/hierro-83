/** Detalles de toda la app: regresar, la IA con interruptor, fechas y números. API simulada. */
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const ID = '22222222-2222-4222-8222-222222222222';

async function mock(page: Page, bodies: Record<string, unknown> = {}) {
  await page.route('**/api/**', (route) => route.fulfill({ json: bodies[new URL(route.request().url()).pathname] ?? {} }));
}

const BACK: [string, string, string][] = [
  ['/ejercicios', 'Volver a Entreno', '/entreno'],
  ['/historial', 'Volver a Entreno', '/entreno'],
  ['/programas', 'Volver a Entreno', '/entreno'],
  ['/entreno/rutinas/nueva', 'Volver a Entreno', '/entreno'],
  [`/entreno/rutinas/${ID}`, 'Volver a Entreno', '/entreno'],
  [`/ejercicios/${ID}`, 'Volver a Ejercicios', '/ejercicios'],
  [`/historial/${ID}`, 'Volver a Historial', '/historial'],
  ['/programas/531', 'Volver a Programas', '/programas'],
  [`/entreno/sesion#${ID}`, 'Volver a Entreno', '/entreno'],
  ['/hoy/agua', 'Volver a Hoy', '/hoy'],
  ['/revision', 'Volver a Hoy', '/hoy'],
  ['/ajustes/coach', 'Volver a Ajustes', '/ajustes'],
  ['/coach', 'Volver a Ajustes', '/ajustes'],
  [`/coach/${ID}`, 'Volver a Mis atletas', '/coach'],
];
test('todas las pantallas de adentro regresan con el mismo botón', async ({ page }) => {
  await page.route('**/api/**', (route) => route.fulfill({ status: 500, json: { error: 'server_error' } }));
  for (const [path, name, to] of BACK) {
    await page.goto(path);
    const back = page.getByRole('main').locator(`[aria-label="${name}"]`);
    await expect(back, path).toHaveCount(1);
    const box = (await back.boundingBox())!;
    expect([path, box.x, box.width, box.height]).toEqual([path, 16, 48, 48]);
    await back.click();
    await expect(page, path).toHaveURL(to);
  }
});

test('regresar de una rutina a medias pregunta antes de tirarla', async ({ page }) => {
  await mock(page);
  await page.goto('/entreno/rutinas/nueva');
  const name = page.getByLabel('Nombre', { exact: true });
  await name.fill('Pierna pesada');
  const back = page.getByRole('button', { name: 'Volver a Entreno' });
  page.once('dialog', (dialog) => void dialog.dismiss());
  await back.click();
  await expect(name).toHaveValue('Pierna pesada');
  page.once('dialog', (dialog) => void dialog.accept());
  await back.click();
  await expect(page).toHaveURL('/entreno');
});

test('la IA se enciende con un interruptor, y solo tras aceptar el aviso', async ({ page }) => {
  const puts: unknown[] = [];
  await mock(page);
  await page.route('**/api/ai', (route) => {
    if (route.request().method() === 'PUT') {
      puts.push(route.request().postDataJSON());
      return route.fulfill({ json: {} });
    }
    return route.fulfill({ json: { available: true, allowed: false, minor: false } });
  });
  await page.goto('/ajustes');
  const on = page.getByRole('switch', { name: 'Usar la IA' });
  await on.click();
  await expect(page.getByRole('heading', { name: 'Antes de usar la IA' })).toBeFocused();
  await expect(on).toHaveAttribute('aria-checked', 'false');
  await on.click();
  await expect(page.getByRole('heading', { name: 'Antes de usar la IA' })).toHaveCount(0);
  expect(puts).toEqual([]);
  await on.click();
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await expect(on).toHaveAttribute('aria-checked', 'true');
  await on.click();
  await expect(on).toHaveAttribute('aria-checked', 'false');
  expect(puts).toEqual([{ allowed: true, notice: expect.any(String) }, { allowed: false }]);
});

test('si se pierde la respuesta, el interruptor dice cómo quedó de verdad', async ({ page }) => {
  const server = { allowed: false, down: false };
  await mock(page);
  await page.route('**/api/ai', (route) => {
    if (server.down) return route.abort('failed');
    if (route.request().method() === 'GET') return route.fulfill({ json: { available: true, allowed: server.allowed, minor: false } });
    server.allowed = (route.request().postDataJSON() as { allowed: boolean }).allowed;
    return route.abort('failed');
  });
  await page.goto('/ajustes');
  const on = page.getByRole('switch', { name: 'Usar la IA' });
  await on.click();
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await expect(on).toBeEnabled();
  await expect(on).toHaveAttribute('aria-checked', 'true');
  // Sin saber cómo quedó no se afirma nada: se ofrece preguntar otra vez.
  server.down = true;
  await on.click();
  const card = page.getByRole('region', { name: 'Ayuda con IA' });
  await expect(card.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await expect(on).toHaveCount(0);
  server.down = false;
  await card.getByRole('button', { name: 'Reintentar' }).click();
  await expect(on).toHaveAttribute('aria-checked', 'true');
});

test('un programa no espera a la revisión si no la lleva, y si tarda se ve igual', async ({ page }) => {
  const program = { id: ID, slug: 'personal', name: 'Mi bloque', weeks: 1, status: 'active', startedOn: '2026-12-28', config: null as object | null };
  const days = [{ id: 'd1', week: 1, day: 1, title: 'Pierna', prescription: [], status: 'pending', sessionId: null }];
  await mock(page);
  await page.route(`**/api/programs/${ID}`, (route) => route.fulfill({ json: { program, days } }));
  await page.route('**/api/review?brief', () => {});
  await page.goto(`/programas/${ID}`);
  await expect(page.getByRole('heading', { name: 'Mi bloque' })).toBeVisible({ timeout: 2_500 });
  program.config = { planner: {}, cycle: 1 };
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mi bloque' })).toBeVisible({ timeout: 9_000 });
  await expect(page.getByText('Los programas son una guía general', { exact: false })).toBeVisible();
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('los miles llevan coma y las fechas de las gráficas, el año completo', async ({ page }) => {
  await mock(page, {
    [`/api/exercises/${ID}`]: {
      exercise: {
        id: ID, name: 'Sentadilla', muscle_groups: [], equipment: [], primary_muscles: [], secondary_muscles: [],
        difficulty: null, description: '', instructions: [], tips: [], imageStartUrl: null, imageEndUrl: null,
      },
      history: { sessions: [], e1rm: [], best: { e1rmKg: 160, weightKg: 120, volumeKg: 3120 } },
    },
    '/api/stats': {
      weeklySets: [], total: null, bodyweightKg: null,
      lifts: { squat: [{ date: '2026-11-26', kg: 143.3 }, { date: '2026-12-30', kg: 160 }], bench: [], deadlift: [] },
    },
    '/api/goals': { today: '2026-12-31', goals: [], now: { squat: null, bench: null, deadlift: null }, bodyweightKg: null, meetOn: null },
  });
  await page.goto(`/ejercicios/${ID}`);
  await expect(page.getByText('Mayor volumen en una sesión: 3,120 kg', { exact: false })).toBeVisible();
  await page.goto('/progreso');
  await expect(page.getByText('+16.7 kg desde el 26 nov 2026')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
