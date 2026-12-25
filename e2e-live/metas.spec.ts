/** Metas con fecha contra la base de verdad: ponerla, medirla con lo entrenado, cumplirla, exportar y borrar. */
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { newAccount } from './cuenta';

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString();

/** Un entreno terminado hace días, como lo sube el teléfono. */
async function trained(page: Page, ago: number, sets: { exerciseId: string; weightKg: number; reps: number; rir?: number; isWarmup?: boolean }[], planned: object[] = []) {
  const at = day(ago);
  const response = await page.request.post(`/api/sessions/${randomUUID()}/sync`, {
    data: {
      start: {
        templateId: null, programDayId: null, startedAt: at,
        exercises: [...new Set(sets.map(({ exerciseId }) => exerciseId))].map((exercise_id, position) => ({
          exercise_id, position, superset: null, target_sets: null, target_rep_min: null, target_rep_max: null, target_rir: null,
          target_rest_s: null, notes: '', planned_sets: planned,
        })),
      },
      sets: sets.map(({ exerciseId, weightKg, reps, rir = null, isWarmup = false }, setIndex) => ({
        clientId: randomUUID(), exerciseId, setIndex, side: 'both', weightKg, reps, rir, isWarmup, setType: 'normal', notes: '',
        bodyweight: false, createdAt: at, updatedAt: at,
      })),
      removed: [], status: { to: 'completed', at }, feedback: null,
    },
  });
  expect(response.ok()).toBe(true);
}

test('se mide con lo entrenado, se cumple al levantarla, y solo la ve su dueño', async ({ browser }) => {
  const { page } = await newAccount(browser, { viewport: { width: 390, height: 844 } });
  const { page: other } = await newAccount(browser);
  const { exercises } = await (await page.request.get('/api/exercises')).json();
  const id = (name: string) => exercises.find((one: { name: string }) => one.name === name).id as string;
  const [squatId, sumoId] = [id('Sentadilla trasera con barra'), id('Peso muerto sumo')];
  await trained(page, 30, [{ exerciseId: squatId, weightKg: 200, reps: 3, isWarmup: true }, { exerciseId: squatId, weightKg: 150, reps: 5 }], [{ reps: 5, weightKg: 150, pct: null, rir: 2 }]);
  await trained(page, 9, [{ exerciseId: sumoId, weightKg: 200, reps: 1 }]);
  await page.request.post('/api/weight', { data: { logDate: day(1).slice(0, 10), weightKg: 88 } });

  await page.goto('/progreso');
  const card = page.getByRole('region', { name: 'Tus metas' });
  await card.getByRole('button', { name: 'Poner una meta' }).click();
  // 150 × 5 con las 2 en reserva que pedía el programa, no el calentamiento de 200.
  await expect(card.getByText('que tu máximo estimado de hoy, 180 kg', { exact: false })).toBeVisible();
  await expect(card.getByText(/^De 100 competidores con tu nivel, \d+ subieron eso o más/)).toBeVisible();
  await page.getByLabel('¿Cuántos kilos?').fill('187.5');
  await card.getByRole('button', { name: 'Guardar meta' }).click();
  const squat = page.getByRole('article', { name: 'Meta de sentadilla' });
  await expect(squat.getByText('A tiempo')).toBeVisible();
  // Jalar sumo cuenta como peso muerto, en la meta y en Progreso.
  await card.getByRole('button', { name: 'Poner otra meta' }).click();
  await card.getByRole('button', { name: 'Peso muerto' }).click();
  await expect(card.getByText('que tu máximo estimado de hoy, 200 kg', { exact: false })).toBeVisible();
  await card.getByRole('button', { name: 'Guardar meta' }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('img', { name: /^Peso muerto, 1RM estimado: de 200 kg/ })).toBeVisible();

  // Hoy la levanta: Hoy y Progreso lo dicen.
  await trained(page, 0, [{ exerciseId: squatId, weightKg: 187.5, reps: 1 }]);
  await page.goto('/hoy');
  await expect(page.getByRole('link', { name: /Tus metas/ }).getByText('Cumplida')).toBeVisible();
  await page.getByRole('link', { name: /Tus metas/ }).click();
  await expect(squat.getByText(/^Levantaste tus 187\.5 kg el/)).toBeVisible();
  await squat.getByRole('button', { name: 'Poner la siguiente' }).click();
  await page.getByLabel('¿Cuántos kilos?').fill('195');
  await card.getByRole('button', { name: 'Guardar meta' }).click();
  await expect(squat.getByText('195 kg', { exact: true }).first()).toBeVisible();

  const api = page.request;
  const bad = { lift: 'squat', targetKg: 200, dueOn: '2020-01-01' };
  expect((await api.put('/api/goals', { data: bad })).status()).toBe(400);
  expect((await api.delete('/api/goals?lift=press')).status()).toBe(400);
  expect((await (await other.request.get('/api/goals')).json()).goals).toEqual([]);
  expect((await (await api.get('/api/export')).json()).liftGoals).toHaveLength(2);
  expect((await (await api.delete('/api/goals?lift=deadlift')).json()).goals).toHaveLength(1);
});
