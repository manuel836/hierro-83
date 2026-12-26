/** La rutina que contó, contra la base de verdad: se guarda, y hoy toca lo de hoy. */
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { weekdayOf } from '../lib/programs/next';
import { addDays, toLocalDate } from '../lib/stats/calendar';
import { newAccount } from './cuenta';

test('contar cómo entrena, empezar la rutina y que cada día traiga lo suyo', async ({ browser }) => {
  const { page } = await newAccount(browser);
  const api = page.request;
  const { exercises } = await (await api.get('/api/exercises')).json();
  test.skip(exercises.length < 100, 'falta npm run db:exercises');
  const today = toLocalDate(new Date());
  const now = weekdayOf(today);
  /** Hoy femoral, mañana pecho, pasado descansa y luego espalda. */
  const weekdays = [now, (now + 1) % 7, (now + 3) % 7, (now + 5) % 7].sort((a, b) => a - b);
  const dayFocus = [
    { day: now, groups: ['isquiotibiales', 'glúteos'] },
    { day: (now + 1) % 7, groups: ['pecho'] },
    { day: (now + 3) % 7, groups: ['espalda', 'bíceps'] },
  ];
  const item = (field: string, step: string, value: unknown) => ({ field, step, label: field, said: field, value, always: false });
  await page.route('**/api/ai', (route) => route.fulfill({ json: { available: true, allowed: true } }));
  // Lo único simulado: el modelo.
  await page.route('**/api/ai/case', (route) =>
    route.fulfill({
      json: {
        left: 5,
        items: [
          item('goal', 'goal', 'hypertrophy'), item('experience', 'experience', 'intermediate'),
          item('daysPerWeek', 'days', 4), item('weekdays', 'weekdays', weekdays), item('dayFocus', 'split', dayFocus),
        ],
      },
    }),
  );
  await page.goto('/programas/personal');
  await page.getByRole('button', { name: /Prefieres contármelo/ }).click();
  await page.getByLabel('Con tus palabras').fill('Hoy femoral, mañana pecho');
  await page.getByRole('button', { name: 'Entender' }).click();
  await page.getByRole('button', { name: 'Armar mi rutina' }).click();
  await page.getByRole('button', { name: '60 min' }).click();
  await page.getByRole('button', { name: /En un gimnasio/ }).click();
  await page.getByRole('button', { name: 'Ninguna' }).click();
  await page.getByRole('button', { name: '18 a 39' }).click();
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  await page.getByRole('button', { name: 'Empezar esta rutina' }).click();
  await expect(page).toHaveURL(/\/programas\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').at(-1)!;

  const { program, days, nextDayId } = await (await api.get(`/api/programs/${id}`)).json();
  expect(program.config.planner.dayFocus).toEqual([...dayFocus].sort((a, b) => a.day - b.day));
  expect(program.config.weekdays[0]).toBe(now);
  expect(days[0]).toMatchObject({ id: nextDayId, week: 1, day: 1, title: 'Femoral y glúteo' });

  const next = async () => (await (await api.get('/api/today')).json()).today.program;
  expect(await next()).toMatchObject({ nextOn: today, nextDay: { title: 'Femoral y glúteo' } });
  await page.goto('/hoy');
  await expect(page.getByRole('heading', { level: 2, name: 'Femoral y glúteo', exact: true })).toBeVisible();

  // Al teléfono le llega la semana entera, por si mañana no hay señal en el gimnasio.
  const { ready } = await (await api.get('/api/sessions/ready')).json();
  const drafts = ready.drafts.filter((d: { programDayId: string | null }) => d.programDayId);
  expect(drafts.map((d: { programDayId: string }) => d.programDayId)).toEqual(
    days.filter((d: { week: number }) => d.week === 1).map((d: { id: string }) => d.id),
  );
  expect(drafts[1].title).toBe('Pecho');
  expect(drafts[1].exercises.length).toBeGreaterThanOrEqual(3);

  const started = await api.post(`/api/programs/${id}/days/${nextDayId}/start`, { data: { clientId: randomUUID() } });
  const path = `/api/sessions/${(await started.json()).sessionId}`;
  const { session } = await (await api.get(path)).json();
  const saved = await api.post(`${path}/sets`, {
    data: { clientId: randomUUID(), exerciseId: session.exercises[0].exercise_id, setIndex: 0, weightKg: 80, reps: 8, rir: 2 },
  });
  expect(saved.ok(), await saved.text()).toBe(true);
  expect((await api.post(`${path}/finish`, { data: {} })).ok()).toBe(true);

  expect(await next()).toMatchObject({ nextOn: addDays(today, 1), nextDay: { title: 'Pecho' } });
  await page.goto('/hoy');
  await expect(page.getByRole('heading', { level: 2, name: 'Mañana: Pecho', exact: true })).toBeVisible();
});
