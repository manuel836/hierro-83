/**
 * El fin del descanso se nota: suena un tono con la app abierta y, con el teléfono bloqueado,
 * llega un aviso. Aquí el teléfono y el servicio de avisos son simulados; que el aviso se muestre
 * se prueba con la versión compilada (e2e-live/sin-senal.spec.ts).
 */
import { test, expect, type Page } from '@playwright/test';
import { sessionServer } from './servidor-entreno';

interface Call {
  method: string;
  body: { id: string; seconds: number; body: string; sessionId: string } | null;
}

/** Un teléfono que acepta avisos, y un oído: cuenta los pitidos. */
async function phone(page: Page) {
  const calls: Call[] = [];
  await page.addInitScript(() => {
    let subscription: object | null = null;
    const pushManager = {
      getSubscription: async () => subscription,
      subscribe: async ({ applicationServerKey }: { applicationServerKey: Uint8Array }) => {
        subscription = {
          options: { applicationServerKey: applicationServerKey.buffer },
          toJSON: () => ({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'p', auth: 'a' } }),
          unsubscribe: async () => (subscription = null),
        };
        return subscription;
      },
    };
    const registration = { pushManager, getNotifications: async () => [], active: null };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: Object.assign(new EventTarget(), {
        ready: Promise.resolve(registration),
        register: async () => registration,
      }),
    });
    let permission = 'default';
    Object.defineProperty(window, 'Notification', {
      value: {
        get permission() {
          return permission;
        },
        requestPermission: async () => (permission = 'granted'),
      },
    });
    const beeps: number[] = [];
    Object.assign(window, { beeps });
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      beeps.push(Date.now());
      return start.call(this, when);
    };
  });
  await page.route('**/api/rest-alert', (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ json: { key: 'BAECAw' } });
    calls.push({ method: request.method(), body: request.postDataJSON() });
    return route.fulfill({ status: request.method() === 'POST' ? 202 : 204, body: '' });
  });
  return calls;
}
const beeps = (page: Page) =>
  page.evaluate(() => (window as unknown as { beeps: number[] }).beeps.length);

async function start(page: Page, restS: number) {
  const { exercises } = await sessionServer(page);
  exercises[0].target_rest_s = restS;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('button', { name: 'Guardar serie' }).first()).toBeVisible();
  return exercises;
}
const saveSet = (page: Page) => page.getByRole('button', { name: 'Guardar serie' }).first().click();

test('con la app abierta suena al terminar, y con el tono apagado no', async ({ page }) => {
  await phone(page);
  await start(page, 2);
  await saveSet(page);
  await expect(page.getByText('Descansando')).toBeVisible();
  expect(await beeps(page)).toBe(0);
  await expect(page.getByText('¡Descanso terminado!')).toBeVisible();
  await expect.poll(() => beeps(page)).toBe(3);

  await page.getByRole('button', { name: /^Opciones de descanso/ }).click();
  await page.getByRole('switch', { name: 'Tono al terminar' }).click();
  await saveSet(page);
  await expect(page.getByText('Descansando')).toBeVisible();
  await expect(page.getByText('¡Descanso terminado!')).toBeVisible();
  await page.waitForTimeout(400);
  expect(await beeps(page)).toBe(3);
});

test('se activa con un toque, dice qué sigue y se cancela al saltar', async ({ page }) => {
  const calls = await phone(page);
  await start(page, 240);
  await saveSet(page);
  expect(calls).toEqual([]);

  await page.getByRole('button', { name: /^Opciones de descanso/ }).click();
  const push = page.getByRole('switch', { name: 'Avisarme con el teléfono bloqueado' });
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await push.click();
  await expect(push).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Bloquea el teléfono: en unos segundos te llega uno de prueba.')).toBeVisible();
  // El de prueba y el del descanso que ya corría.
  await expect.poll(() => calls.map(({ method }) => method)).toEqual(['POST', 'POST']);
  const rest = calls.find(({ body }) => body!.seconds > 60)!.body!;
  // Lo mismo que ya aparece escrito para la serie que sigue.
  const next = (name: string) => page.getByLabel(new RegExp(`^${name}, serie 2 de`)).first().inputValue();
  expect(rest.body).toBe(
    `Sigue: Sentadilla trasera con barra, ${await next('Peso en kg')} kg × ${await next('Repeticiones')}`,
  );
  expect(rest.seconds).toBeGreaterThan(200);
  expect(calls.find(({ body }) => body!.seconds === 5)).toBeTruthy();
  // El panel cabe en un teléfono chico.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Tres toques seguidos son un solo cambio: cancela y vuelve a pedir.
  calls.length = 0;
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Añadir 15 segundos' }).click();
  await expect.poll(() => calls.map(({ method }) => method)).toEqual(['DELETE', 'POST']);
  expect(calls[0].body!.id).toBe(rest.id);
  expect(calls[1].body!.seconds).toBeGreaterThan(rest.seconds + 25);

  const { id } = calls[1].body!;
  calls.length = 0;
  await page.getByRole('button', { name: 'Saltar' }).click();
  await expect.poll(() => calls).toMatchObject([{ method: 'DELETE', body: { id } }]);
});

test('con la app a la vista se cancela al final: basta el tono', async ({ page }) => {
  const calls = await phone(page);
  await page.addInitScript(() =>
    localStorage.setItem('h83-descanso-aviso', '{"tone":true,"push":false}'),
  );
  await start(page, 6);
  await saveSet(page);
  await page.getByRole('button', { name: /^Opciones de descanso/ }).click();
  await page.getByRole('switch', { name: 'Avisarme con el teléfono bloqueado' }).click();
  await expect.poll(() => calls.filter(({ method }) => method === 'POST').length).toBe(2);
  await expect(page.getByText('¡Descanso terminado!')).toBeVisible({ timeout: 8000 });
  expect(calls.at(-1)!.method).toBe('DELETE');
  expect(await beeps(page)).toBe(3);
});

test('«−15 s» casi al final también cancela: no llega un aviso a media serie', async ({ page }) => {
  const calls = await phone(page);
  await start(page, 12);
  await saveSet(page);
  await page.getByRole('button', { name: /^Opciones de descanso/ }).click();
  await page.getByRole('switch', { name: 'Avisarme con el teléfono bloqueado' }).click();
  await expect.poll(() => calls.filter(({ method }) => method === 'POST').length).toBe(2);
  const { id } = calls.find(({ body }) => body!.seconds > 5)!.body!;
  await page.getByRole('button', { name: 'Quitar 15 segundos' }).click();
  await expect(page.getByText('¡Descanso terminado!')).toBeVisible();
  await expect.poll(() => calls.at(-1)).toMatchObject({ method: 'DELETE', body: { id } });
});

test('guardar una serie que no lleva descanso acaba el que corría', async ({ page }) => {
  await phone(page);
  const exercises = await start(page, 240);
  await saveSet(page);
  await expect(page.getByText('Descansando')).toBeVisible();
  exercises[0].target_rest_s = 0;
  await page.reload();
  await expect(page.getByText('Descansando')).toBeVisible();
  await saveSet(page);
  await expect(page.getByText('Descansando')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Descanso', exact: true })).toBeVisible();
});

test('si el teléfono retira el permiso, lo dice en vez de seguir «Activado»', async ({ page }) => {
  await phone(page);
  await page.addInitScript(() =>
    localStorage.setItem('h83-descanso-aviso', '{"tone":true,"push":true}'),
  );
  await page.route('**/api/me', (route) => route.fulfill({ status: 401, json: {} }));
  await page.goto('/ajustes');
  const push = page.getByRole('switch', { name: 'Avisarme con el teléfono bloqueado' });
  await expect(page.getByText('Tu teléfono lo apagó. Tócalo para activarlo otra vez.')).toBeVisible();
  await expect(push).toHaveAttribute('aria-checked', 'false');
  await push.click();
  await expect(push).toHaveAttribute('aria-checked', 'true');
});
