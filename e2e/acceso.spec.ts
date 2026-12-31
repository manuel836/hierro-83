/** La pantalla de acceso con la API simulada, en el teléfono más angosto. */
import { expect, test, type Page } from '@playwright/test';

test.use({ viewport: { width: 320, height: 640 } });

type Reply = { status?: number; json?: unknown; body?: string };

/** Contesta /api/auth/* con lo que se le diga y apunta lo que recibe. */
async function api(page: Page, replies: Record<string, Reply> = {}) {
  const sent: { path: string; body: Record<string, string> }[] = [];
  await page.route('**/api/auth/**', (route) => {
    const path = new URL(route.request().url()).pathname.split('/').at(-1)!;
    sent.push({ path, body: route.request().postDataJSON() });
    return route.fulfill(replies[path] ?? { json: { ok: true } });
  });
  await page.goto('/entrar');
  await page.waitForLoadState('networkidle');
  return sent;
}

const alert = (page: Page) => page.getByRole('main').getByRole('alert');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const mail = (page: Page) => page.getByLabel('Correo');
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

async function toCode(page: Page, link = 'No tengo contraseña o la olvidé') {
  await button(page, link).click();
  await mail(page).fill('atleta-con-un-correo-bastante-largo@example.com');
  await button(page, 'Enviarme un código').click();
  await expect(page.getByLabel('Código')).toBeVisible();
}

async function save(page: Page, password = 'sentadilla-profunda') {
  await page.getByLabel('Código').fill('123456');
  await page.getByLabel('Contraseña nueva').fill(password);
  await button(page, 'Guardar y entrar').click();
}

test('entrar: manda correo y contraseña, y se puede ver lo escrito', async ({ page }) => {
  const sent = await api(page);
  await noOverflow(page);
  await expect(mail(page)).toHaveAttribute('autocomplete', 'username');
  const password = page.getByLabel('Contraseña', { exact: true });
  await expect(password).toHaveAttribute('autocomplete', 'current-password');
  await mail(page).fill('atleta@example.com');
  await password.fill('sentadilla-profunda');
  const show = button(page, 'Ver');
  expect((await show.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await show.click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(button(page, 'Ocultar')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Entrar').click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(sent).toEqual([{ path: 'enter', body: { email: 'atleta@example.com', password: 'sentadilla-profunda' } }]);
});

for (const [link, kind, notice] of [
  ['Crear cuenta', 'new', 'Enviamos un código a atleta-con'],
  ['No tengo contraseña o la olvidé', 'reset', 'Si hay una cuenta con ese correo, te llegará un código.'],
]) {
  test(`${link}: código y contraseña nueva`, async ({ page }) => {
    const sent = await api(page);
    await toCode(page, link);
    await noOverflow(page);
    await expect(page.getByRole('main').getByRole('status')).toContainText(notice);
    await expect(mail(page)).toHaveAttribute('readonly', '');
    await expect(mail(page)).toHaveAttribute('autocomplete', 'username');
    await expect(page.getByLabel('Código')).toHaveAttribute('autocomplete', 'one-time-code');
    await expect(page.getByLabel('Contraseña nueva')).toHaveAttribute('autocomplete', 'new-password');
    await button(page, 'Pedir otro código').click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('Pedimos otro código.');
    await save(page);
    await expect(page).toHaveURL(/\/hoy$/);
    expect(sent.map((s) => [s.path, s.body.kind])).toEqual([['send-code', kind], ['send-code', kind], ['verify-code', undefined]]);
    expect(sent[2].body.password).toBe('sentadilla-profunda');
  });
}

const SLOW = 'Demasiados intentos. Espera 10 minutos';
for (const [name, reply, text] of [
  ['datos malos', { status: 401, json: { error: 'wrong_login' } }, 'El correo o la contraseña no coinciden'],
  ['freno nuestro', { status: 429, json: { error: 'too_many' } }, SLOW],
  ['429 sin JSON', { status: 429, body: 'Too Many Requests' }, SLOW],
  ['Neon frena', { status: 503, json: { error: 'busy' } }, 'Espera un minuto'],
  ['Neon falla', { status: 502, json: { error: 'down' } }, 'de nuestro lado'],
  ['otra falla', { status: 500, body: 'error' }, 'No se pudo entrar'],
  ['correo raro', { status: 400, json: { error: 'invalid_email' } }, 'Revisa el correo'],
] as const) {
  test(`al entrar, ${name}: lo dice`, async ({ page }) => {
    await api(page, { enter: reply });
    await mail(page).fill('atleta@example.com');
    await page.getByLabel('Contraseña', { exact: true }).fill('lo-que-sea-83');
    await button(page, 'Entrar').click();
    await expect(alert(page)).toContainText(text);
    await noOverflow(page);
  });
}

for (const [name, reply, text] of [
  ['código malo', { status: 400, json: { error: 'invalid_code' } }, 'El código no es correcto o ya venció'],
  ['código malo, ya con contraseña', { status: 400, json: { error: 'invalid_code' } }, 'Si ya guardaste tu contraseña, entra con ella.'],
] as const) {
  test(`al guardar, ${name}: lo dice y deja reintentar`, async ({ page }) => {
    await api(page, { 'verify-code': reply });
    await toCode(page);
    await save(page);
    await expect(alert(page)).toContainText(text);
    await expect(page.getByLabel('Código')).toBeEditable();
  });
}

test('si la contraseña quedó guardada, manda a entrar con ella', async ({ page }) => {
  await api(page, { 'verify-code': { status: 502, json: { error: 'saved' } } });
  await toCode(page);
  await save(page);
  await expect(alert(page)).toHaveText('Tu contraseña ya quedó guardada. Entra con ella.');
  await expect(button(page, 'Entrar')).toBeVisible();
  await expect(mail(page)).toHaveValue('atleta-con-un-correo-bastante-largo@example.com');
});

test('una contraseña débil no manda nada', async ({ page }) => {
  const sent = await api(page);
  await toCode(page);
  for (const [password, text] of [
    ['corta', 'al menos 8'],
    ['password', 'más usadas'],
    ['aaaaaaaa', 'un solo carácter'],
    ['atleta-con-un-correo-bastante-largo', 'tu correo'],
  ]) {
    await save(page, password);
    await expect(alert(page)).toContainText(text);
  }
  expect(sent.map((s) => s.path)).toEqual(['send-code']);
});

test('cambiar de paso conserva el correo y borra lo demás', async ({ page }) => {
  await api(page);
  await mail(page).fill('atleta@example.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('algo-escrito');
  await button(page, 'Crear cuenta').click();
  await expect(mail(page)).toHaveValue('atleta@example.com');
  await button(page, 'Enviarme un código').click();
  await button(page, 'Usar otro correo').click();
  await expect(mail(page)).toHaveValue('atleta@example.com');
  await expect(mail(page)).toBeEditable();
  await button(page, 'Volver a entrar').click();
  await expect(mail(page)).toHaveValue('atleta@example.com');
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue('');
});
