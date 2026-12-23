/**
 * Recorrido real: entrar por correo, entrenar, comer, pesarse,
 * subir una foto y salir. Usa Supabase local y su buzón de prueba
 * (Mailpit); crea cuentas nuevas en cada corrida.
 */
import { randomUUID } from 'node:crypto';
import {
  expect,
  test,
  type APIResponse,
  type Browser,
  type Page,
} from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';

async function signIn(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('button', { name: 'Enviarme el enlace' }).click();
  await expect(page.getByText('Revisa tu correo')).toBeVisible();
  let link = '';
  await expect(async () => {
    const found = (await (
      await fetch(`${MAILPIT}/api/v1/search?query=to:${email}`)
    ).json()) as { messages: { ID: string }[] };
    expect(found.messages.length).toBeGreaterThan(0);
    const mail = (await (
      await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`)
    ).json()) as { HTML: string };
    link = /href="([^"]+verify[^"]+)"/.exec(mail.HTML)![1];
  }).toPass({ timeout: 15_000 });
  await page.goto(link.replaceAll('&amp;', '&'));
  await expect(page).toHaveURL(/\/entreno$/);
}

async function newAccount(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  const email = `prueba-${randomUUID()}@example.com`;
  await signIn(page, email);
  return { page, email };
}

test('sin sesión la API responde 401 y la cabecera ofrece entrar', async ({
  page,
}) => {
  await page.goto('/ajustes');
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  expect((await page.request.get('/api/me')).status()).toBe(401);
});

test('una cuenta guarda sus datos y otra no los ve', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const api = page.request;
  const json = async (res: APIResponse): Promise<any> => {
    expect(res.ok(), `${res.url()} ${res.status()} ${await res.text()}`).toBe(
      true,
    );
    return res.json();
  };

  const { profile } = await json(await api.get('/api/me'));
  expect(profile.email).toBe(email);

  // Entreno con PR: comprueba también las políticas de personal_records.
  const { exercises } = await json(await api.get('/api/exercises'));
  const { template } = await json(
    await api.post('/api/templates', {
      data: {
        name: 'Prueba',
        folder: 'Prueba',
        exercises: [
          {
            exercise_id: exercises[0].id,
            position: 0,
            target_sets: 1,
            target_rep_min: 5,
            target_rep_max: 5,
            target_rir: 2,
            target_rest_s: 60,
          },
        ],
      },
    }),
  );
  await page.reload();
  await page
    .getByRole('article')
    .filter({ hasText: 'Prueba' })
    .getByRole('button', { name: 'Empezar' })
    .click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);
  const sessionPath = `/api/sessions/${page.url().split('/').pop()}`;
  await page.getByLabel(/^Peso en kg, serie 1 de/).fill('100');
  await page.getByLabel(/^Repeticiones, serie 1 de/).fill('5');
  await page.getByLabel(/^RIR, serie 1 de/).fill('2');
  await page.getByRole('button', { name: 'Guardar serie' }).click();
  await expect(page.getByText('Serie 1: 100 kg × 5 · RIR 2')).toBeVisible();
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText(/1 series · 500 kg de volumen/)).toBeVisible();
  const prs = await json(await api.get('/api/progress/prs'));
  expect(JSON.stringify(prs)).toContain(exercises[0].id);

  await page.goto('/nutricion');
  await page.getByLabel('Buscar alimento').fill('pollo');
  await page
    .getByRole('button', { name: /Pechuga de pollo cocida/ })
    .first()
    .click();
  await page.getByLabel('Porciones', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Añadir 2 porciones' }).click();
  await expect(page.getByText('2 porciones · 312.8 kcal')).toBeVisible();

  await json(
    await api.post('/api/weight', {
      data: { logDate: '2026-12-20', weightKg: 80 },
    }),
  );

  // Foto: sube desde el navegador a Storage y se muestra firmada.
  await page.goto('/progreso');
  await page.locator('input[type=file]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  const photo = page.locator('img[src*="progress-photos"]');
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1);

  const other = await newAccount(browser);
  expect(
    (await other.page.request.get(sessionPath)).status(),
  ).toBe(404);
  const { photos } = await json(
    await other.page.request.get('/api/progress/photos'),
  );
  expect(photos).toEqual([]);

  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  expect((await api.get('/api/me')).status()).toBe(401);

  // Al volver a entrar, los datos siguen ahí.
  await signIn(page, email);
  expect((await api.get(sessionPath)).ok()).toBe(true);
  const dump = JSON.stringify(await json(await api.get('/api/export')));
  expect(dump).toContain('Prueba');

  // Borrar los datos y volver a entrar: cuenta vacía y utilizable.
  await json(await api.delete('/api/me', { data: { confirm: true } }));
  expect((await api.get(sessionPath)).status()).toBe(404);
  await page.context().clearCookies();
  await signIn(page, email);
  expect((await json(await api.get('/api/me'))).profile.email).toBe(email);
});
