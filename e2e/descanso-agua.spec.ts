/** Sueño y agua, con la API simulada: se anotan en Hoy con uno o dos toques y pesan en el entreno. */
import { expect, test, type Page } from '@playwright/test';
import { addDays } from '../lib/stats/calendar';
import type { Rest } from '../lib/wellbeing/rest';
import { EXERCISES, sessionServer, SQUAT_ID } from './servidor-entreno';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
/** Cuatro noches de 7 h: lo normal en la persona. */
const USUAL = [4, 3, 2, 1].map((ago) => ({ logDate: addDays(TODAY, -ago), sleepHours: 7 }));

async function restServer(page: Page, { night = null as number | null, ml = 0 } = {}) {
  const box = {
    nights: [...USUAL, ...(night === null ? [] : [{ logDate: TODAY, sleepHours: night }])],
    ml,
    works: true,
    /** Lo que tarda en contestar /api/rest. */
    late: 0,
    /** Cada total que se mandó. */
    puts: [] as number[],
  };
  const failed = { status: 500, json: { error: 'server_error' } };
  await page.route('**/api/rest', async (route) => {
    const rest: Rest = { nights: box.nights, water: { days: [{ logDate: TODAY, ml: box.ml }, { logDate: addDays(TODAY, -1), ml: 500 }], goalMl: 3000 } };
    if (box.late) await new Promise((done) => setTimeout(done, box.late));
    return box.works ? route.fulfill({ json: { rest } }) : route.abort('failed');
  });
  await page.route(/\/api\/sleep/, (route) => {
    if (!box.works) return route.fulfill(failed);
    const others = box.nights.filter(({ logDate }) => logDate !== TODAY);
    if (route.request().method() === 'DELETE') {
      box.nights = others;
      return route.fulfill({ json: {} });
    }
    const log = route.request().postDataJSON() as { logDate: string; sleepHours: number };
    box.nights = [...others, log];
    return route.fulfill({ json: { log } });
  });
  await page.route('**/api/water', (route) => {
    const sent = route.request().postDataJSON() as { logDate: string; ml: number };
    box.puts.push(sent.ml);
    if (!box.works) return route.fulfill(failed);
    box.ml = sent.ml;
    return route.fulfill({ json: sent });
  });
  return box;
}

async function hoy(page: Page) {
  const program = {
    id: 'p1', name: 'Fuerza', weeks: 8, config: null, nextOn: null,
    nextDay: { id: 'd1', week: 1, title: 'Día A', prescription: [{ name: 'Sentadilla' }] },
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
  await page.route('**/api/sessions/ready', (route) => route.fulfill({ json: { ready: { drafts: [], previous: {}, coachNote: null } } }));
  await page.goto('/hoy');
}

const card = (page: Page) => page.getByRole('region', { name: 'Sueño y agua' });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const BAD =
  'Mala noche: hoy no te sugiero subir de peso, y si el de tu programa se siente pesado, baja un poco. También es normal tener más hambre.';
const BEFORE = 'Llevas poca agua. Si hoy entrenas, toma medio litro una o dos horas antes.';
const LIMITED = 'Si tu médico te limitó los líquidos, sigue su indicación.';
const UNSAVED = 'No se guardó. Revisa tu conexión.';

test('anotar, corregir y borrar el sueño', async ({ page }) => {
  const server = await restServer(page);
  await hoy(page);
  const rest = card(page);
  await expect(rest.getByRole('heading', { name: '¿Cuánto dormiste?' })).toBeVisible();
  const hours = rest.getByRole('status').filter({ hasText: /^\d+\s*h/ });
  await expect(hours).toHaveText('7 h');
  const less = rest.getByRole('button', { name: 'Media hora menos' });
  expect((await less.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  for (let i = 0; i < 3; i++) await less.click();
  await expect(hours).toHaveText('5 h 30 min');

  // Si no se pudo guardar, lo elegido sigue ahí.
  server.works = false;
  await rest.getByRole('button', { name: 'Guardar' }).click();
  await expect(rest.getByRole('alert')).toHaveText(UNSAVED);
  await expect(hours).toHaveText('5 h 30 min');
  server.works = true;
  await rest.getByRole('button', { name: 'Guardar' }).click();
  await expect(rest.getByRole('heading', { name: 'Dormiste 5 h 30 min' })).toBeVisible();
  await expect(rest.getByText(BAD)).toBeVisible();

  await rest.getByRole('button', { name: 'Corregir' }).click();
  for (let i = 0; i < 3; i++) await rest.getByRole('button', { name: 'Media hora más' }).click();
  await rest.getByRole('button', { name: 'Guardar' }).click();
  await expect(rest.getByRole('heading', { name: 'Dormiste 7 h' })).toBeVisible();
  await expect(rest.getByText(/Mala noche/)).toHaveCount(0);

  await rest.getByRole('button', { name: 'Corregir' }).click();
  page.once('dialog', (dialog) => void dialog.accept());
  await rest.getByRole('button', { name: 'Borrar' }).click();
  await expect(rest.getByRole('heading', { name: '¿Cuánto dormiste?' })).toBeVisible();
  expect(server.nights).toHaveLength(USUAL.length);
  expect(await fits(page)).toBe(true);
});

test('tres toques seguidos de agua mandan un solo total', async ({ page }) => {
  const server = await restServer(page);
  await hoy(page);
  const rest = card(page);
  await expect(rest.getByText(BEFORE)).toBeVisible();
  await expect(rest.getByText(LIMITED)).toBeVisible();
  await rest.getByRole('button', { name: '+250 ml' }).click();
  await rest.getByRole('button', { name: '+500 ml' }).click();
  await rest.getByRole('button', { name: '+500 ml' }).click();
  await expect(rest.getByText('1.25 de 3 L')).toBeVisible();
  await expect(rest.getByRole('progressbar', { name: 'Agua de hoy' })).toHaveAttribute('aria-valuenow', '1250');
  await expect.poll(() => server.puts).toEqual([1250]);
  await rest.getByRole('button', { name: '+250 ml' }).click();
  await expect.poll(() => server.puts).toEqual([1250, 1500]);
  // Con la mitad ya no se le recuerda.
  await expect(rest.getByText(BEFORE)).toHaveCount(0);
  await expect(rest.getByText(LIMITED)).toHaveCount(0);
  expect(await fits(page)).toBe(true);

  // Quitar lo que se sumó de más está en la página del agua, con el mismo total.
  await rest.getByRole('link', { name: /^Agua 1\.5 de 3 L/ }).click();
  const day = page.getByRole('region', { name: 'Lo que llevas hoy' });
  await expect(day.getByText('1.5 L', { exact: true })).toBeVisible();
  await expect(day.getByText('Si tu médico te limitó los líquidos, sigue su indicación.', { exact: false })).toBeVisible();
  await day.getByRole('button', { name: 'Quitar 250 ml' }).click();
  await expect.poll(() => server.puts).toEqual([1250, 1500, 1250]);
  expect(await fits(page)).toBe(true);
  for (let i = 0; i < 5; i++) await day.getByRole('button', { name: 'Quitar 250 ml' }).click();
  await expect(day.getByText('0 L', { exact: true })).toBeVisible();
  await expect(day.getByRole('button', { name: 'Quitar 250 ml' })).toBeDisabled();
  // Se va antes de que se cumpla la espera: no se pierde.
  await page.getByRole('link', { name: 'Volver a Hoy' }).click();
  await expect(card(page).getByText('0 de 3 L')).toBeVisible();
  await expect.poll(() => server.ml).toBe(0);
});

test('lo pendiente se manda al esconderse la app, sin esperar', async ({ page }) => {
  const server = await restServer(page);
  // El reloj detenido: la espera entre toques nunca se cumple sola.
  await page.clock.install();
  await hoy(page);
  await page.clock.pauseAt(Date.now() + 5_000);
  await card(page).getByRole('button', { name: '+250 ml' }).click();
  expect(server.puts).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(() => server.puts).toEqual([250]);
});

test('si el agua no se guarda, se queda y se reintenta', async ({ page }) => {
  const server = await restServer(page);
  await hoy(page);
  const rest = card(page);
  await expect(rest.getByText('0 de 3 L')).toBeVisible();
  server.works = false;
  await rest.getByRole('button', { name: '+500 ml' }).click();
  await expect(rest.getByRole('alert')).toHaveText(UNSAVED);
  await expect(rest.getByText('0.5 de 3 L')).toBeVisible();
  server.works = true;
  await rest.getByRole('button', { name: 'Reintentar' }).click();
  await expect(rest.getByRole('alert')).toHaveCount(0);
  expect(server.puts).toEqual([500, 500]);
});

test('sin señal se ve la copia, y si no hay, Hoy sigue completo', async ({ page }) => {
  const server = await restServer(page, { night: 8, ml: 750 });
  server.works = false;
  await hoy(page);
  await expect(page.getByText('No se pudo cargar tu sueño y tu agua.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Empezar entreno' })).toBeVisible();
  server.works = true;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(card(page).getByText('0.75 de 3 L')).toBeVisible();

  server.works = false;
  await page.reload();
  await expect(card(page).getByRole('heading', { name: 'Dormiste 8 h' })).toBeVisible();
  await expect(card(page).getByText('0.75 de 3 L')).toBeVisible();
  // Sumar sobre la copia borraría lo anotado después de ella.
  await expect(card(page).getByRole('button', { name: '+250 ml' })).toBeDisabled();
  await expect(card(page).getByText('Sin conexión. Podrás sumar agua cuando vuelva.')).toBeVisible();
  server.works = true;
  server.ml = 1000;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(card(page).getByText('1 de 3 L')).toBeVisible();
  await card(page).getByRole('button', { name: '+250 ml' }).click();
  await expect.poll(() => server.puts).toEqual([1250]);
});

test('en la página del agua, si no carga, se reintenta', async ({ page }) => {
  const server = await restServer(page, { ml: 500 });
  await page.route('**/api/water/goal', (route) =>
    route.fulfill({ json: { answers: null, plan: null, weightKg: 80, goal: { source: 'general', baseMl: 2750, trainingMl: 500 } } }),
  );
  server.works = false;
  await page.goto('/hoy/agua');
  await expect(page.getByText('No se pudo cargar el agua de hoy.')).toBeVisible();
  server.works = true;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await page.getByRole('button', { name: 'Quitar 250 ml' }).click();
  await expect.poll(() => server.puts).toEqual([250]);
});

test('lo que se anotó en otro aparato no se pisa', async ({ page }) => {
  const server = await restServer(page);
  await hoy(page);
  await card(page).getByRole('button', { name: '+500 ml' }).click();
  await expect.poll(() => server.puts).toEqual([500]);
  await page.waitForTimeout(300);
  server.ml = 1000;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(card(page).getByText('1 de 3 L')).toBeVisible();
  await card(page).getByRole('button', { name: '+250 ml' }).click();
  await expect.poll(() => server.puts).toEqual([500, 1250]);
});

test('al volver la señal se manda solo lo que faltó', async ({ page }) => {
  const server = await restServer(page);
  await hoy(page);
  await expect(card(page).getByText('0 de 3 L')).toBeVisible();
  server.works = false;
  await card(page).getByRole('button', { name: '+500 ml' }).click();
  await expect(card(page).getByRole('alert')).toHaveText(UNSAVED);
  server.works = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(card(page).getByRole('alert')).toHaveCount(0);
  await expect.poll(() => server.ml).toBe(500);
});

test('una noche que llega tarde no cambia el peso de la serie', async ({ page }) => {
  const server = await restServer(page, { night: 4 });
  server.late = 7_000;
  await sessionServer(page, { [SQUAT_ID]: [{ weightKg: 100, reps: 6, rir: 2, side: 'both', setType: 'normal' }] });
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Empezar' }).click();
  const weight = page.getByLabel(`Peso en kg, serie 1 de ${EXERCISES[0].exercise_name}`, { exact: true });
  await expect(weight).toHaveValue('105');
  await page.waitForResponse('**/api/rest');
  await page.waitForTimeout(300);
  await expect(weight).toHaveValue('105');
});

test('una noche normal no dice nada', async ({ page }) => {
  await restServer(page, { night: 6.5, ml: 2000 });
  await hoy(page);
  await expect(card(page).getByRole('heading', { name: 'Dormiste 6 h 30 min' })).toBeVisible();
  await expect(card(page).getByText(/Mala noche|poca agua/)).toHaveCount(0);
});

for (const [night, kg] of [[4, '100'], [8, '105']] as const) {
  test(`en el entreno, con ${night} h de sueño lo sugerido es ${kg} kg`, async ({ page }) => {
    await restServer(page, { night });
    // La vez anterior llegó al tope del rango: hoy tocaría subir.
    await sessionServer(page, { [SQUAT_ID]: [{ weightKg: 100, reps: 6, rir: 2, side: 'both', setType: 'normal' }] });
    await page.goto('/entreno');
    await page.getByRole('button', { name: 'Empezar' }).click();
    const weight = page.getByLabel(`Peso en kg, serie 1 de ${EXERCISES[0].exercise_name}`, { exact: true });
    await expect(weight).toHaveValue(kg);
    await expect(page.getByText(/dorm|noche/i)).toHaveCount(night === 4 ? 1 : 0);
    expect(await fits(page)).toBe(true);
  });
}
