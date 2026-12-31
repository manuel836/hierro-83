/** Cuentas de prueba en el backend local: se crean con el código de su buzón y entran con contraseña. */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
export const PASSWORD = 'sentadilla-de-prueba';

/** Los correos que le han llegado, del más nuevo al más viejo. */
export async function inbox(email: string): Promise<{ ID: string }[]> {
  const res = await fetch(`${MAILPIT}/api/v1/search?query=to:${email}`);
  return ((await res.json()) as { messages: { ID: string }[] }).messages;
}

/** El último código; espera a que haya más de `after` correos. */
export async function lastCode(email: string, after = 0): Promise<string> {
  let code = '';
  await expect(async () => {
    const messages = await inbox(email);
    expect(messages.length).toBeGreaterThan(after);
    const mail = (await (
      await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`)
    ).json()) as { Text: string };
    code = /\d{6}/.exec(mail.Text)![0];
  }).toPass({ timeout: 15_000 });
  return code;
}

/** Entra con correo y contraseña. */
export async function signIn(page: Page, email: string) {
  await page.goto('/entrar');
  await page.getByLabel('Correo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).toHaveURL(/\/hoy$/);
}

export async function newAccount(browser: Browser, options?: BrowserContextOptions) {
  const page = await (await browser.newContext(options)).newPage();
  const email = `prueba-${randomUUID()}@example.com`;
  await page.goto('/entrar');
  // Antes de que cargue la página el toque no hace nada: se repite.
  await expect(async () => {
    await page.getByRole('button', { name: 'Crear cuenta' }).click({ timeout: 1_000 });
    await expect(page.getByRole('button', { name: 'Enviarme un código' })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await page.getByLabel('Correo').fill(email);
  await page.getByRole('button', { name: 'Enviarme un código' }).click();
  await page.getByLabel('Código').fill(await lastCode(email));
  await page.getByLabel('Contraseña nueva').fill(PASSWORD);
  await page.getByRole('button', { name: 'Guardar y entrar' }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  return { page, email };
}

/** Espera a que abra un entreno y da su número: va después de `#`. */
export async function openedSession(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/entreno\/sesion#[0-9a-f-]{36}$/);
  return new URL(page.url()).hash.slice(1);
}

/** Se ve en el acto y se sube después: espera a que el servidor tenga todo lo del entreno. */
export async function uploaded(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const book = JSON.parse(localStorage.getItem('h83-entrenos') ?? '{}') as Record<
          string,
          { start: boolean; status: unknown; changed: object; removed: Record<string, boolean> }
        >;
        return Object.values(book).every(
          ({ start, status, changed, removed }) =>
            !start &&
            !status &&
            Object.keys(changed).length === 0 &&
            !Object.values(removed).some(Boolean),
        );
      }),
    )
    .toBe(true);
}

/** Respuestas válidas para crear una rutina a la medida por la API. */
export const ROUTINE_ANSWERS = {
  goal: 'hypertrophy',
  experience: 'intermediate',
  daysPerWeek: 2,
  minutes: 45,
  equipment: 'gym',
  age: '18-39',
  recovery: 'good',
  currentVolume: null,
  priorities: ['pecho'],
  soreAreas: [],
  excluded: [],
  unavailable: [],
  missingStations: ['leg-press'],
  favorites: [],
  weekdays: [0, 3],
  split: 'auto',
  method: 'auto',
  reps: 'mixed',
  tools: 'mixed',
  supersets: true,
  phase: 'maintenance',
  otherSport: 'none',
  volumePreference: 'normal',
};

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
