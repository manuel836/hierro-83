/** Cuentas de prueba en el backend local: entran con el código de su buzón. */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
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

/** Respuestas válidas para crear un plan de alimentación por la API. */
export const NUTRITION_ANSWERS = {
  goal: 'lose',
  pace: 'normal',
  goalWeightKg: null,
  meet: null,
  sex: 'male',
  age: 30,
  heightCm: 175,
  weightKg: 85,
  bodyFat: 'unknown',
  experience: 'mid',
  job: 'sitting',
  steps: 'unknown',
  trainingDays: 4,
  trainingMinutes: 60,
  cardio: 'none',
  trainTime: 'evening',
  sleep: '7-plus',
  dayPattern: 'same',
  method: 'flexible',
  diet: 'omnivore',
  allergens: [],
  excluded: [],
  unavailable: [],
  favorites: [],
  meals: 4,
  hungry: 'even',
  cooking: 'quick',
  budget: 'normal',
  eatingOut: 'rarely',
  tracking: 'macros',
  knownMaintenance: null,
  dietedWeeks: 0,
  obstacles: [],
  sugaryDrinks: 'none',
  alcohol: 'none',
  caffeine: 'none',
  bedtime: 23,
  supplements: [],
  gentle: false,
  lowSodium: false,
};

/** Crea el plan y lo adelanta `days` días, para que ya toque la revisión. */
export async function nutritionPlan(page: Page, email: string, days = 0) {
  const startedOn = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
  const created = await page.request.post('/api/nutrition/plan', {
    data: { id: randomUUID(), answers: NUTRITION_ANSWERS, startedOn },
  });
  if (!created.ok()) throw new Error(await created.text());
  if (!days) return;
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `update nutrition_plans set started_on = started_on - $2::int
     where user_id = (select id from profiles where email = $1)`,
    [email, days],
  );
  await db.end();
}
