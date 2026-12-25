/**
 * Un entreno completo sin red, contra la base real y la versión compilada (`next dev` no registra
 * el service worker): abrir la app, empezar, registrar, corregir, cerrar, volver, terminar. Al
 * regresar la señal, la base queda con lo que se hizo, una sola vez.
 */
import { expect, test, type Page } from '@playwright/test';
import type { Ready } from '../lib/sessions/contract';
import type { SessionDetail } from '../lib/sessions/store';
import { newAccount, openedSession, uploaded } from './cuenta';

const PHONE = { viewport: { width: 390, height: 844 } };
const save = (page: Page) => page.getByRole('button', { name: 'Guardar serie' }).first();
const badge = (page: Page) => page.getByRole('banner').getByRole('status');

/** Lo que la app deja listo al abrirla con señal, sin pasar por Hoy ni por Entreno. */
async function prepared(page: Page) {
  await page.goto('/ajustes');
  const compiled = await page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()));
  test.skip(!compiled, 'solo con la versión compilada');
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const pages = await Promise.all(
            ['/hoy', '/entreno', '/entreno/sesion'].map((url) => caches.match(url)),
          );
          const data = ['h83-listos', 'h83-copia:/api/today', 'h83-copia:/api/programs', 'h83-copia:/api/templates'];
          return pages.every(Boolean) && data.every((key) => localStorage.getItem(key) !== null);
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function log(page: Page, n: number, kg: string, reps: string) {
  const field = (name: string) => page.getByLabel(new RegExp(`^${name}, serie ${n} de`)).first();
  await field('Peso en kg').fill(kg);
  await field('Repeticiones').fill(reps);
  await expect(save(page)).toBeEnabled();
  await save(page).click();
  await expect(page.getByRole('button', { name: `serie ${n} de`, exact: false }).first()).toBeVisible();
}

test('sin señal: de abrir la app a terminar, y sube todo una vez', async ({ browser }) => {
  const { page: first } = await newAccount(browser, PHONE);
  const context = first.context();
  const api = first.request;
  await prepared(first);
  await first.close();

  // La app se abre ya sin red.
  await context.setOffline(true);
  let page = await context.newPage();
  await page.goto('/hoy');
  await expect(page.getByText('Sin señal. Esto es lo último que se guardó en tu teléfono.')).toBeVisible();
  // Una pantalla que nunca se abrió no deja a la persona sin salida.
  await page.getByRole('link', { name: 'Progreso', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sin señal' })).toBeVisible();
  await page.getByRole('link', { name: 'Ir a Entreno' }).click();
  await page
    .getByRole('article')
    .filter({ hasText: 'Día A — Sentadilla' })
    .getByRole('button', { name: 'Empezar' })
    .click();
  const id = await openedSession(page);
  await log(page, 1, '100', '5');
  await expect(page.getByText('Descansando')).toBeVisible();
  await log(page, 2, '105', '4');
  await page.getByRole('button', { name: /^Editar serie 1 de/ }).click();
  await page.getByLabel('Peso (kg)', { exact: true }).fill('102.5');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Serie 1: 102.5 kg × 5')).toBeVisible();

  // iOS cierra la app a medio descanso: al abrirla se ofrece continuar, y todo sigue.
  await page.close();
  page = await context.newPage();
  await page.goto('/hoy');
  await page.getByRole('link', { name: 'Continuar entreno' }).click();
  expect(await openedSession(page)).toBe(id);
  await expect(page.getByText('Serie 1: 102.5 kg × 5')).toBeVisible();
  await expect(page.getByText('Descansando')).toBeVisible();
  page.on('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: /^Editar serie 2 de/ }).click();
  await page.getByRole('button', { name: /^Borrar serie 2 de/ }).click();
  await expect(page.getByText('Serie 2: 105 kg × 4')).toHaveCount(0);

  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText(/1 serie · 512.5 kg de volumen/)).toBeVisible();
  await page.getByRole('button', { name: 'En su punto' }).click();
  await page.getByRole('button', { name: 'Buena' }).click();
  await page.getByRole('button', { name: 'No', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar respuestas' }).click();
  await expect(page.getByText('Respuestas guardadas')).toBeVisible();
  await expect(page.getByText('Guardado en tu teléfono. Se sube cuando vuelva la señal.')).toBeVisible();

  await context.setOffline(false);
  await uploaded(page);
  await expect(badge(page)).toHaveText('En línea');
  const { session } = (await (await api.get(`/api/sessions/${id}`)).json()) as { session: SessionDetail };
  expect(session).toMatchObject({
    status: 'completed',
    template: { name: 'Día A — Sentadilla' },
    sets: [{ weight_kg: 102.5, reps: 5, is_pr: true }],
  });
  expect(session.sets).toHaveLength(1);
  expect(session.exercises.length).toBeGreaterThan(1);
  const { sessions } = await (await api.get('/api/history')).json();
  expect(sessions).toHaveLength(1);
  // Ya arriba, no queda nada por subir y lo de hoy es «la última vez».
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('h83-entrenos')))
    .toMatch(/^(null|\{\})$/);
  const { ready } = (await (await api.get('/api/sessions/ready')).json()) as { ready: Ready };
  expect(Object.values(ready.previous)).toContainEqual([
    expect.objectContaining({ weightKg: 102.5, reps: 5 }),
  ]);
});

test('un día del programa empezado sin señal queda hecho, aunque hubiera otro entreno abierto', async ({
  browser,
}) => {
  const { page } = await newAccount(browser, PHONE);
  const context = page.context();
  const api = page.request;
  const { catalog } = await (await api.get('/api/programs')).json();
  const created = await api.post('/api/programs', {
    data: {
      slug: catalog[0].slug,
      maxes: { squat: 160, 'bench-press': 120, deadlift: 170, ohp: 70 },
      startedOn: '2026-12-21',
    },
  });
  test.skip(!created.ok(), 'falta npm run db:exercises');
  const { active } = await (await api.get('/api/programs')).json();
  await prepared(page);
  // Recién creado: al pasar por Entreno queda guardado, aunque se acabe de preparar lo demás.
  await page.goto('/entreno');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('h83-listos')))
    .toContain(active.nextDay.id);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Empezar entreno del programa' }).click();
  const id = await openedSession(page);
  await expect(page.getByRole('heading', { level: 1, name: active.nextDay.title })).toBeVisible();
  await expect(page.getByText(/^Programa: /).first()).toBeVisible();
  // La primera serie ya viene con el peso del programa.
  await save(page).click();
  await expect(page.getByText(/^Serie 1: /)).toBeVisible();

  // Mientras tanto, en otro aparato quedó uno abierto.
  const { template } = await (
    await api.post('/api/templates', { data: { name: 'En otro lado', folder: '', exercises: [] } })
  ).json();
  const other = await api.post('/api/sessions', {
    data: { templateId: template.id, clientId: crypto.randomUUID() },
  });
  expect(other.status(), await other.text()).toBe(201);
  await context.setOffline(false);
  await expect(page.getByText(/Tienes otro entreno abierto en tu cuenta/)).toBeVisible();
  await expect(page.getByText(/^Serie 1: /)).toBeVisible();

  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText('Resumen de sesión')).toBeVisible();
  await expect
    .poll(async () => (await (await api.get('/api/programs')).json()).active.doneDays)
    .toBe(1);
  // El día queda hecho un instante antes que sus series.
  await uploaded(page);
  const { session } = (await (await api.get(`/api/sessions/${id}`)).json()) as { session: SessionDetail };
  expect(session).toMatchObject({ status: 'completed', program_day_id: active.nextDay.id });
  expect(session.sets).toHaveLength(1);
  // El otro sigue abierto, intacto.
  const { today } = await (await api.get('/api/today')).json();
  expect(today.openSession.id).toBe((await other.json()).session.id);
});

test('terminado sin señal, ese día no se ofrece otra vez, ni al subir ni si la señal se va de nuevo', async ({
  browser,
}) => {
  const { page } = await newAccount(browser, PHONE);
  const context = page.context();
  const api = page.request;
  const { catalog } = await (await api.get('/api/programs')).json();
  const created = await api.post('/api/programs', {
    data: {
      slug: catalog[0].slug,
      maxes: { squat: 160, 'bench-press': 120, deadlift: 170, ohp: 70 },
      startedOn: '2026-12-21',
    },
  });
  test.skip(!created.ok(), 'falta npm run db:exercises');
  const first = (await (await api.get('/api/programs')).json()).active.nextDay;
  await prepared(page);
  await page.goto('/hoy');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('h83-listos')))
    .toContain(first.id);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Empezar entreno' }).click();
  await openedSession(page);
  await save(page).click();
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText('Resumen de sesión')).toBeVisible();
  await page.getByRole('link', { name: 'Volver a Entreno' }).click();
  const program = page.getByLabel(/^Programa activo/);
  await expect(program.getByRole('heading')).toHaveText(`Terminaste: ${first.title}`);
  await expect(program.getByRole('button')).toHaveCount(0);
  await page.getByRole('link', { name: 'Hoy', exact: true }).click();
  const today = page.getByLabel('Entreno de hoy');
  await expect(today.getByRole('heading')).toHaveText(`Terminaste ${first.title}`);
  await expect(page.getByText('1 entreno esta semana')).toBeVisible();

  // Con Hoy abierta vuelve la señal: sin tocar nada aparece el que sigue.
  await context.setOffline(false);
  await expect(today.getByRole('button', { name: 'Empezar entreno' })).toBeVisible({ timeout: 15_000 });
  const second = (await (await api.get('/api/programs')).json()).active.nextDay;
  expect(second.id).not.toBe(first.id);
  await expect(today.getByRole('heading')).toContainText(second.title);
  await expect(page.getByText('1 entreno esta semana')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('h83-listos')))
    .toContain(second.id);

  // Y se puede empezar aunque la señal se vaya otra vez.
  await context.setOffline(true);
  await page.goto('/hoy');
  await expect(today.getByRole('heading')).toContainText(second.title);
  await today.getByRole('button', { name: 'Empezar entreno' }).click();
  await openedSession(page);
  await expect(page.getByRole('heading', { level: 1, name: second.title })).toBeVisible();
});

test('el aviso del descanso se muestra y lleva al entreno', async ({ browser }) => {
  const { page } = await newAccount(browser, PHONE);
  await prepared(page);
  const context = page.context();
  await context.grantPermissions(['notifications']);
  const cdp = await context.newCDPSession(page);
  const found = new Promise<string>((resolve) =>
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId);
    }),
  );
  await cdp.send('ServiceWorker.enable');
  const registrationId = await found;
  const origin = new URL(page.url()).origin;
  const shown = () =>
    page.evaluate(async () => {
      const worker = await navigator.serviceWorker.ready;
      return (await worker.getNotifications()).map(({ title, body, tag, data }) => ({ title, body, tag, data }));
    });
  const push = (data: string) =>
    cdp.send('ServiceWorker.deliverPushMessage', { origin, registrationId, data });

  const navigate = `${origin}/entreno/sesion#1`;
  await push(
    JSON.stringify({
      web_push: 8030,
      notification: { title: 'Descanso terminado', body: 'Sigue: Sentadilla, 140 kg × 5', navigate, tag: 'descanso' },
    }),
  );
  await expect
    .poll(shown)
    .toEqual([
      { title: 'Descanso terminado', body: 'Sigue: Sentadilla, 140 kg × 5', tag: 'descanso', data: { navigate } },
    ]);
  // Algo que no se entiende también se muestra, o iOS retira el permiso; y reemplaza al anterior.
  await push('no es JSON');
  await expect.poll(shown).toMatchObject([{ title: 'Descanso terminado', body: 'Vuelve a tu entreno.' }]);
});
