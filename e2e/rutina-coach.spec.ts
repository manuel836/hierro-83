/** El coach arma y manda una rutina y quien entrena decide, con la API simulada. */
import { expect, test, type Page } from '@playwright/test';
import type { Cell, RoutineDay } from '../lib/coach/routine';
import type { Athlete, MyCoach, RoutineDesk, RoutineOffer, RoutineSend } from '../lib/coach/types';
import { sessionServer } from './servidor-entreno';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const ID = '22222222-2222-4222-8222-222222222222';
const SQUAT = '55555555-5555-4555-8555-555555555555';
const PRESS = '66666666-6666-4666-8666-666666666666';
const PROGRAM = '77777777-7777-4777-8777-777777777777';

const cell = (kg: number | null, more: Partial<Cell> = {}): Cell => ({
  sets: 4, reps: 5, repsMax: null, kg, rir: 2, deload: false, ...more,
});

const sent: RoutineDay[] = [
  { weekday: 0, title: 'Pierna', exercises: [{ exerciseId: SQUAT, name: 'Sentadilla', restS: 180, notes: '', cells: [cell(100), cell(102.5), cell(105)] }] },
];

const desk = (more: Partial<RoutineDesk> = {}): RoutineDesk => ({
  sources: [{
    id: 't1',
    name: 'Pierna pesada',
    exercises: [
      { exerciseId: SQUAT, name: 'Sentadilla', sets: 4, repMin: 5, repMax: 5, rir: 2, restS: 180, notes: '' },
      { exerciseId: PRESS, name: 'Prensa de pierna', sets: null, repMin: null, repMax: null, rir: null, restS: null, notes: '' },
    ],
  }],
  lifts: { [SQUAT]: { last: { date: '2026-12-28', text: '100 kg × 5, 5, 5' }, maxKg: 120 } },
  current: null,
  sent: null,
  last: null,
  ...more,
});

const athlete: Athlete = {
  clientId: ID,
  name: 'Ana',
  email: 'ana@ejemplo.local',
  day: null,
  week: { workouts: 3, weightKg: 68, weightChangeKg: null, sleepHours: null, cardioMin: null, foodDays: 0, kcal: null, proteinG: null },
  weeks: [],
  sessions: [{
    id: 's1', date: '2026-12-29', name: 'Pierna', sets: 2, volumeKg: 900, reviewed: false,
    lifts: [
      { name: 'Sentadilla', asked: ['4 series: 5 × 100 kg'], sets: [{ kg: 90, reps: 5, rir: null }] },
      { name: 'Prensa de pierna', asked: ['3 series: 8–12 reps'], sets: [] },
    ],
  }],
  messages: [],
};

/** El coach. `box.down`: no hay red para mandar. */
async function coach(page: Page, start: RoutineDesk = desk()) {
  const box = { desk: start, down: false, posts: [] as RoutineSend[], deleted: false };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/exercises', (route) =>
    route.fulfill({ json: { exercises: [{ id: SQUAT, user_id: null, name: 'Sentadilla', muscle_groups: ['cuádriceps'], equipment: ['barra'], unilateral: false }] } }),
  );
  await page.route(`**/api/coach/clients/${ID}`, (route) => route.fulfill({ json: { athlete } }));
  await page.route(`**/api/coach/clients/${ID}/routine`, (route) => {
    const method = route.request().method();
    if (method === 'DELETE') {
      box.deleted = true;
      box.desk = { ...box.desk, sent: null };
      return route.fulfill({ json: { ok: true } });
    }
    if (method === 'POST') {
      box.posts.push(route.request().postDataJSON() as RoutineSend);
      if (box.down) return route.abort('failed');
      return route.fulfill({ status: 201, json: { ok: true } });
    }
    return route.fulfill({ json: { desk: box.desk } });
  });
  return box;
}

const offer = (more: Partial<RoutineOffer> = {}): RoutineOffer => ({
  id: 'o1',
  name: 'Fuerza enero',
  note: 'Cuida la profundidad.',
  weeks: 2,
  weekdays: [0, 3],
  days: [1, 2].flatMap((week) =>
    [1, 2].map((day) => ({
      week,
      day,
      title: day === 1 ? 'Pierna' : 'Empuje',
      prescription: [{ slug: SQUAT, name: 'Sentadilla', restS: 180, sets: [{ reps: 5, weightKg: 100 + week * 2.5 }] }],
    })),
  ),
  fromWeek: null,
  replaces: 'Mi rutina a la medida',
  ...more,
});

/** Quien entrena. */
async function mine(page: Page, routine: RoutineOffer | null) {
  const box = {
    mine: {
      coach: { name: 'Memo', day: 0 },
      checkIn: { due: '2026-12-28', answers: null, energy: null },
      routine,
      reviews: [],
      messages: [],
    } as MyCoach,
    answers: [] as { id: string; accept: boolean; startedOn: string }[],
  };
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/coach/mine', (route) => route.fulfill({ json: box.mine }));
  await page.route('**/api/coach/mine/routine', (route) => {
    box.answers.push(route.request().postDataJSON() as (typeof box.answers)[number]);
    box.mine = { ...box.mine, routine: null };
    return route.fulfill({ json: { programId: PROGRAM } });
  });
  return box;
}

const fits = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const sheet = page.getByRole('dialog').locator('.overflow-y-auto');
  if (await sheet.count()) expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
};
const day = (page: Page, name: string) => page.getByRole('group', { name: 'Días' }).getByRole('button', { name });
const sheet = (page: Page) => page.getByRole('dialog');
const preview = (page: Page) => page.getByRole('button', { name: 'Ver y mandar' }).click();
const mandar = (page: Page) => page.getByRole('button', { name: 'Mandar a Ana' }).click();

/** Nombre, lunes y los ejercicios de la rutina «Pierna pesada». */
async function fromMine(page: Page) {
  await page.goto(`/coach/${ID}/rutina`);
  await page.getByLabel('Nombre de la rutina').fill('Fuerza enero');
  await day(page, 'Lunes').click();
  await page.getByRole('button', { name: 'Usar una de mis rutinas' }).click();
  await sheet(page).getByRole('button', { name: /Pierna pesada/ }).click();
}

test('armar desde una rutina propia, con progresión y descarga, y mandar', async ({ page }) => {
  const box = await coach(page);
  await page.goto(`/coach/${ID}`);
  await page.getByRole('region', { name: 'Su rutina' }).getByRole('link', { name: 'Mandarle una rutina' }).click();
  await preview(page);
  await expect(page.getByText('Ponle un nombre a la rutina.')).toBeVisible();
  await expect(page.getByText('Elige al menos un día.')).toBeVisible();
  await page.getByLabel('Nombre de la rutina').fill('Fuerza enero');
  await day(page, 'Lunes').click();
  await preview(page);
  await expect(page.getByText('El lunes no tiene ejercicios.')).toBeVisible();
  await page.getByRole('button', { name: 'Usar una de mis rutinas' }).click();
  await sheet(page).getByRole('button', { name: /Pierna pesada/ }).click();
  await expect(page.getByRole('button', { name: /^Sentadilla 4 × 5 · peso sugerido · RIR 2/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Prensa de pierna 3 × 8–12 · peso sugerido/ })).toBeVisible();
  await fits(page);

  await page.getByRole('button', { name: /^Sentadilla/ }).click();
  await expect(sheet(page).getByText('100 kg × 5, 5, 5')).toBeVisible();
  await expect(sheet(page).getByText('120 kg')).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Yo lo pongo' }).click();
  await sheet(page).getByLabel('Peso (kg)').fill('100');
  await sheet(page).getByRole('button', { name: 'Subir más' }).click();
  await sheet(page).getByRole('switch', { name: 'Última semana de descarga' }).click();
  await expect(sheet(page).getByLabel('Kg, semana 3')).toHaveValue('105');
  await expect(sheet(page).getByLabel('Series, semana 4')).toHaveValue('2');
  await fits(page);
  await sheet(page).getByRole('button', { name: 'Listo' }).click();
  await expect(page.getByRole('button', { name: /^Sentadilla 4 × 5 · 100 → 105 kg · RIR 2 · con descarga/ })).toBeVisible();

  await preview(page);
  await expect(page.getByText('Semana 1 de 4')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Semana 1 · Lunes — Pierna pesada' })).toContainText('4 series: 5 × 100 kg');
  await fits(page);
  await page.getByLabel('Nota para Ana (opcional)').fill('Con calma.');
  await mandar(page);
  await expect(page).toHaveURL(`/coach/${ID}`);

  const squat = [cell(100), cell(102.5), cell(105), cell(95, { sets: 2, rir: 4, deload: true })];
  const press: Cell = { sets: 3, reps: 8, repsMax: 12, kg: null, rir: null, deload: false };
  expect(box.posts).toEqual([{
    id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    name: 'Fuerza enero',
    note: 'Con calma.',
    weeks: 4,
    days: [{
      weekday: 0,
      title: 'Pierna pesada',
      exercises: [
        { exerciseId: SQUAT, name: 'Sentadilla', restS: 180, notes: '', cells: squat },
        { exerciseId: PRESS, name: 'Prensa de pierna', restS: 120, notes: '', cells: [press, press, press, press] },
      ],
    }],
    update: null,
  }]);
  expect(await page.evaluate((id) => localStorage.getItem(`h83-rutina-${id}`), ID)).toBeNull();
});

test('corregir una semana a mano, avisar antes de pisarla y avisar del peso excesivo', async ({ page }) => {
  await coach(page);
  await page.goto(`/coach/${ID}/rutina`);
  await day(page, 'Martes').click();
  await page.getByRole('button', { name: 'Agregar ejercicio' }).click();
  await sheet(page).getByRole('button', { name: /Sentadilla/ }).click();
  await page.getByRole('button', { name: /^Sentadilla 3 × 8–12/ }).click();
  await sheet(page).getByRole('button', { name: 'Yo lo pongo' }).click();
  await sheet(page).getByLabel('Peso (kg)').fill('80');
  await sheet(page).getByLabel('Kg, semana 3').fill('130');
  await expect(sheet(page).getByText('La semana 3 pide un máximo de', { exact: false })).toContainText('y el suyo estimado es de 120. Revísalo.');
  await expect(sheet(page).getByLabel('Kg, semana 2')).toHaveValue('80');

  page.once('dialog', (dialog) => {
    expect(dialog.message()).toContain('Corregiste semanas a mano');
    void dialog.dismiss();
  });
  await sheet(page).getByLabel('Series', { exact: true }).fill('5');
  await expect(sheet(page).getByLabel('Kg, semana 3')).toHaveValue('130');
  await expect(sheet(page).getByLabel('Series, semana 1')).toHaveValue('3');
  await sheet(page).getByRole('button', { name: 'Listo' }).click();
  // Avisa en la lista, pero deja seguir.
  await expect(page.getByText('La semana 3 pide un máximo de', { exact: false })).toBeVisible();
  await fits(page);

  // Más semanas no borran lo corregido.
  await page.getByRole('button', { name: 'Una semana más' }).click();
  await page.getByRole('button', { name: /^Sentadilla/ }).click();
  await expect(sheet(page).getByLabel('Kg, semana 3')).toHaveValue('130');
  await expect(sheet(page).getByLabel('Kg, semana 5')).toHaveValue('80');
  page.once('dialog', (dialog) => void dialog.accept());
  await sheet(page).getByLabel('Series', { exact: true }).fill('5');
  await expect(sheet(page).getByLabel('Kg, semana 3')).toHaveValue('80');
  await expect(sheet(page).getByLabel('Series, semana 5')).toHaveValue('5');
});

test('el borrador sobrevive a recargar y se puede tirar', async ({ page }) => {
  await coach(page);
  await fromMine(page);
  await page.reload();
  await expect(page.getByText('Tienes un borrador de «Fuerza enero» sin mandar.')).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Seguir con él' }).click();
  await expect(page.getByLabel('Nombre de la rutina')).toHaveValue('Fuerza enero');
  await expect(page.getByRole('button', { name: /^Sentadilla 4 × 5/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Empezar de cero' }).click();
  await expect(page.getByLabel('Nombre de la rutina')).toHaveValue('');
});

test('sin red no se pierde y el reintento lleva el mismo id', async ({ page }) => {
  const box = await coach(page);
  box.down = true;
  await fromMine(page);
  await preview(page);
  await mandar(page);
  await expect(page.getByText('No se mandó. Revisa tu conexión', { exact: false })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Seguir con él' }).click();
  box.down = false;
  await preview(page);
  await mandar(page);
  await expect(page).toHaveURL(`/coach/${ID}`);
  expect(box.posts).toHaveLength(2);
  expect(box.posts[1]).toEqual(box.posts[0]);
});

test('cambiar lo que falta: lo empezado y los días no se tocan', async ({ page }) => {
  const current = { programId: PROGRAM, name: 'Fuerza enero', weeks: 3, doneDays: 1, totalDays: 3, fromWeek: 2, days: sent };
  const box = await coach(page, desk({ current }));
  await page.goto(`/coach/${ID}`);
  const card = page.getByRole('region', { name: 'Su rutina' });
  await expect(card.getByText('Lleva 1 de 3 entrenos')).toBeVisible();
  await fits(page);
  await card.getByRole('link', { name: 'Cambiar lo que falta' }).click();
  await expect(page.getByText('Para cambiar los días, manda una rutina nueva.')).toBeVisible();
  await expect(day(page, 'Lunes')).toBeDisabled();
  await page.getByRole('button', { name: /^Sentadilla 4 × 5 · 102.5 → 105 kg/ }).click();
  await expect(sheet(page).getByText('Semana 1 (ya empezó): 4 series: 5 × 100 kg')).toBeVisible();
  await expect(sheet(page).getByLabel('Kg, semana 1')).toHaveCount(0);
  await sheet(page).getByLabel('Peso (kg)').fill('107.5');
  await fits(page);
  await sheet(page).getByRole('button', { name: 'Listo' }).click();
  await preview(page);
  await expect(page.getByText('Semana 2 de 3')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Semana anterior' })).toBeDisabled();
  await mandar(page);
  await expect(page).toHaveURL(`/coach/${ID}`);
  expect(box.posts[0].update).toEqual({ programId: PROGRAM, fromWeek: 2 });
  expect(box.posts[0].days[0].exercises[0].cells).toEqual([cell(100), cell(107.5), cell(110)]);
});

test('retirar la que mandó y saber que no empezó otra', async ({ page }) => {
  const box = await coach(page, desk({
    sent: { id: 'x', name: 'Fuerza enero', at: '2026-12-30T18:00:00.000Z', update: false },
    last: { name: 'Volumen', status: 'declined' },
  }));
  await page.goto(`/coach/${ID}`);
  const card = page.getByRole('region', { name: 'Su rutina' });
  await expect(card.getByText('Le mandaste Fuerza enero. Todavía no contesta.')).toBeVisible();
  page.once('dialog', (dialog) => void dialog.accept());
  await card.getByRole('button', { name: 'Retirarla' }).click();
  await expect(card.getByText('No empezó Volumen.')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Retirarla' })).toHaveCount(0);
  expect(box.deleted).toBe(true);
  await fits(page);
});

test('lo que pidió contra lo que hizo', async ({ page }) => {
  await coach(page);
  await page.goto(`/coach/${ID}`);
  await page.getByRole('button', { name: /29 dic( 2026)? · Pierna/ }).click();
  const list = sheet(page).getByRole('list', { name: 'Lo que hizo' });
  await expect(list.getByRole('listitem').first()).toContainText('Tenía previsto: 4 series: 5 × 100 kgHizo: 90 kg × 5');
  await expect(list.getByRole('listitem').last()).toContainText('No lo hizo');
  await fits(page);
});

test('verla completa y empezarla, con el check-in a la vista', async ({ page }) => {
  const box = await mine(page, offer());
  await page.goto('/ajustes/coach');
  const card = page.getByRole('region', { name: 'Rutina de tu coach' });
  await expect(card.getByRole('heading', { name: 'Memo te mandó una rutina' })).toBeVisible();
  await expect(card.getByText('2 semanas · lunes y jueves')).toBeVisible();
  await expect(card.getByText('Cuida la profundidad.')).toBeVisible();
  await expect(card.getByText('Tu programa «Mi rutina a la medida» se archiva; no se borra.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Check-in' })).toBeVisible();
  await card.getByRole('button', { name: 'Semana siguiente' }).click();
  await expect(card.getByRole('article', { name: 'Semana 2 · Lunes — Pierna' })).toContainText('5 × 105 kg');
  await expect(card.getByRole('article', { name: 'Semana 2 · Jueves — Empuje' })).toBeVisible();
  await fits(page);
  await card.getByRole('button', { name: 'Empezarla' }).click();
  await expect(page).toHaveURL(`/programas/${PROGRAM}`);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  expect(box.answers).toEqual([{ id: 'o1', accept: true, startedOn: today }]);
});

test('ahora no, con confirmación; y si ya la retiró, lo dice', async ({ page }) => {
  const box = await mine(page, offer({ fromWeek: 2, replaces: null }));
  await page.goto('/ajustes/coach');
  const card = page.getByRole('region', { name: 'Rutina de tu coach' });
  await expect(card.getByRole('heading', { name: 'Memo cambió lo que falta de tu rutina' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Usar los cambios' })).toBeVisible();
  page.once('dialog', (dialog) => void dialog.dismiss());
  await card.getByRole('button', { name: 'Ahora no' }).click();
  expect(box.answers).toEqual([]);
  page.once('dialog', (dialog) => void dialog.accept());
  await card.getByRole('button', { name: 'Ahora no' }).click();
  await expect(card).toHaveCount(0);
  expect(box.answers[0].accept).toBe(false);

  box.mine = { ...box.mine, routine: offer() };
  await page.reload();
  await page.route('**/api/coach/mine/routine', (route) => {
    box.mine = { ...box.mine, routine: null };
    return route.fulfill({ status: 409, json: { error: 'routine_closed' } });
  });
  await card.getByRole('button', { name: 'Empezarla' }).click();
  await expect(page.getByText('Tu coach la retiró o ya cambió.')).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('Hoy avisa que hay una rutina', async ({ page }) => {
  await mine(page, offer());
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  await page.route('**/api/today', (route) =>
    route.fulfill({
      json: {
        today: {
          date, name: '', openSession: null, program: null, weekReview: { status: 'none', areas: [] }, silent: false, goals: [],
          week: [{ date, trained: false }], streakWeeks: 0, weight: null,
          nutrition: { totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2600, proteinG: 200, carbsG: 250, fatG: 80 }, status: 'empty' },
        },
      },
    }),
  );
  await page.goto('/hoy');
  const card = page.getByRole('region', { name: 'Tu coach' });
  await expect(card.getByText('Memo te mandó una rutina')).toBeVisible();
  await fits(page);
  await card.getByRole('link', { name: 'Verla' }).click();
  const sent = page.getByRole('region', { name: 'Rutina de tu coach' });
  await sent.getByRole('button', { name: 'Empezarla' }).click();
  await expect(page).toHaveURL(`/programas/${PROGRAM}`);
  // Ya contestada, no vuelve a salir aunque lo del coach no llegue.
  await page.route('**/api/coach/mine', (route) => route.abort('failed'));
  await page.goto('/hoy');
  await expect(page.getByRole('region', { name: 'Nutrición de hoy' })).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('al terminar la del coach puede esperar la siguiente o armar la suya', async ({ page }) => {
  await mine(page, null);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
  await page.route('**/api/today', (route) =>
    route.fulfill({
      json: {
        today: {
          date, name: '', openSession: null, weekReview: { status: 'none', areas: [] }, silent: false, goals: [],
          program: { id: PROGRAM, slug: 'coach', name: 'Fuerza enero', weeks: 2, config: null, nextDay: null, nextOn: null },
          week: [{ date, trained: false }], streakWeeks: 0, weight: null,
          nutrition: { totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2600, proteinG: 200, carbsG: 250, fatG: 80 }, status: 'empty' },
        },
      },
    }),
  );
  await page.goto('/hoy');
  const card = page.getByRole('region', { name: 'Entreno de hoy' });
  await expect(card.getByText('Si tienes coach, te puede mandar la siguiente.', { exact: false })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Crear mi rutina' })).toBeVisible();

  const day = { id: 'd1', week: 1, day: 1, title: 'Pierna', prescription: [], status: 'done', sessionId: null };
  await page.route(`**/api/programs/${PROGRAM}`, (route) =>
    route.fulfill({
      json: { program: { id: PROGRAM, slug: 'coach', name: 'Fuerza enero', weeks: 1, status: 'active', startedOn: date, config: null }, days: [day] },
    }),
  );
  await page.goto(`/programas/${PROGRAM}`);
  await expect(page.getByText('Terminaste. Si tienes coach, te puede mandar la siguiente.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Siguiente ciclo' })).toHaveCount(0);
});

test('una molestia solo se le manda al coach si toca el botón', async ({ page }) => {
  await sessionServer(page);
  const messages: { id: string; body: string }[] = [];
  await page.route('**/api/coach/mine', (route) => route.fulfill({ json: { coach: { name: 'Memo', day: null } } }));
  await page.route('**/api/coach/mine/messages', (route) => {
    messages.push(route.request().postDataJSON() as (typeof messages)[number]);
    return messages.length === 1 ? route.abort('failed') : route.fulfill({ status: 201, json: { message: {} } });
  });
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Empezar' }).click();
  const field = (name: string) => page.getByLabel(`${name}, serie 1 de Sentadilla trasera con barra`, { exact: true });
  await field('Peso en kg').fill('100');
  await field('Repeticiones').fill('5');
  await page.getByRole('button', { name: 'Guardar serie' }).first().click();
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  const answer = (group: string, name: string) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
  await answer('Esfuerzo', 'En su punto');
  await answer('Energía', 'Buena');
  await answer('¿Alguna molestia?', 'Sí');
  await answer('¿Dónde?', 'Rodilla');
  await answer('Intensidad, de 0 a 10', '5');
  await page.getByRole('button', { name: 'Guardar respuestas' }).click();
  const card = page.getByRole('region', { name: 'Contárselo a tu coach' });
  await expect(card.getByText('Me molestó la rodilla (5 de 10) en el entreno de hoy.')).toBeVisible();
  await fits(page);
  expect(messages).toEqual([]);
  await card.getByRole('button', { name: 'Mandárselo' }).click();
  await expect(card.getByText('No se envió.', { exact: false })).toBeVisible();
  await card.getByRole('button', { name: 'Mandárselo' }).click();
  await expect(card.getByText('Se lo mandaste a Memo.')).toBeVisible();
  expect(messages.map((m) => m.body)).toEqual(Array(2).fill('Me molestó la rodilla (5 de 10) en el entreno de hoy.'));
  expect(messages[1].id).toBe(messages[0].id);
});

test('alargar cuando solo falta la descarga no copia la descarga', async ({ page }) => {
  const light = cell(95, { sets: 2, rir: 4, deload: true });
  const days: RoutineDay[] = [
    { weekday: 0, title: 'Pierna', exercises: [{ exerciseId: SQUAT, name: 'Sentadilla', restS: 180, notes: '', cells: [cell(100), cell(102.5), cell(105), light] }] },
  ];
  const box = await coach(page, desk({ current: { programId: PROGRAM, name: 'Fuerza', weeks: 4, doneDays: 3, totalDays: 4, fromWeek: 4, days } }));
  await page.goto(`/coach/${ID}/rutina?cambiar=1`);
  await page.getByRole('button', { name: /una semana más|Más semanas/i }).click();
  await preview(page);
  await mandar(page);
  await expect.poll(() => box.posts.length).toBe(1);
  expect(box.posts[0].days[0].exercises[0].cells).toEqual([cell(100), cell(102.5), cell(105), light, cell(105)]);
});
