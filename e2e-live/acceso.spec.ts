/** El acceso contra el backend local: contraseñas, códigos y sesiones de verdad. */
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { inbox, lastCode, newAccount, PASSWORD, signIn } from './cuenta';

const AUTH = 'http://127.0.0.1:54333/neondb/auth';
const fresh = () => `prueba-${randomUUID()}@example.com`;

/** Directo a Neon Auth, como lo haría cualquiera sin pasar por la app. */
async function auth(path: string, body: object) {
  const res = await fetch(`${AUTH}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' },
    body: JSON.stringify(body),
  });
  expect(res.ok, `${path} ${res.status}`).toBe(true);
  return res.json();
}

async function newPage(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/entrar');
  await page.waitForLoadState('networkidle');
  return page;
}

async function tryPassword(page: Page, email: string, password: string) {
  await page.goto('/entrar');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

async function rejected(page: Page, email: string, password: string) {
  await tryPassword(page, email, password);
  await expect(page.getByRole('main').getByRole('alert')).toContainText('no coinciden');
  expect((await page.request.get('/api/me')).status()).toBe(401);
}

/** «Crear cuenta» u olvido, hasta quedar dentro. */
async function choosePassword(page: Page, link: string, email: string, password: string) {
  await page.getByRole('button', { name: link }).click();
  await page.getByLabel('Correo').fill(email);
  const before = (await inbox(email)).length;
  await page.getByRole('button', { name: 'Enviarme un código' }).click();
  await page.getByLabel('Código').fill(await lastCode(email, before));
  await page.getByLabel('Contraseña nueva').fill(password);
  await page.getByRole('button', { name: 'Guardar y entrar' }).click();
  await expect(page).toHaveURL(/\/hoy$/);
}

const FORGOT = 'No tengo contraseña o la olvidé';
const me = async (page: Page) => (await (await page.request.get('/api/me')).json()).profile;

test('cuenta nueva: sale, entra solo con contraseña y la mala no abre', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const { id } = await me(page);
  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  const mails = (await inbox(email)).length;
  await rejected(page, email, 'otra-contraseña');
  await signIn(page, email);
  expect((await me(page)).id).toBe(id);
  expect((await inbox(email)).length).toBe(mails);
});

test('olvido: la contraseña nueva cierra el otro navegador y la vieja ya no sirve', async ({ browser }) => {
  const { page: other, email } = await newAccount(browser);
  const page = await newPage(browser);
  await choosePassword(page, FORGOT, email, 'peso-muerto-nuevo');
  // El JWT del otro vale hasta 15 minutos; sin él decide la sesión larga, ya revocada.
  await other.context().clearCookies({ name: 'h83_token' });
  expect((await other.request.get('/api/me')).status()).toBe(401);
  await rejected(other, email, PASSWORD);
  await tryPassword(other, email, 'peso-muerto-nuevo');
  await expect(other).toHaveURL(/\/hoy$/);
});

test('una cuenta de antes, sin contraseña, crea la suya y conserva su identidad', async ({ browser }) => {
  const email = fresh();
  await auth('/email-otp/send-verification-otp', { email, type: 'sign-in' });
  const { user } = await auth('/sign-in/email-otp', { email, otp: await lastCode(email) });
  const page = await newPage(browser);
  await rejected(page, email, PASSWORD);
  await choosePassword(page, FORGOT, email, PASSWORD);
  expect((await me(page)).id).toBe(user.id);
});

test('quien registra una contraseña con un correo ajeno nunca entra con ella', async ({ browser }) => {
  const email = fresh();
  const intruder = 'contraseña-del-intruso';
  await auth('/sign-up/email', { name: '', email, password: intruder });
  const page = await newPage(browser);
  await rejected(page, email, intruder);
  await page.goto('/entrar');
  await page.waitForLoadState('networkidle');
  await choosePassword(page, 'Crear cuenta', email, PASSWORD);
  await rejected(await newPage(browser), email, intruder);
});

test('un correo sin cuenta: la misma respuesta y ningún correo', async ({ browser }) => {
  const email = fresh();
  const page = await newPage(browser);
  await page.getByRole('button', { name: FORGOT }).click();
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('button', { name: 'Enviarme un código' }).click();
  await expect(page.getByRole('main').getByRole('status')).toContainText('Si hay una cuenta con ese correo');
  expect(await inbox(email)).toEqual([]);
});

test('probando códigos no se sabe si un correo tiene cuenta', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const answers = async (who: string) => {
    expect((await page.request.post('/api/auth/send-code', { data: { email: who } })).status()).toBe(200);
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      const reply = await page.request.post('/api/auth/verify-code', {
        data: { email: who, code: '000000', password: 'sentadilla-profunda' },
      });
      seen.push(`${reply.status()} ${await reply.text()}`);
    }
    return seen;
  };
  expect(await answers(email)).toEqual(await answers(fresh()));
});

test('el código sirve aunque se pegue con espacios', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const before = (await inbox(email)).length;
  await page.request.post('/api/auth/send-code', { data: { email } });
  const code = await lastCode(email, before);
  const reply = await page.request.post('/api/auth/verify-code', {
    data: { email, code: ` ${code.slice(0, 3)} ${code.slice(3)} `, password: 'sentadilla-profunda' },
  });
  expect(reply.status()).toBe(200);
});
