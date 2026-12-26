/** Contar cómo entrenas y recibir esa rutina, con la API simulada. */
import { expect, test, type Page } from '@playwright/test';
import type { Understood } from '../lib/ai/understood';
import type { PlannerAnswers } from '../lib/planner/types';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const item = (field: string, step: string, label: string, said: string, value: unknown, always = false): Understood =>
  ({ field, step, label, said, value, always });
/** Lo que contó: de sábado a jueves, con cuatro días repartidos. */
const TOLD = [
  item('experience', 'experience', 'Experiencia', 'De 2 a 5 años', 'intermediate'),
  item('daysPerWeek', 'days', 'Días por semana', '6 días', 6),
  item('weekdays', 'weekdays', 'Qué días', 'Lunes, martes, miércoles, jueves, sábado y domingo', [0, 1, 2, 3, 5, 6]),
  item(
    'dayFocus', 'split', 'Qué toca cada día',
    'Martes: cuádriceps\nMiércoles: pecho\nJueves: espalda\nSábado: femoral y glúteo\nLunes y domingo: los elijo yo',
    [
      { day: 1, groups: ['cuádriceps'] },
      { day: 2, groups: ['pecho'] },
      { day: 3, groups: ['espalda'] },
      { day: 5, groups: ['isquiotibiales', 'glúteos'] },
    ],
  ),
];
const LAST: PlannerAnswers = {
  goal: 'hypertrophy', experience: 'advanced', daysPerWeek: 4, minutes: 75, equipment: 'gym', age: '40-59', recovery: 'fair',
  currentVolume: '11-18', priorities: ['espalda'], soreAreas: [], excluded: [], unavailable: [], missingStations: [], favorites: [],
  weekdays: [0, 1, 3, 4], split: 'upper-lower', method: 'auto', reps: 'low', tools: 'mixed', supersets: false, phase: 'surplus',
  otherSport: 'none', volumePreference: 'normal',
};

async function open(page: Page, { last = null, items = TOLD, missedDays = false }: { last?: PlannerAnswers | null; items?: Understood[]; missedDays?: boolean } = {}) {
  const sent: Record<string, any>[] = [];
  await page.route(/\/api\//, (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    if (request.method() === 'POST') {
      if (url === '/api/ai/case') return route.fulfill({ json: { left: 5, items, ...(missedDays && { missedDays }) } });
      sent.push({ url, ...request.postDataJSON() });
      return route.fulfill({ status: 201, json: { program: { id: 'p1' } } });
    }
    if (url === '/api/ai') return route.fulfill({ json: { available: true, allowed: true } });
    if (url === '/api/planner') {
      return route.fulfill({ json: { start: { gym: { unavailable: [], missingStations: [] }, last, maxes: {} } } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/programas/personal');
  await expect(page.getByRole('heading', { name: '¿Qué quieres lograr?' })).toBeVisible();
  return sent;
}
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Cuéntame tu caso' });
async function tell(page: Page) {
  await page.getByRole('button', { name: /Prefieres contármelo/ }).click();
  await sheet(page).getByLabel('Con tus palabras').fill('De sábado a jueves. Martes cuádriceps, miércoles pecho…');
  await sheet(page).getByRole('button', { name: 'Entender' }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Lo entendí así' })).toBeFocused();
}
const title = (page: Page, name: string | RegExp) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const day = (page: Page, name: RegExp) => page.locator('details').filter({ has: page.locator('summary', { hasText: name }) });
/** Por qué sigue preguntando. */
const notice = (page: Page) => page.getByText(/Ya anoté lo que me contaste/);
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('persona nueva: le pregunta solo lo indispensable y le da la rutina que contó', async ({ page }) => {
  const sent = await open(page);
  await tell(page);
  const row = sheet(page).getByRole('listitem').filter({ hasText: 'Qué toca cada día' });
  await expect(row).toContainText('Miércoles: pecho');
  await expect(row).toContainText('Lunes y domingo: los elijo yo');
  await expect(sheet(page)).toContainText('Lo que no esté aquí, no lo entendí');
  await expect(sheet(page)).toContainText(
    'solo te preguntaré qué quieres lograr, cuánto tiempo tienes, dónde entrenas, si algo te molesta y tu edad, y lo de tu salud',
  );
  expect(await wide(page)).toBe(0);
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();

  // Se queda en la primera pregunta, y dice por qué.
  await expect(notice(page)).toContainText('Solo me falta esto');
  await expect(page.getByText('1 de 7')).toBeVisible();
  await page.getByRole('button', { name: /Ganar músculo/ }).click();
  await title(page, '¿Cuánto tiempo por entreno?');
  await expect(page.getByText('2 de 7')).toBeVisible();
  await page.getByRole('button', { name: '60 min' }).click();
  await title(page, '¿Dónde entrenas?');
  await page.getByRole('button', { name: /En un gimnasio/ }).click();
  await title(page, '¿Alguna molestia al entrenar?');
  // Regresar vuelve a lo que ya vio, no al cuestionario entero.
  await page.getByRole('button', { name: 'Pregunta anterior' }).click();
  await title(page, '¿Dónde entrenas?');
  await page.getByRole('button', { name: /En un gimnasio/ }).click();
  await page.getByRole('button', { name: 'Ninguna' }).click();
  await title(page, '¿Qué edad tienes?');
  await page.getByRole('button', { name: '18 a 39' }).click();
  await title(page, 'Por tu seguridad');
  await expect(notice(page)).toContainText('Esto es lo último');
  await expect(page.getByText('6 de 7')).toBeVisible();
  await page.getByRole('button', { name: 'Nada de esto' }).click();

  await title(page, 'Tu rutina está lista');
  const week = await page.locator('details > summary').filter({ hasText: /ejercicio/ }).allInnerTexts();
  expect(week.map((text) => text.split('\n')[0].replace(/\s+/g, ' ').trim())).toEqual([
    expect.stringMatching(/^Lunes · /),
    'Martes · Cuádriceps',
    'Miércoles · Pecho',
    'Jueves · Espalda',
    'Sábado · Femoral y glúteo',
    expect.stringMatching(/^Domingo · /),
  ]);
  // Solo los que no dijo.
  expect(week.map((text) => /lo elegí yo/.test(text))).toEqual([true, false, false, false, false, true]);
  expect(await wide(page)).toBe(0);

  await page.getByRole('button', { name: 'Empezar esta rutina' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].answers).toMatchObject({
    goal: 'hypertrophy', daysPerWeek: 6, minutes: 60, weekdays: [0, 1, 2, 3, 5, 6],
    dayFocus: [
      { day: 1, groups: ['cuádriceps'] },
      { day: 2, groups: ['pecho'] },
      { day: 3, groups: ['espalda'] },
      { day: 5, groups: ['isquiotibiales', 'glúteos'] },
    ],
  });
});

test('quien ya tenía rutina: una pregunta de salud y su rutina nueva', async ({ page }) => {
  await open(page, { last: LAST, items: TOLD.slice(1) });
  await tell(page);
  await expect(sheet(page)).toContainText('Con esto armo tu rutina. Antes, solo una pregunta de salud.');
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await title(page, 'Por tu seguridad');
  await expect(page.getByText('1 de 2')).toBeVisible();
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  await title(page, 'Tu rutina está lista');
  await expect(day(page, /Miércoles · Pecho/)).toBeVisible();
  // Lo de la rutina anterior que no volvió a decir se enseña, no se esconde.
  const assumed = day(page, /Lo que supuse/);
  await assumed.locator('summary').click();
  await expect(assumed.getByRole('button', { name: /Tiempo por entreno 75 min/ })).toBeVisible();
  await expect(assumed.getByRole('button', { name: /Repeticiones Pesadas/ })).toBeVisible();
  await expect(assumed.getByRole('button', { name: /Qué días|División/ })).toHaveCount(0);
  // Corregir una cosa regresa directo a la rutina, sin repetir lo de salud.
  await assumed.getByRole('button', { name: /Tiempo por entreno/ }).click();
  await title(page, '¿Cuánto tiempo por entreno?');
  await expect(page.getByText(/^\d+ de \d+$/)).toHaveCount(0);
  await page.getByRole('button', { name: '45 min' }).click();
  await title(page, 'Tu rutina está lista');
  await day(page, /Lo que supuse/).locator('summary').click();
  await expect(page.getByRole('button', { name: /Tiempo por entreno 45 min/ })).toBeVisible();
  // Y si solo quería ver, también regresa.
  await page.getByRole('button', { name: /Repeticiones/ }).click();
  await title(page, '¿Qué series disfrutas más?');
  await page.getByRole('button', { name: 'Pregunta anterior' }).click();
  await title(page, 'Tu rutina está lista');
  await day(page, /Lo que supuse/).locator('summary').click();
  await page.getByRole('button', { name: 'Revisar todas las preguntas' }).click();
  await title(page, '¿Qué quieres lograr?');
  await expect(page.getByText('1 de 23')).toBeVisible();
});

test('lo que se juntó con su rutina anterior se enseña completo', async ({ page }) => {
  const last: PlannerAnswers = {
    ...LAST, goal: 'powerlifting', soreAreas: ['shoulder'],
    powerlifting: {
      maxes: { squat: 150, 'bench-press': 100, deadlift: 190 }, focus: 'bench-press', stickingPoint: 'middle',
      deadliftStyle: 'sumo', meetDate: '2027-06-12',
    },
  };
  await page.clock.setFixedTime(new Date('2026-12-26T12:00:00-06:00'));
  await open(page, {
    last,
    items: [item('soreAreas', 'sore', 'Molestias', 'Rodilla', ['knee']), item('squat', 'maxes', 'Sentadilla', '155 kg', '155', true)],
  });
  await tell(page);
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  await title(page, 'Tu rutina está lista');
  const assumed = day(page, /Lo que supuse/);
  await assumed.locator('summary').click();
  for (const name of [
    'Molestias Hombro y rodilla',
    'Tus máximos Sentadilla 155 kg, Press de banca 100 kg, Peso muerto 190 kg',
    'Dónde se te atora A la mitad',
    'Competencia 12 de junio de 2027',
    'Qué días Lunes, martes, jueves y viernes',
  ]) {
    await expect(assumed.getByRole('button', { name, exact: true })).toBeVisible();
  }
  expect(await wide(page)).toBe(0);
});

test('cambiar qué toca un día no mueve los que pidió', async ({ page }) => {
  await open(page, { last: LAST, items: TOLD.slice(1) });
  await tell(page);
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  const monday = day(page, /Lunes ·/);
  await monday.getByRole('button', { name: 'Cambiar qué toca el lunes' }).click();
  const picker = page.getByRole('dialog', { name: '¿Qué entrenas el lunes?' });
  // Viene puesto lo que ya toca; este día no lo pidió, así que no ofrece dejárselo a la app.
  await expect(picker.getByRole('button', { pressed: true }).first()).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Elige tú por mí' })).toHaveCount(0);
  for (const on of await picker.getByRole('button', { pressed: true }).all()) await expect(on).toBeEnabled();
  while (await picker.getByRole('button', { pressed: true }).count()) {
    await picker.getByRole('button', { pressed: true }).first().click();
  }
  await expect(picker.getByRole('button', { name: 'Usar en el lunes' })).toBeDisabled();
  await picker.getByRole('button', { name: 'Hombros' }).click();
  await picker.getByRole('button', { name: 'Tríceps' }).click();
  expect(await wide(page)).toBe(0);
  await picker.getByRole('button', { name: 'Usar en el lunes' }).click();
  await expect(picker).toHaveCount(0);
  await expect(day(page, /Lunes · Hombros y tríceps/)).toBeVisible();
  await expect(day(page, /Lunes ·/)).not.toContainText('lo elegí yo');
  for (const name of [/Martes · Cuádriceps/, /Miércoles · Pecho/, /Jueves · Espalda/, /Sábado · Femoral y glúteo/]) {
    await expect(day(page, name)).toBeVisible();
  }
  await expect(day(page, /Domingo ·/)).toContainText('lo elegí yo');
  // Y se le puede devolver a la app.
  await day(page, /Lunes ·/).getByRole('button', { name: 'Cambiar qué toca el lunes' }).click();
  await picker.getByRole('button', { name: 'Elige tú por mí' }).click();
  await expect(day(page, /Lunes ·/)).toContainText('lo elegí yo');
});

test('si la semana la repartió la app, cambiar un día deja los demás como estaban', async ({ page }) => {
  await open(page, { last: LAST, items: [item('minutes', 'minutes', 'Tiempo por entreno', '60 min', 60)] });
  await tell(page);
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  await expect(day(page, /Lunes · Torso A/)).toBeVisible();
  await day(page, /Lunes ·/).getByRole('button', { name: 'Cambiar qué toca el lunes' }).click();
  const picker = page.getByRole('dialog', { name: '¿Qué entrenas el lunes?' });
  for (const name of ['Espalda', 'Bíceps', 'Tríceps']) await picker.getByRole('button', { name }).click();
  await picker.getByRole('button', { name: 'Usar en el lunes' }).click();
  for (const name of [/Lunes · Pecho y hombros/, /Martes · Pierna A/, /Jueves · Torso/, /Viernes · Pierna B/]) {
    await expect(day(page, name)).toBeVisible();
  }
});

test('si no se pudo leer qué toca cada día, lo dice; y con días que faltan, se piden', async ({ page }) => {
  await open(page, {
    last: LAST,
    missedDays: true,
    items: [
      item('daysPerWeek', 'days', 'Días por semana', '5 días', 5),
      item('weekdays', 'weekdays', 'Qué días', 'Lunes y viernes', [0, 4], true),
      item('dayFocus', 'split', 'Qué toca cada día', 'Lunes: espalda\nViernes: pierna', [
        { day: 0, groups: ['espalda'] },
        { day: 4, groups: ['cuádriceps', 'isquiotibiales', 'glúteos', 'pantorrillas'] },
      ]),
    ],
  });
  await tell(page);
  await expect(sheet(page).getByRole('alert')).toContainText('No alcancé a entender qué toca cada día');
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await title(page, '¿Qué días?');
  await expect(page.getByRole('button', { name: 'Lunes' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Llevas 2 de 5' })).toBeDisabled();
  for (const name of ['Martes', 'Miércoles', 'Sábado']) await page.getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await title(page, 'Por tu seguridad');
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  await expect(day(page, /Lunes · Espalda/)).toBeVisible();
  await expect(day(page, /Viernes · Pierna/)).toBeVisible();
});

test('si se sale a la mitad, al volver sigue en lo que faltaba', async ({ page }) => {
  await open(page);
  await tell(page);
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await page.getByRole('button', { name: /Ganar músculo/ }).click();
  await title(page, '¿Cuánto tiempo por entreno?');
  await page.reload();
  await title(page, '¿Cuánto tiempo por entreno?');
  await page.getByRole('button', { name: 'Pregunta anterior' }).click();
  await title(page, '¿Qué quieres lograr?');
  await expect(page.getByRole('button', { name: /Me lo cuentas de otra forma/ })).toBeVisible();
});

test('al cambiar cuántos días entrena, solo elige los que faltan', async ({ page }) => {
  await open(page, { last: LAST, items: [item('minutes', 'minutes', 'Tiempo por entreno', '60 min', 60)] });
  await tell(page);
  await sheet(page).getByRole('button', { name: 'Armar mi rutina' }).click();
  await page.getByRole('button', { name: 'Nada de esto' }).click();
  await day(page, /Lo que supuse/).locator('summary').click();
  await page.getByRole('button', { name: /Días por semana 4 días/ }).click();
  await page.getByRole('button', { name: '5 días' }).click();
  await title(page, '¿Qué días?');
  // Si se arrepiente a la mitad, la rutina queda como estaba y no con respuestas a medias.
  await page.getByRole('button', { name: 'Pregunta anterior' }).click();
  await title(page, '¿Cuántos días por semana?');
  await page.getByRole('button', { name: 'Pregunta anterior' }).click();
  await title(page, 'Tu rutina está lista');
  await expect(day(page, /Viernes · Pierna B/)).toBeVisible();
  await day(page, /Lo que supuse/).locator('summary').click();
  await page.getByRole('button', { name: /Días por semana 4 días/ }).click();
  await page.getByRole('button', { name: '5 días' }).click();
  await expect(page.getByRole('button', { name: 'Llevas 4 de 5' })).toBeDisabled();
  await page.getByRole('button', { name: 'Sábado' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await title(page, 'Tu rutina está lista');
  await expect(day(page, /Sábado ·/)).toBeVisible();
});

test('el cuestionario completo sigue igual para quien no quiere contar', async ({ page }) => {
  await open(page);
  await expect(page.getByText('1 de 23')).toBeVisible();
  await page.getByRole('button', { name: /Ganar músculo/ }).click();
  await title(page, '¿Cuánto llevas entrenando?');
  await expect(page.getByText('2 de 23')).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'De 2 a 5 años' }).click();
  await page.getByRole('button', { name: 'Todo por igual' }).click();
  await title(page, '¿Cuántas series haces hoy?');
  await page.getByRole('button', { name: 'Pregunta anterior' }).click();
  await title(page, '¿Qué quieres hacer crecer más?');
});

test.describe('al entrenarla', () => {
  /** Descansa los jueves; cada sesión tiene su día. */
  const config = { trainingMax: {}, roundTo: 2.5, cycle: 1, weekdays: [6, 0, 1, 2, 4, 5] };
  const session = (day: number, title: string) => ({
    id: `d${day}`, week: 1, day, title, status: 'pending', sessionId: null,
    prescription: [{ slug: 'squat', name: 'Sentadilla', sets: [{ reps: 6, repsMax: 10, weightKg: null, rir: 2 }], restS: 150 }],
  });
  async function hoy(page: Page, next: object, nextOn: string | null, trained = false) {
    const today = '2026-12-27';
    await page.clock.setFixedTime(new Date(`${today}T12:00:00-06:00`));
    const program = {
      id: '11111111-1111-4111-8111-111111111111', slug: 'personal-hipertrofia', name: 'Hipertrofia · 6 días', weeks: 6, status: 'active',
      startedOn: '2026-12-26', config, totalDays: 36, doneDays: 0, nextDay: next, nextOn,
    };
    const days = [session(1, 'Hombros y brazos'), session(2, 'Espalda'), session(3, 'Pierna')];
    if (nextOn === today) {
      Object.assign(program, { coming: days.map((day, i) => ({ day, on: `2026-12-${27 + i}` })) });
    }
    await page.route(/\/api\//, (route) => {
      const url = new URL(route.request().url()).pathname;
      if (url === '/api/today') {
        return route.fulfill({
          json: {
            today: {
              date: today, name: '', openSession: null, program, weekReview: { status: 'none', areas: [] }, silent: false, goals: [], streakWeeks: 0, weight: null,
              week: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${21 + i}`, trained: trained && i === 6 })),
              nutrition: { totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2500, proteinG: 160, carbsG: 300, fatG: 70 }, status: 'empty' },
            },
          },
        });
      }
      if (url === `/api/programs/${program.id}`) return route.fulfill({ json: { program, days, nextDayId: 'd2' } });
      if (url === '/api/programs') return route.fulfill({ json: { active: program, catalog: [], past: [] } });
      return route.fulfill({ json: {} });
    });
    await page.goto('/hoy');
    return program.id;
  }
  const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();

  test('Hoy dice lo de hoy, o qué día toca lo que sigue', async ({ page }) => {
    await hoy(page, session(1, 'Hombros y brazos'), '2026-12-27');
    await title(page, 'Hombros y brazos');
    await page.unrouteAll();
    await hoy(page, session(2, 'Espalda'), '2026-12-28', true);
    await title(page, 'Mañana: Espalda');
    await page.unrouteAll();
    await hoy(page, session(3, 'Pierna'), '2026-12-29', true);
    await title(page, 'El martes: Pierna');
    // Por orden, como siempre.
    await page.unrouteAll();
    await hoy(page, session(2, 'Espalda'), null, true);
    await title(page, 'Lo siguiente: Espalda');
  });

  test('sin señal, otro día: la del día y no la que traía la copia', async ({ page }) => {
    await hoy(page, session(1, 'Hombros y brazos'), '2026-12-27');
    await title(page, 'Hombros y brazos');
    await page.unrouteAll();
    await page.route(/\/api\//, (route) => route.abort());
    // El martes, en el gimnasio.
    await page.clock.setFixedTime(new Date('2026-12-29T18:00:00-06:00'));
    await page.reload();
    await title(page, 'Pierna');
  });

  test('el programa nombra los días y abre en el que toca', async ({ page }) => {
    const id = await hoy(page, session(2, 'Espalda'), '2026-12-28');
    await page.goto(`/programas/${id}`);
    await expect(page.getByRole('article', { name: 'Semana 1 · Domingo — Hombros y brazos' })).toBeVisible();
    const monday = page.getByRole('article', { name: 'Semana 1 · Lunes — Espalda' });
    await expect(monday.getByText('Sentadilla')).toBeVisible();
    await page.goto('/programas');
    await expect(page.getByRole('region', { name: /Programa activo/ })).toContainText('Semana 1 de 6 · lunes · 0 de 36 días');
  });
});
