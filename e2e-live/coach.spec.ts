/**
 * Coach contra la base de verdad, solo con la API: código, conectar, check-in,
 * mensajes, lo que el coach ve y que al terminar deje de verlo.
 */
import { randomUUID } from 'node:crypto';
import { expect, test, type APIResponse } from '@playwright/test';
import { newAccount, nutritionPlan } from './cuenta';
import type { Athlete, AthleteRow, MyCoach } from '../lib/coach/types';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());

async function ok<T = Record<string, never>>(response: APIResponse | Promise<APIResponse>, status = 200): Promise<T> {
  const res = await response;
  expect(res.status(), await res.text()).toBe(status);
  return (await res.json()) as T;
}

async function refused(response: Promise<APIResponse>, status: number, error: string) {
  const res = await response;
  expect({ status: res.status(), body: await res.json() }).toEqual({ status, body: { error } });
}

test('código, conexión, check-in, mensajes y fin de la conexión', async ({ browser }) => {
  test.setTimeout(120_000);
  const coach = await newAccount(browser);
  const ana = await newAccount(browser);
  const third = await newAccount(browser);
  const [boss, mine, other] = [coach.page.request, ana.page.request, third.page.request];
  const codeOf = async (api: typeof boss) => (await ok<{ code: string }>(api.get('/api/coach/code'))).code;

  // El código: se crea una vez, se cambia y el viejo deja de servir.
  const old = await codeOf(boss);
  expect(old).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
  expect(await codeOf(boss)).toBe(old);
  const { code } = await ok<{ code: string }>(boss.post('/api/coach/code'));
  expect(code).not.toBe(old);
  await refused(mine.post('/api/coach/peek', { data: { code: old } }), 404, 'code_not_found');
  await refused(mine.post('/api/coach/mine', { data: { code: old } }), 404, 'code_not_found');
  await refused(boss.post('/api/coach/peek', { data: { code } }), 400, 'own_code');
  await refused(boss.post('/api/coach/mine', { data: { code } }), 400, 'own_code');
  await refused(mine.post('/api/coach/peek', { data: { code: 'corto' } }), 400, 'invalid_input');

  // Ver de quién es y aceptar, escrito a mano.
  const typed = `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase();
  const { name } = await ok<{ name: string }>(mine.post('/api/coach/peek', { data: { code: typed } }));
  expect(name).toBeTruthy();
  expect(await ok<MyCoach>(mine.get('/api/coach/mine'))).toEqual({ coach: null, checkIn: null, reviews: [], messages: [] });
  const joined = await ok<MyCoach>(mine.post('/api/coach/mine', { data: { code: typed } }), 201);
  expect(joined).toEqual({ coach: { name, day: null }, checkIn: null, reviews: [], messages: [] });
  await refused(mine.post('/api/coach/mine', { data: { code: await codeOf(other) } }), 409, 'has_coach');

  // Algo que el coach deba ver: un peso y un entreno de una rutina.
  await ok(mine.post('/api/weight', { data: { logDate: today(), weightKg: 82.4 } }), 201);
  const { exercises } = await ok<{ exercises: { id: string; name: string }[] }>(mine.get('/api/exercises'));
  const { template } = await ok<{ template: { id: string } }>(
    mine.post('/api/templates', {
      data: { name: 'Prueba', folder: '', exercises: [{ exercise_id: exercises[0].id, position: 0 }] },
    }),
    201,
  );
  const { session } = await ok<{ session: { id: string } }>(
    mine.post('/api/sessions', { data: { clientId: randomUUID(), templateId: template.id } }),
    201,
  );
  await ok(
    mine.post(`/api/sessions/${session.id}/sets`, {
      data: { clientId: randomUUID(), exerciseId: exercises[0].id, setIndex: 0, weightKg: 100, reps: 5 },
    }),
    201,
  );
  await ok(mine.post(`/api/sessions/${session.id}/finish`, { data: {} }));

  const { clients } = await ok<{ clients: AthleteRow[] }>(boss.get('/api/coach/clients'));
  expect(clients).toEqual([
    { clientId: expect.any(String), name: expect.any(String), email: ana.email, day: null, state: null },
  ]);
  const id = clients[0].clientId;
  const base = `/api/coach/clients/${id}`;

  // El día: hoy, así que el check-in toca ya.
  const day = (new Date(`${today()}T00:00:00Z`).getUTCDay() + 6) % 7;
  await ok(boss.put(`${base}/day`, { data: { day } }));
  const asked = await ok<MyCoach>(mine.get('/api/coach/mine'));
  expect(asked.coach?.day).toBe(day);
  expect(asked.checkIn).toEqual({ due: today(), answers: null, energy: null });

  // La revisión de la semana recién contestada deja la energía marcada.
  await nutritionPlan(ana.page, ana.email, 7);
  const { review } = await ok<{ review: { nutrition: { id: string; week: number } } }>(mine.get('/api/review'));
  await ok(
    mine.post('/api/review', {
      data: {
        training: null,
        nutrition: { id: review.nutrition.id, week: review.nutrition.week },
        answers: { energy: 'fair', strength: 'same', adherence: 'most', hunger: 'ok', waterShift: false, signs: [] },
      },
    }),
    201,
  );
  expect((await ok<MyCoach>(mine.get('/api/coach/mine'))).checkIn?.energy).toBe('fair');

  // Contestar y corregir.
  const answers = { energy: 'good', soreness: 'some', stress: 'low' };
  const put = (data: object) => mine.put('/api/check-ins', { data });
  await refused(put({ due: '2026-01-01', answers }), 409, 'check_in_closed');
  await ok(put({ due: today(), answers: { ...answers, note: '  dormí poco  ' } }));
  await ok(put({ due: today(), answers: { ...answers, stress: 'high', note: ' ' } }));
  const corrected = { ...answers, stress: 'high' };
  expect((await ok<MyCoach>(mine.get('/api/coach/mine'))).checkIn?.answers).toEqual(corrected);
  expect((await ok<{ clients: AthleteRow[] }>(boss.get('/api/coach/clients'))).clients[0].state).toBe('answered');

  // Mensajes en los dos sentidos.
  await ok(boss.post(`${base}/messages`, { data: { id: randomUUID(), body: ' Buen trabajo. ' } }), 201);
  await ok(mine.post('/api/coach/mine/messages', { data: { id: randomUUID(), body: 'Gracias' } }), 201);
  // Reintentar el mismo no manda dos.
  const twice = { id: randomUUID(), body: 'Nos vemos' };
  for (const data of [twice, twice]) await ok(mine.post('/api/coach/mine/messages', { data }), 201);
  const thread = (await ok<MyCoach>(mine.get('/api/coach/mine'))).messages;
  expect(thread.map((m) => [m.body, m.mine])).toEqual([
    ['Buen trabajo.', false],
    ['Gracias', true],
    ['Nos vemos', true],
  ]);
  const { messages } = await ok<{ messages: MyCoach['messages'] }>(boss.get(`${base}/messages`));
  expect(messages.map((m) => m.mine)).toEqual([true, false, false]);

  const { athlete } = await ok<{ athlete: Athlete }>(boss.get(base));
  expect(athlete.week).toMatchObject({ workouts: 1, weightKg: 82.4, sleepHours: null, cardioMin: null });
  expect(athlete.sessions).toEqual([
    { id: session.id, date: today(), name: 'Rutina', sets: 1, volumeKg: 500, lifts: [{ name: exercises[0].name, sets: [{ kg: 100, reps: 5, rir: null }] }], reviewed: false },
  ]);
  expect(athlete.weeks).toEqual([{ due: today(), state: 'answered', answers: corrected }]);
  expect(athlete.messages).toHaveLength(3);

  // La revisión de un entreno le llega a quien entrena.
  await ok(boss.post(`${base}/review`, { data: { sessionId: session.id, feedback: 'Bajaste parejo', nextSessionNote: '102.5 kg' } }), 201);
  expect((await ok<MyCoach>(mine.get('/api/coach/mine'))).reviews).toMatchObject([
    { sessionId: session.id, feedback: 'Bajaste parejo', note: '102.5 kg' },
  ]);
  expect((await ok<{ athlete: Athlete }>(boss.get(base))).athlete.sessions[0].reviewed).toBe(true);

  // Una tercera cuenta no ve ni toca nada.
  await refused(other.get(base), 403, 'forbidden');
  await refused(other.get(`${base}/messages`), 403, 'forbidden');
  await refused(other.post(`${base}/messages`, { data: { id: randomUUID(), body: 'hola' } }), 403, 'forbidden');
  await refused(other.put(`${base}/day`, { data: { day: 1 } }), 403, 'forbidden');
  await refused(other.delete(base), 403, 'forbidden');
  await refused(other.post('/api/coach/mine/messages', { data: { id: randomUUID(), body: 'hola' } }), 403, 'forbidden');
  await refused(other.put('/api/check-ins', { data: { due: today(), answers } }), 403, 'forbidden');
  expect(await ok(other.get('/api/coach/clients'))).toEqual({ clients: [] });

  // Quien entrena termina: el coach deja de leer. Repetirlo no falla.
  await ok(mine.delete('/api/coach/mine'));
  await ok(mine.delete('/api/coach/mine'));
  await refused(boss.get(base), 403, 'forbidden');
  await refused(boss.get(`${base}/messages`), 403, 'forbidden');
  expect(await ok(boss.get('/api/coach/clients'))).toEqual({ clients: [] });

  // Volver con el código vigente conserva lo escrito; el día se elige de nuevo. Ahora termina el coach.
  const again = await ok<MyCoach>(mine.post('/api/coach/mine', { data: { code } }), 201);
  expect([again.coach?.day, again.messages.length]).toEqual([null, 3]);
  await ok(boss.delete(base));
  expect((await ok<MyCoach>(mine.get('/api/coach/mine'))).coach).toBeNull();
  await refused(boss.get(base), 403, 'forbidden');
});
