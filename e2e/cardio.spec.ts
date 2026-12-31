/** Cardio, con la API simulada: se anota en Hoy o en Entreno, se corrige en Historial y pesa en la revisión. */
import { expect, test, type Page } from '@playwright/test';
import type { CardioLog } from '../lib/cardio/cardio';
import { addDays } from '../lib/stats/calendar';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const LEGS = 'Hoy te toca pierna: haz el cardio 3 horas aparte si puedes.';
const WAITING = 'Guardado en tu teléfono. Se sube cuando haya señal.';

const before: CardioLog = {
  id: '11111111-1111-4111-8111-111111111111', day: addDays(TODAY, -1), kind: 'bici', minutes: 45, effort: 'hard', km: 12, at: '2026-12-01T18:00:00.000Z',
};

async function server(page: Page, { logs = [] as CardioLog[], slug = 'barbell-bench-press', review = {} } = {}) {
  const box = { logs, down: false, posts: [] as CardioLog[], deleted: [] as string[] };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/cardio**', (route) => {
    if (box.down) return route.abort('failed');
    const request = route.request();
    if (request.method() === 'POST') {
      const log = request.postDataJSON() as CardioLog;
      box.posts.push(log);
      box.logs = [log, ...box.logs.filter(({ id }) => id !== log.id)];
    }
    if (request.method() === 'DELETE') {
      const id = request.url().split('/').pop()!;
      box.deleted.push(id);
      box.logs = box.logs.filter((one) => one.id !== id);
    }
    return route.fulfill({ json: { logs: box.logs } });
  });
  const program = {
    id: 'p1', name: 'Fuerza', weeks: 8, config: null, nextOn: null,
    nextDay: { id: 'd1', week: 1, title: 'Día A', prescription: [{ name: 'Principal', slug }] },
  };
  await page.route('**/api/today', (route) =>
    route.fulfill({
      json: {
        today: {
          date: TODAY, name: '', openSession: null, program, weekReview: { status: 'none', areas: [] }, silent: false, goals: [],
          week: [{ date: TODAY, trained: false }], streakWeeks: 0, weight: null,
          nutrition: {
            totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2600, proteinG: 200, carbsG: 250, fatG: 80 }, status: 'empty',
          },
        },
      },
    }),
  );
  await page.route('**/api/history**', (route) => route.fulfill({ json: { sessions: [], streakWeeks: 0 } }));
  await page.route('**/api/review**', (route) => route.fulfill({ json: { review } }));
  return box;
}

const card = (page: Page) => page.getByRole('region', { name: 'Cardio' });
const sheet = (page: Page) => page.getByRole('dialog');
const save = (page: Page) => sheet(page).getByRole('button', { name: 'Guardar' }).click();
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('lo de la última vez se anota con un toque', async ({ page }) => {
  const box = await server(page, { logs: [before] });
  await page.goto('/hoy');
  await card(page).getByRole('button', { name: 'Anotar cardio' }).click();
  await expect(sheet(page).getByRole('radio', { name: 'Bici' })).toBeChecked();
  await expect(sheet(page).getByLabel('Distancia en km (opcional)')).toHaveValue('');
  await save(page);
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(() => box.posts).toEqual([
    { id: expect.any(String), day: TODAY, kind: 'bici', minutes: 45, effort: 'hard', km: null, at: expect.any(String) },
  ]);
  await expect(card(page).getByRole('list', { name: 'Cardio de hoy' }).getByRole('listitem')).toHaveCount(1);
});

test('anotar completo, con errores junto a su campo y sin salirse a 320 px', async ({ page }) => {
  const box = await server(page);
  await page.goto('/hoy');
  const open = card(page).getByRole('button', { name: 'Anotar cardio' });
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(card(page).getByRole('progressbar')).toHaveCount(0);
  await open.click();
  await expect(sheet(page).getByRole('radio', { name: 'Caminar' })).toBeChecked();
  await expect(sheet(page).getByRole('radio', { name: /^Medio/ })).toBeChecked();
  const minutes = sheet(page).getByLabel('Minutos', { exact: true });
  await expect(minutes).toHaveValue('30');
  await minutes.fill('');
  await save(page);
  await expect(sheet(page).getByRole('alert')).toHaveText('Escribe los minutos, de 1 a 600.');
  expect(box.posts).toEqual([]);

  await minutes.fill('30');
  await sheet(page).getByRole('button', { name: '5 minutos más' }).click();
  await sheet(page).getByText('Correr').click();
  await sheet(page).getByText('Fuerte', { exact: true }).click();
  await sheet(page).getByLabel('Distancia en km (opcional)').fill('5,2');
  expect(await fits(page)).toBe(true);
  await save(page);
  await expect.poll(() => box.posts).toMatchObject([{ kind: 'correr', minutes: 35, effort: 'hard', km: 5.2 }]);
  await expect(card(page).getByText('35 min esta semana')).toBeVisible();
  await expect(card(page).getByRole('progressbar', { name: 'Cardio de la semana' })).toHaveAttribute('aria-valuenow', '70');
  await expect(card(page).getByText('Cuentan 70 de 150 min. Lo fuerte vale doble y lo suave no suma aquí.')).toBeVisible();
  expect(await fits(page)).toBe(true);
});

test('sin señal queda guardado y sube al volver', async ({ page }) => {
  const box = await server(page);
  box.down = true;
  await page.goto('/hoy');
  await card(page).getByRole('button', { name: 'Anotar cardio' }).click();
  await save(page);
  await expect(card(page).getByText(WAITING)).toBeVisible();
  await expect(card(page).getByText('30 min esta semana')).toBeVisible();
  box.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(card(page).getByText(WAITING)).toHaveCount(0);
  await expect.poll(() => box.logs).toHaveLength(1);
});

test('en Entreno se anota y lo confirma', async ({ page }) => {
  const box = await server(page);
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Anotar cardio' }).click();
  await save(page);
  await expect(page.getByRole('status').filter({ hasText: 'Cardio anotado.' })).toBeVisible();
  await expect.poll(() => box.posts).toHaveLength(1);
  expect(await fits(page)).toBe(true);
});

test('en Historial se ve en la lista y el calendario, se corrige y se borra', async ({ page }) => {
  const box = await server(page, { logs: [{ ...before, day: TODAY }] });
  await page.goto('/historial');
  const row = page.getByRole('button', { name: /Bici/ });
  await expect(row).toContainText('45 min · Fuerte · 12 km');
  await expect(page.getByRole('button', { name: /sin entreno, con cardio$/ })).toHaveCount(1);
  await expect(page.getByText(/los que tienen un punto, cardio/)).toBeVisible();
  // No es un entreno.
  await expect(page.locator('dt:has-text("Entrenos del mes") + dd')).toHaveText('0');
  await expect(page.getByText('Sin entrenos este mes')).toHaveCount(0);

  await row.click();
  await expect(sheet(page).getByRole('heading', { name: 'Corregir cardio' })).toBeVisible();
  await sheet(page).getByLabel('Minutos', { exact: true }).fill('50');
  await save(page);
  await expect(row).toContainText('50 min');
  await expect.poll(() => box.posts).toMatchObject([{ id: before.id, minutes: 50, km: 12 }]);

  await row.click();
  page.once('dialog', (dialog) => void dialog.accept());
  await sheet(page).getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText('Sin entrenos este mes')).toBeVisible();
  await expect.poll(() => box.deleted).toEqual([before.id]);
  expect(await fits(page)).toBe(true);
});

test('sin poder cargar el historial, el cardio del teléfono sigue ahí', async ({ page }) => {
  await server(page, { logs: [{ ...before, day: TODAY }] });
  await page.route('**/api/history**', (route) => route.abort('failed'));
  await page.goto('/historial');
  await expect(page.getByText('No se pudo cargar el historial.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Bici/ })).toBeVisible();
});

test('el día de pierna sugiere separarlo', async ({ page }) => {
  await server(page, { logs: [before], slug: 'barbell-back-squat' });
  await page.goto('/hoy');
  await expect(card(page).getByText(LEGS)).toBeVisible();
  await card(page).getByRole('button', { name: 'Anotar cardio' }).click();
  await expect(sheet(page).getByRole('link', { name: 'Ver el estudio' })).toHaveAttribute(
    'href',
    'https://doi.org/10.1007/s40279-021-01426-9',
  );
});

test('en la revisión propone actualizar el plan, y «Dejarlo así» se recuerda', async ({ page }) => {
  await server(page, {
    review: {
      status: 'done', areas: ['nutrition'], training: null, nutrition: { id: 'n1', week: 1, accepted: [], seen: '' },
      ask: [], reported: [], facts: [], suggestions: [], periods: false, silent: false,
      next: { routine: false, date: null }, cardio: { hours: 6.25, level: 'high', more: true, planId: 'n1' },
    },
  });
  await page.goto('/revision');
  const note = page.getByRole('region', { name: 'Tu cardio cambió' });
  await expect(note).toContainText('unas 6.3 horas por semana, sin caminatas');
  await expect(note.getByRole('link', { name: 'Actualizar mi plan' })).toHaveAttribute('href', '/nutricion/plan?rehacer=1');
  expect(await fits(page)).toBe(true);
  await note.getByRole('button', { name: 'Dejarlo así' }).click();
  await expect(note).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Semana revisada' })).toBeVisible();
  await expect(note).toHaveCount(0);
});
