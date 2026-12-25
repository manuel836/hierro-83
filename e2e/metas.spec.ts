/** Metas con fecha, con la API simulada: ponerla, ver cómo va, cambiarla y quitarla. */
import { expect, test, type Page } from '@playwright/test';
import { viewGoal } from '../lib/goals/progress';
import type { Goal, GoalsState, Lift } from '../lib/goals/types';
import { addDays } from '../lib/stats/calendar';
import type { LiftSet } from '../lib/stats/powerlifting';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 } });

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const ago = (days: number) => addDays(TODAY, -days);
const did = (lift: Lift, days: number, weightKg: number, reps = 1): LiftSet => ({ lift, date: ago(days), weightKg, reps, rir: null });
/** Sentadilla en 170 y subiendo; banca, bajando; peso muerto, parado y sin series al límite. */
const SETS = [
  did('squat', 60, 165), did('squat', 45, 165), did('squat', 30, 167.5), did('squat', 9, 170), did('squat', 2, 150, 3),
  // 112.5 al ponerla, y lo más pesado de estas semanas, al fallo, fue menos.
  ...[70, 58, 46].map((days) => did('bench', days, 112.5)), did('bench', 20, 105), { ...did('bench', 5, 107.5), rir: 0, spare: 0 as const },
  // Nada al límite: no se sabe.
  ...[60, 45, 30, 15, 3].map((days) => did('deadlift', days, 200, 1)),
];

/** Contesta como el servidor, con el mismo cálculo. */
async function goalServer(page: Page, goals: Goal[] = []) {
  const kept = [...goals];
  const box = { kept, works: true };
  const state = (): GoalsState => ({
    today: TODAY,
    goals: box.kept.map((goal) => viewGoal(goal, SETS.filter(({ lift }) => lift === goal.lift), TODAY)),
    now: { squat: 170, bench: 112.5, deadlift: null },
    bodyweightKg: 88,
    meetOn: addDays(TODAY, 120),
  });
  await page.route(/\/api\/goals/, (route) => {
    const request = route.request();
    if (request.method() !== 'GET' && !box.works) return route.fulfill({ status: 500, json: { error: 'server_error' } });
    if (request.method() === 'PUT') {
      const goal = request.postDataJSON() as Goal;
      box.kept = [...box.kept.filter(({ lift }) => lift !== goal.lift), { ...goal, setOn: TODAY }];
    }
    if (request.method() === 'DELETE') {
      const lift = new URL(request.url()).searchParams.get('lift');
      box.kept = box.kept.filter((goal) => goal.lift !== lift);
    }
    return route.fulfill({ json: state() });
  });
  return box;
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const kilos = (page: Page) => page.getByLabel('¿Cuántos kilos?');

test('ponerla, con cuántos la lograron; cambiarla y quitarla', async ({ page }) => {
  const server = await goalServer(page);
  await page.goto('/progreso');
  const card = page.getByRole('region', { name: 'Tus metas' });
  await expect(card.getByText('Elige cuánto quieres levantar y para cuándo.', { exact: false })).toBeVisible();
  await card.getByRole('button', { name: 'Poner una meta' }).click();
  // Empieza con el día de su competencia y un peso que logró 1 de cada 3.
  await expect(card.getByRole('button', { name: 'Competencia' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByText(/^De 100 competidores con tu nivel, 3\d subieron eso o más en ese tiempo\.$/)).toBeVisible();
  const first = Number(await kilos(page).inputValue());
  expect(first).toBeGreaterThan(170);
  // Con más tiempo propone más; si ya lo tocó, se respeta.
  await card.getByLabel('Fecha de la meta').fill(addDays(TODAY, 364));
  expect(Number(await kilos(page).inputValue())).toBeGreaterThan(first);
  await kilos(page).fill('200');
  await card.getByRole('button', { name: '3 meses' }).click();
  await expect(kilos(page)).toHaveValue('200');
  await expect(card.getByText(/Dale más tiempo o baja el peso\./)).toBeVisible();
  await kilos(page).fill('mucho');
  await expect(card.getByRole('button', { name: 'Guardar meta' })).toBeDisabled();
  await kilos(page).fill('178');
  await card.getByRole('button', { name: 'Bajar 2.5 kg' }).click();
  await expect(kilos(page)).toHaveValue('177.5');
  await card.getByLabel('Fecha de la meta').fill(ago(1));
  await expect(card.getByText('Elige una fecha de mañana a dos años.')).toBeVisible();
  await card.getByRole('button', { name: '6 meses' }).click();
  expect(await fits(page)).toBe(true);

  // Si no se pudo guardar, lo escrito sigue ahí.
  server.works = false;
  await card.getByRole('button', { name: 'Guardar meta' }).click();
  await expect(card.getByRole('alert')).toContainText('No se pudo guardar.');
  await expect(kilos(page)).toHaveValue('177.5');
  server.works = true;
  await card.getByRole('button', { name: 'Guardar meta' }).click();
  await expect(card.getByText('Meta guardada: sentadilla, 177.5 kg.')).toBeVisible();
  const squat = page.getByRole('article', { name: 'Meta de sentadilla' });
  await expect(squat.getByText('A tiempo')).toBeVisible();
  await expect(squat.getByText('Tu mejor máximo estimado es 170 kg. Te faltan 7.5 kg en 26 semanas.')).toBeVisible();
  await squat.getByText('Ver cómo va').click();
  await expect(squat.getByRole('img', { name: /El camino a la meta llega a 177\.5 kg/ })).toBeVisible();
  await expect(squat.getByText('La entrenaste 2 días en las últimas 4 semanas', { exact: false })).toBeVisible();
  expect(await fits(page)).toBe(true);

  await squat.getByRole('button', { name: 'Cambiar' }).click();
  await expect(card.getByRole('button', { name: 'Guardar meta' })).toBeDisabled();
  await kilos(page).fill('180');
  await card.getByRole('button', { name: 'Guardar meta' }).click();
  await expect(squat.getByText('180 kg', { exact: true }).first()).toBeVisible();
  // Una por levantamiento: la siguiente ya no ofrece sentadilla.
  await card.getByRole('button', { name: 'Poner otra meta' }).click();
  await expect(card.getByRole('group', { name: '¿Qué levantamiento?' }).getByRole('button')).toHaveText(['Banca', 'Peso muerto']);
  await card.getByRole('button', { name: 'Peso muerto' }).click();
  await expect(card.getByText('No hay series recientes de peso muerto', { exact: false })).toBeVisible();
  await card.getByRole('button', { name: 'Cancelar' }).click();

  await squat.getByText('Ver cómo va').click();
  page.once('dialog', (dialog) => void dialog.accept());
  await squat.getByRole('button', { name: 'Quitar' }).click();
  await expect(squat).toHaveCount(0);
  await expect(card.getByText('Quitaste tu meta de sentadilla.')).toBeVisible();
});

test('cumplida, atrasada y por confirmar se dicen distinto, y Hoy las resume', async ({ page }) => {
  const goals: Goal[] = [
    { lift: 'squat', targetKg: 170, setOn: ago(45), dueOn: addDays(TODAY, 40) },
    { lift: 'bench', targetKg: 125, setOn: ago(60), dueOn: addDays(TODAY, 30) },
    { lift: 'deadlift', targetKg: 215, setOn: ago(60), dueOn: addDays(TODAY, 30) },
  ];
  await goalServer(page, goals);
  const views = goals.map((goal) => viewGoal(goal, SETS.filter(({ lift }) => lift === goal.lift), TODAY));
  await page.route('**/api/today', (route) =>
    route.fulfill({
      json: {
        today: {
          date: TODAY, name: '', openSession: null, program: null, review: null, nutritionReview: null, goals: views,
          week: [{ date: TODAY, trained: false }], streakWeeks: 0, weight: null,
          nutrition: {
            totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2600, proteinG: 200, carbsG: 250, fatG: 80 }, status: 'empty',
          },
        },
      },
    }),
  );
  // La última vez vio otra pestaña de Progreso.
  await page.addInitScript(() => localStorage.setItem('hierro83-progreso-pestana', 'cuerpo'));
  await page.goto('/hoy');
  const today = page.getByRole('link', { name: /Tus metas/ });
  for (const said of ['Cumplida', 'Atrasada', 'Por confirmar']) await expect(today.getByText(said)).toBeVisible();
  await expect(today.getByRole('img', { name: /vas en 107\.5 y tocaban 120\.8/ })).toBeVisible();
  expect(await fits(page)).toBe(true);
  await today.click();
  await expect(page.getByRole('article', { name: 'Meta de sentadilla' }).getByText(/^Levantaste tus 170 kg el/)).toBeVisible();
  await expect(page.getByRole('article', { name: 'Meta de banca' }).getByText('Andas en 107.5 kg y a esta fecha tocaban 120.8.')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Meta de peso muerto' }).getByText(/cuando una te salga con 0 o 1 en reserva, anótalo y lo sabrás\.$/)).toBeVisible();
  // El nivel se calcula como hombre si no ha dicho otra cosa: se dice, y se cambia ahí mismo.
  await page.getByRole('article', { name: 'Meta de sentadilla' }).getByRole('button', { name: 'Poner la siguiente' }).click();
  expect(Number(await kilos(page).inputValue())).toBeGreaterThan(170);
  const odds = page.getByText(/^De 100 competidores con tu nivel, \d+/);
  const before = await odds.innerText();
  await expect(page.getByText('Tu nivel se calcula como hombre.')).toBeVisible();
  await page.getByRole('button', { name: 'Cambiar a mujer' }).click();
  await expect(odds).not.toHaveText(before);
  expect(await fits(page)).toBe(true);
});

test('una vencida se dice, y al poner la siguiente propone otra fecha', async ({ page }) => {
  await goalServer(page, [{ lift: 'squat', targetKg: 200, setOn: ago(60), dueOn: ago(1) }]);
  await page.goto('/progreso');
  const squat = page.getByRole('article', { name: 'Meta de sentadilla' });
  await expect(squat.getByText('Vencida')).toBeVisible();
  await expect(squat.getByText('Se acabó el plazo y tu mejor máximo estimado es 170 kg.', { exact: false })).toBeVisible();
  await squat.getByRole('button', { name: 'Poner la siguiente' }).click();
  await expect(page.getByLabel('Fecha de la meta')).toHaveValue(addDays(TODAY, 120));
});
