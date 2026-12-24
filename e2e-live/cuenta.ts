/** Cuentas de prueba en el backend local: entran con el código de su buzón. */
import { randomUUID } from 'node:crypto';
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';

export async function signIn(page: Page, email: string) {
  const inbox = async () =>
    (await (
      await fetch(`${MAILPIT}/api/v1/search?query=to:${email}`)
    ).json()) as { messages: { ID: string }[] };
  const before = (await inbox()).messages.length;
  await page.goto('/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('button', { name: 'Enviarme un código' }).click();
  await expect(page.getByLabel('Código')).toBeVisible();
  let code = '';
  await expect(async () => {
    const { messages } = await inbox();
    expect(messages.length).toBeGreaterThan(before);
    const mail = (await (
      await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)
    ).json()) as { Text: string };
    code = /\d{6}/.exec(mail.Text)![0];
  }).toPass({ timeout: 15_000 });
  await page.getByLabel('Código').fill(code);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/hoy$/);
}

export async function newAccount(browser: Browser, options?: BrowserContextOptions) {
  const page = await (await browser.newContext(options)).newPage();
  const email = `prueba-${randomUUID()}@example.com`;
  await signIn(page, email);
  return { page, email };
}
