/** La meta de agua a la medida, con la API simulada: la tarjeta de Hoy y su cuestionario. */
import { expect, test, type Page } from '@playwright/test';
import { addDays } from '../lib/stats/calendar';
import type { Rest } from '../lib/wellbeing/rest';
import { waterGoalOf, type WaterAnswers, type WaterBasics } from '../lib/wellbeing/water';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
const PLAN: WaterBasics = {
  sex: 'male', age: 30, job: 'sitting', steps: '5-8k', cardio: 'none', trainingDays: 4, trainingMinutes: 60,
};
const KG = 83;

interface Options {
  plan?: WaterBasics | null;
  weightKg?: number | null;
  answers?: WaterAnswers | null;
  /** Cómo llega la meta a Hoy; `old`: la copia vieja, sin campos nuevos. */
  water?: Partial<Rest['water']> | 'old';
  nextOn?: string | null;
}

async function server(page: Page, { plan = PLAN, weightKg = KG, answers = null, water, nextOn = null }: Options = {}) {
  const box = {
    answers: answers as WaterAnswers | null,
    /** Con qué contesta guardar o borrar. */
    status: 200,
    /** Falla la lectura del cuestionario. */
    broken: false,
    sent: [] as unknown[],
    deletes: 0,
  };
  const goal = () => waterGoalOf(weightKg, plan, box.answers);
  await page.route('**/api/rest', (route) => {
    const now = goal();
    const served: Rest['water'] =
      water === 'old'
        ? { days: [], goalMl: 3000 }
        : { days: [], goalMl: now.baseMl, trainingMl: now.trainingMl, source: now.source, stale: false, ...water };
    return route.fulfill({ json: { rest: { nights: [], water: served } satisfies Rest } });
  });
  await page.route('**/api/water/goal', (route) => {
    const request = route.request();
    if (request.method() === 'GET') {
      if (box.broken) return route.fulfill({ status: 500, json: { error: 'server_error' } });
      return route.fulfill({ json: { answers: box.answers, plan, weightKg, goal: goal() } });
    }
    if (request.method() === 'PUT') box.sent.push(request.postDataJSON());
    else box.deletes += 1;
    if (box.status !== 200) {
      return route.fulfill({ status: box.status, json: { error: box.status === 503 ? 'not_ready' : 'server_error' } });
    }
    box.answers = request.method() === 'PUT' ? { ...(request.postDataJSON() as WaterAnswers), on: TODAY } : null;
    return route.fulfill({ json: { answers: box.answers, goal: goal() } });
  });
  const program = {
    id: 'p1', name: 'Fuerza', weeks: 8, config: null, nextOn,
    nextDay: { id: 'd1', week: 1, title: 'Día A', prescription: [{ name: 'Sentadilla' }] },
  };
  await page.route('**/api/today', (route) =>
    route.fulfill({
      json: {
        today: {
          date: TODAY, name: '', openSession: null, program, weekReview: { status: 'none', areas: [] }, silent: false, goals: [],
          week: [{ date: TODAY, trained: false }], streakWeeks: 0, weight: null,
          nutrition: {
            totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, target: { kcal: 2600, proteinG: 200, carbsG: 250, fatG: 80 }, status: 'empty',
          },
        },
      },
    }),
  );
  await page.route('**/api/sessions/ready', (route) => route.fulfill({ json: { ready: { drafts: [], previous: {}, coachNote: null } } }));
  return box;
}

const card = (page: Page) => page.getByRole('region', { name: 'Sueño y agua' });
const result = (page: Page) => page.getByRole('status', { name: 'Resultado' });
const group = (page: Page, name: string | RegExp) => page.getByRole('group', { name });
const pick = (page: Page, question: string | RegExp, option: string | RegExp) =>
  group(page, question).getByRole('button', { name: option, exact: typeof option === 'string' }).click();
const save = (page: Page) => page.getByRole('button', { name: 'Guardar mi meta' });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const HEALTH = /^¿Tu médico cuida/;
const HEAT = /^¿Cómo se siente/;

async function climate(page: Page, { trains = true } = {}) {
  await pick(page, HEAT, /^Templado/);
  await pick(page, '¿Y el aire?', 'Normal');
  await pick(page, '¿Vives en un lugar alto?', /^Medio/);
  await pick(page, /^¿Cuánta fruta/, 'Regular');
  if (trains) await pick(page, '¿Cuánto sudas al entrenar?', 'Normal');
}

const litersOf = async (page: Page) => Number((await result(page).innerText()).match(/Tu meta: ([\d.]+) L/)![1]);

test('con plan no repite preguntas y la meta cambia con el calor', async ({ page }) => {
  const box = await server(page);
  await page.goto('/hoy/agua');
  await expect(result(page)).toHaveCount(0);
  await pick(page, HEALTH, 'No');
  await expect(page.getByText('Uso tu sexo, edad, actividad y entreno de tu plan de comida.')).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Cuál es tu sexo?' })).toHaveCount(0);
  await expect(page.getByLabel('Edad')).toHaveCount(0);
  await expect(page.getByText('Contesta lo que falta para guardarla.')).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await climate(page);
  const mild = await litersOf(page);
  await pick(page, HEAT, /^Muy caluroso/);
  expect(await litersOf(page)).toBeGreaterThan(mild);
  await expect(result(page)).toContainText('Los días que entrenas:');
  expect((await save(page).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(save(page)).toBeInViewport();
  expect(await fits(page)).toBe(true);
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent).toEqual([
    { basics: null, heat: 'very-hot', air: 'normal', altitude: 'middle', food: 'some', sweat: 'normal', test: null, doctor: null },
  ]);
  await expect(card(page).getByRole('link', { name: 'Mi meta de agua' })).toBeVisible();
});

test('sin plan pide todo, y sin peso lo avisa', async ({ page }) => {
  const box = await server(page, { plan: null, weightKg: null });
  await page.goto('/hoy/agua');
  await pick(page, HEALTH, 'No');
  await expect(page.getByRole('link', { name: 'Anotar mi peso' })).toHaveAttribute('href', '/progreso');
  await climate(page, { trains: false });
  await expect(page.getByText('Contesta lo que falta para guardarla.')).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await pick(page, '¿Cuál es tu sexo?', /^Mujer/);
  await page.getByLabel('Edad').fill('16');
  await page.getByLabel('Edad').blur();
  await expect(page.getByRole('alert').filter({ hasText: 'Escribe de 18 a 100 años.' })).toBeVisible();
  await page.getByLabel('Edad').fill('28');
  await pick(page, '¿Cómo es tu día normal?', /^De pie/);
  await pick(page, '¿Cuántos pasos das al día?', 'No sé');
  await pick(page, '¿Haces cardio u otro deporte?', 'No');
  await pick(page, '¿Cuántos días entrenas a la semana?', '3 días');
  await pick(page, '¿Cuánto dura tu entreno?', '1 hora');
  await expect(page.getByText('Contesta lo que falta para guardarla.')).toBeVisible();
  await expect(save(page)).toHaveCount(0);
  await pick(page, '¿Cuánto sudas al entrenar?', 'Poco');
  await expect(save(page)).toBeEnabled();
  expect(await fits(page)).toBe(true);
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent[0]).toMatchObject({
    basics: { sex: 'female', age: 28, job: 'standing', steps: 'unknown', cardio: 'none', trainingDays: 3, trainingMinutes: 60 },
    sweat: 'little',
    doctor: null,
  });
});

test('con la cantidad del médico no se pregunta nada más, ni se le dice que tome más', async ({ page }) => {
  // Ayer anotó: a cualquier otra persona se le recordaría tomar antes de entrenar.
  const box = await server(page, { water: { days: [{ logDate: addDays(TODAY, -1), ml: 500 }] } });
  await page.goto('/hoy/agua');
  await pick(page, HEALTH, 'Sí, y me dieron una cantidad');
  await expect(group(page, HEAT)).toHaveCount(0);
  await expect(save(page)).toHaveCount(0);
  await page.getByLabel('Litros al día que te dieron').fill('9');
  await expect(page.getByRole('alert').filter({ hasText: 'Escribe de 0.5 a 6 litros.' })).toBeVisible();
  await page.getByLabel('Litros al día que te dieron').fill('1.5');
  await expect(result(page)).toHaveText('Tu meta: 1.5 L al día');
  await expect(page.getByText(/toma más/)).toHaveCount(0);
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent[0]).toMatchObject({ doctor: 1500, basics: null, test: null });
  await expect(card(page).getByText('0 de 1.5 L')).toBeVisible();
  await expect(card(page).getByText(/entrenas|poca agua/i)).toHaveCount(0);
  await expect(card(page).getByText('Es la cantidad que te dio tu médico. Cuenta todo lo que bebes.')).toBeVisible();
});

test('sin cantidad del médico no hay meta', async ({ page }) => {
  const box = await server(page);
  await page.goto('/hoy/agua');
  await pick(page, HEALTH, 'Sí, pero no tengo una cantidad');
  await expect(
    page.getByText('Entonces no te pongo meta. Pregúntale a quien te atiende cuánto tomar; aquí puedes anotar lo que bebes.'),
  ).toBeVisible();
  await expect(group(page, HEAT)).toHaveCount(0);
  await expect(page.getByText(/Es un punto de partida/)).toHaveCount(0);
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent[0]).toMatchObject({ doctor: 'ask' });
  await expect(card(page).getByText('0 L', { exact: true })).toBeVisible();
  await expect(card(page).getByText('Sin meta: sigue lo que te dijo tu médico.')).toBeVisible();
  await expect(card(page).getByRole('progressbar')).toHaveCount(0);
});

test('con un cuidado de salud en su plan, Hoy pide contestar antes de dar una meta', async ({ page }) => {
  await server(page, { water: { goalMl: null, trainingMl: 0, source: 'check', days: [{ logDate: addDays(TODAY, -1), ml: 500 }] } });
  await page.goto('/hoy');
  await expect(card(page).getByText('Para darte una meta, primero contesta una pregunta de salud.')).toBeVisible();
  await expect(card(page).getByText(/poca agua|entrenas/i)).toHaveCount(0);
  await card(page).getByRole('link', { name: 'Poner mi meta' }).click();
  await expect(page).toHaveURL(/\/hoy\/agua$/);
  await expect(group(page, HEALTH)).toBeVisible();
});

test('la prueba de sudor: buena, imposible y quitada', async ({ page }) => {
  const box = await server(page);
  await page.goto('/hoy/agua');
  await pick(page, HEALTH, 'No');
  await climate(page);
  await page.getByText('Medir mi sudor (lo más exacto)').click();
  const fill = async (before: string, after: string) => {
    await page.getByLabel('Peso antes').fill(before);
    await page.getByLabel('Peso después').fill(after);
    await page.getByLabel('Lo que bebiste entrenando').fill('500');
    await page.getByLabel('Cuánto duró').fill('60');
  };
  await fill('83', '82.7');
  // En litros en vez de mililitros.
  await page.getByLabel('Lo que bebiste entrenando').fill('1.5');
  await expect(page.getByText('Esos números no cuadran. Revísalos.')).toBeVisible();
  await fill('80', '85');
  await expect(page.getByText('Esos números no cuadran. Revísalos.')).toBeVisible();
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent[0]).toMatchObject({ test: null });

  await page.goto('/hoy/agua');
  await page.getByText('Medir mi sudor (lo más exacto)').click();
  await fill('83', '82.7');
  await expect(page.getByText('Sudas 0.8 L por hora')).toBeVisible();
  await expect(result(page)).toContainText('Los días que entrenas:');
  expect(await fits(page)).toBe(true);
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent[1]).toMatchObject({ test: { beforeKg: 83, afterKg: 82.7, drankMl: 500, minutes: 60 } });

  await page.goto('/hoy/agua');
  await expect(page.getByLabel('Peso después')).toHaveValue('82.7');
  await page.getByRole('button', { name: 'Quitar la prueba' }).click();
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent[2]).toMatchObject({ test: null });
});

test('si no se guarda, lo contestado se queda y se reintenta', async ({ page }) => {
  const box = await server(page);
  await page.goto('/hoy/agua');
  await pick(page, HEALTH, 'No');
  await climate(page);
  box.status = 500;
  await save(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No se guardó. Revisa tu conexión.' })).toBeVisible();
  box.status = 503;
  await save(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Todavía no se puede guardar. Inténtalo más tarde.' })).toBeVisible();
  await expect(group(page, HEAT).getByRole('button', { name: /^Templado/ })).toHaveAttribute('aria-pressed', 'true');
  box.status = 200;
  await save(page).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.sent).toHaveLength(3);
});

test('precarga lo contestado y puede volver a la meta automática', async ({ page }) => {
  const box = await server(page, {
    answers: { basics: null, heat: 'hot', air: 'dry', altitude: 'high', food: 'little', sweat: 'plenty', test: null, doctor: null, on: TODAY },
  });
  await page.goto('/hoy/agua');
  await expect(group(page, HEALTH).getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'true');
  for (const [question, option] of [[HEAT, /^Caluroso/], ['¿Y el aire?', /^Seco/], [/^¿Cuánto sudas/, /^Mucho/]] as const) {
    await expect(group(page, question).getByRole('button', { name: option })).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(save(page)).toBeEnabled();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Volver a la meta automática' }).click();
  await expect(page).toHaveURL(/\/hoy$/);
  expect(box.deletes).toBe(1);
  await expect(card(page).getByRole('link', { name: 'Afinar mi meta' })).toBeVisible();
});

test('al borrar la respuesta del médico avisa que habrá meta', async ({ page }) => {
  const box = await server(page, {
    answers: { basics: null, heat: 'mild', air: 'normal', altitude: 'sea', food: 'some', sweat: 'normal', test: null, doctor: 'ask', on: TODAY },
  });
  await page.goto('/hoy/agua');
  let asked = '';
  page.once('dialog', (dialog) => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Volver a la meta automática' }).click();
  expect(asked).toContain('La app calculará una meta');
  expect(box.deletes).toBe(0);
});

test('si no carga, se reintenta', async ({ page }) => {
  const box = await server(page);
  box.broken = true;
  await page.goto('/hoy/agua');
  await expect(page.getByText('No se pudo cargar tu meta de agua.')).toBeVisible();
  box.broken = false;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(group(page, HEALTH)).toBeVisible();
});

test('Hoy corrige la copia del teléfono al guardar', async ({ page }) => {
  await server(page);
  await page.goto('/hoy');
  await card(page).getByRole('link', { name: 'Afinar mi meta' }).click();
  await pick(page, HEALTH, 'Sí, y me dieron una cantidad');
  await page.getByLabel('Litros al día que te dieron').fill('2');
  // Con la red sin contestar, Hoy abre la copia.
  await page.route('**/api/rest', () => {});
  await save(page).click();
  await expect(card(page).getByText('0 de 2 L')).toBeVisible({ timeout: 15_000 });
});

const DAYS = [
  ['en su día fijo suma', TODAY, '0 de 3.25 L', 'Hoy entrenas: +0.5 L.'],
  ['en otro día no suma', '2099-01-01', '0 de 2.75 L', null],
  ['sin día fijo dice cuánto sumar', null, '0 de 2.75 L', 'Si entrenas hoy, suma 0.5 L.'],
] as const;
for (const [name, nextOn, liters, line] of DAYS) {
  test(`Hoy ${name}`, async ({ page }) => {
    await server(page, { nextOn, water: { goalMl: 2750, trainingMl: 500 } });
    await page.goto('/hoy');
    await expect(card(page).getByText(liters)).toBeVisible();
    if (line) await expect(card(page).getByText(line)).toBeVisible();
    else await expect(card(page).getByText(/entrenas/i)).toHaveCount(0);
    const link = card(page).getByRole('link', { name: 'Afinar mi meta' });
    await expect(link).toHaveAttribute('href', '/hoy/agua');
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await fits(page)).toBe(true);
  });
}

test('Hoy pregunta por el clima si hace mucho', async ({ page }) => {
  await server(page, { water: { source: 'quiz', stale: true } });
  await page.goto('/hoy');
  await expect(card(page).getByRole('link', { name: '¿Cambió el clima? Revisar mi meta' })).toBeVisible();
});

test('Hoy no falla con una copia vieja', async ({ page }) => {
  await server(page, { water: 'old', nextOn: TODAY });
  await page.goto('/hoy');
  await expect(card(page).getByText('0 de 3 L')).toBeVisible();
  await expect(card(page).getByText(/entrenas/i)).toHaveCount(0);
  await expect(card(page).getByRole('link', { name: 'Afinar mi meta' })).toBeVisible();
});
