/** Lo que más se busca va arriba y las listas largas empiezan cortas. API simulada. */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Athlete } from '../lib/coach/types';
import { buildNutriPlan } from '../lib/nutriplan/plan';
import type { NutriAnswers } from '../lib/nutriplan/types';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const ID = '22222222-2222-4222-8222-222222222222';
const top = async (one: Locator) => (await one.boundingBox())!.y;
const day = (i: number) => `2026-12-${String(30 - i).padStart(2, '0')}`;
const fits = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

const history = (n: number) => ({
  sessions: Array.from({ length: n }, (_, i) => ({
    sessionId: `s${i}`,
    date: day(i),
    sets: [{ weightKg: 120 - i, reps: 8, rir: 2, isPr: i === 0, setType: 'normal' }],
  })),
  e1rm: Array.from({ length: n }, (_, i) => ({ date: day(n - 1 - i), kg: 150 + i })),
  best: { e1rmKg: 160, weightKg: 120, volumeKg: 3120 },
});

async function exercise(page: Page, n: number) {
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route(`**/api/exercises/${ID}`, (route) =>
    route.fulfill({
      json: {
        exercise: {
          id: ID, name: 'Sentadilla trasera con barra', muscle_groups: ['piernas'], equipment: ['barra'],
          primary_muscles: [], secondary_muscles: [], difficulty: null, description: '', instructions: [], tips: [],
          imageStartUrl: null, imageEndUrl: null,
        },
        history: history(n),
      },
    }),
  );
  await page.goto(`/ejercicios/${ID}`);
  await expect(page.getByRole('heading', { name: 'Tu historial' })).toBeVisible();
}

test('ejercicio: los 3 entrenos más nuevos y los demás al pedirlos', async ({ page }) => {
  await exercise(page, 20);
  const sets = page.getByText(/^\d+ kg × 8 · RIR 2$/);
  await expect(sets).toHaveText(['120 kg × 8 · RIR 2', '119 kg × 8 · RIR 2', '118 kg × 8 · RIR 2']);
  await fits(page);
  const more = page.getByRole('button', { name: 'Ver más (17)' });
  await more.focus();
  await page.keyboard.press('Enter');
  await expect(sets).toHaveCount(20);
  await expect(more).toHaveCount(0);
  // El foco no se pierde con el botón.
  await expect(page.locator('li:focus')).toContainText('117 kg × 8');
});

test('ejercicio: por uno solo de más no hay botón', async ({ page }) => {
  await exercise(page, 4);
  await expect(page.getByText(/× 8 · RIR 2$/)).toHaveCount(4);
  await expect(page.getByRole('button', { name: /Ver más/ })).toHaveCount(0);
});

test('coach: los entrenos van después de la semana, y los de más abajo también se revisan', async ({ page }) => {
  const athlete: Athlete = {
    clientId: ID, name: 'Ana', email: 'ana@ejemplo.local', day: null,
    week: { workouts: 3, weightKg: 68.4, weightChangeKg: -0.3, sleepHours: null, cardioMin: null, foodDays: 0, kcal: null, proteinG: null },
    weeks: [],
    sessions: Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, date: day(i), name: `Día ${i + 1}`, sets: 14, volumeKg: 4320, lifts: [], reviewed: false })),
    messages: [],
  };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route(`**/api/coach/clients/${ID}`, (route) => route.fulfill({ json: { athlete } }));
  await page.route(`**/api/coach/clients/${ID}/routine`, (route) =>
    route.fulfill({ json: { desk: { sources: [], lifts: {}, current: null, sent: null, last: null } } }),
  );
  await page.goto(`/coach/${ID}`);
  await expect(page.getByText('Mandarle una rutina')).toBeVisible();
  const spots = [];
  for (const name of ['Su semana', 'Sus entrenos', 'Mensajes']) spots.push(await top(page.getByRole('region', { name })));
  spots.splice(2, 0, await top(page.getByText('Mandarle una rutina')));
  expect(spots).toEqual([...spots].sort((a, b) => a - b));
  const list = page.getByRole('region', { name: 'Sus entrenos' });
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await list.getByRole('button', { name: 'Ver más (7)' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(10);
  await list.getByRole('button', { name: /Día 9/ }).click();
  await expect(page.getByRole('dialog').getByLabel('¿Qué viste?')).toBeVisible();
  await fits(page);
});

test('Tu plan: el menú se abre sin bajar', async ({ page }) => {
  const answers: NutriAnswers = {
    goal: 'maintain', sex: 'male', age: 30, heightCm: 170, weightKg: 70, goalWeightKg: null,
    bodyFat: 'average', experience: 'mid', job: 'sitting', steps: '5-8k', trainingDays: 3,
    trainingMinutes: 60, cardio: 'none', trainTime: 'evening', sleep: '7-plus', dayPattern: 'same',
    pace: 'normal', meals: 4, hungry: 'even', method: 'flexible', diet: 'omnivore',
    allergens: [], noMenu: false, excluded: [], unavailable: [], favorites: [], cooking: 'quick',
    budget: 'normal', eatingOut: 'rarely', tracking: 'macros', knownMaintenance: null, dietedWeeks: 0,
    obstacles: [], sugaryDrinks: 'none', alcohol: 'none', caffeine: 'none', bedtime: 23,
    supplements: [], gentle: false, lowSodium: false, meet: null,
  };
  const { targets } = buildNutriPlan(answers, { today: '2026-12-31' });
  const plan = {
    id: 'p1', startedOn: '2026-12-31', updatedAt: '2026-12-31T00:00:00Z', answers, targets,
    state: { maintenance: 2500, source: 'formula', caloriesSince: '2026-12-31', dietSince: '2026-12-31', break: null },
  };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/nutrition/plan', (route) => route.fulfill({ json: { plan, start: null } }));
  await page.goto('/nutricion/plan');
  const menu = page.getByRole('link', { name: 'Ver mi menú' });
  await expect(menu).toHaveCount(1);
  await expect(menu).toHaveAttribute('href', '/nutricion/menu');
  await expect(menu).toBeInViewport({ ratio: 1 });
  expect(await top(menu)).toBeLessThan(await top(page.getByRole('heading', { name: 'Por qué' })));
  await fits(page);
});
