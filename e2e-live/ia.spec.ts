/**
 * Las ayudas con IA contra la base de verdad. El modelo nunca se consulta: gasta
 * cupo y no contesta dos veces igual; aquí su respuesta es fija y lo demás, real.
 * Si el modelo entiende bien se mide aparte, con `npm run eval:ai`.
 */
import pg from 'pg';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { newAccount, nutritionPlan, ROUTINE_ANSWERS } from './cuenta';

const TICKET = 'evals/tickets/walmart-largo.jpg';

/** Apaga o enciende la ayuda; salta la prueba si el servidor no tiene las variables. */
async function allow(page: Page, allowed: boolean) {
  const res = await page.request.put('/api/ai', { data: allowed ? { allowed, notice: 'google-comida' } : { allowed } });
  expect(res.ok(), await res.text()).toBe(true);
  const { available } = await res.json();
  test.skip(!available, 'faltan las claves de la IA: sirve cualquier valor en CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_AI_TOKEN');
}

const query = async (sql: string, values: unknown[]) => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return (await db.query(sql, values)).rows;
  } finally {
    await db.end();
  }
};

const today = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());

test('sin permiso o con el tope lleno, nada sale de la app', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  await allow(page, false);
  const ask = async (path: string, data: object) => {
    const res = await page.request.post(`/api/ai/${path}`, { data });
    return [res.status(), (await res.json()).error];
  };
  const uses = () =>
    query('select task, uses from ai_use where user_id = (select id from profiles where email = $1)', [email]);

  expect(await ask('food', { text: 'dos tacos de pastor' })).toEqual([403, 'ai_not_allowed']);
  expect(await ask('ask', { question: '¿cuánto descanso?' })).toEqual([403, 'ai_not_allowed']);
  expect(await ask('plate', { photo: 'data:image/jpeg;base64,AAAA' })).toEqual([403, 'ai_not_allowed']);
  await allow(page, true);
  // Quien aceptó un aviso de antes no ha aceptado el de hoy.
  await query(
    `update ai_access set allowed_at = '2026-12-25' where user_id = (select id from profiles where email = $1)`,
    [email],
  );
  expect(await ask('food', { text: 'dos tacos de pastor' })).toEqual([403, 'ai_not_allowed']);
  expect(await (await page.request.get('/api/ai')).json()).toMatchObject({ available: true, allowed: false });
  await allow(page, true);
  // Lo mal formado se rechaza sin gastar un uso.
  expect((await ask('food', { text: 'x' }))[0]).toBe(400);
  expect((await ask('plate', { photo: 'https://ejemplo.com/plato.jpg' }))[0]).toBe(400);
  expect((await ask('ticket', { photos: ['https://ejemplo.com/ticket.jpg'] }))[0]).toBe(400);
  expect(await uses()).toEqual([]);

  await query(
    `insert into ai_use (user_id, day, task, uses)
     select id, (now() at time zone 'utc')::date, t, 30 from profiles, unnest(array['food', 'ask']) t
     where email = $1`,
    [email],
  );
  expect(await ask('food', { text: 'dos tacos de pastor' })).toEqual([429, 'ai_limit']);
  expect(await ask('ask', { question: '¿cuánto descanso?' })).toEqual([429, 'ai_limit']);

  const dump = await (await page.request.get('/api/export')).json();
  expect(dump.aiAccess).toHaveLength(1);
  expect(dump.aiUse).toHaveLength(2);
});

test('encenderla en Ajustes enseña el mismo aviso antes', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await allow(page, false);
  const allowed = async () => (await (await page.request.get('/api/ai')).json()).allowed;
  await page.goto('/ajustes');
  const on = page.getByRole('button', { name: 'Encendida' });
  await on.click();
  await expect(page.getByRole('heading', { name: 'Antes de usar la IA' })).toBeFocused();
  await expect(page.getByText('En las dudas sí van tu meta, tu plan y tu rutina', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Ahora no' }).click();
  await expect(on).toHaveAttribute('aria-pressed', 'false');
  expect(await allowed()).toBe(false);
  await on.click();
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await expect(on).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(allowed).toBe(true);
  // Una pestaña de antes no dice qué aviso enseñó: no cuenta.
  expect((await page.request.put('/api/ai', { data: { allowed: true } })).status()).toBe(400);
});

test('quien dijo en su rutina que tiene menos de 18 no la puede usar', async ({ browser }) => {
  const { page } = await newAccount(browser);
  const { exercises } = await (await page.request.get('/api/exercises')).json();
  test.skip(exercises.length < 100, 'falta npm run db:exercises');
  await allow(page, true);
  const made = await page.request.post('/api/planner', {
    data: { id: randomUUID(), answers: { ...ROUTINE_ANSWERS, age: 'under-18' }, startedOn: today() },
  });
  expect(made.status(), await made.text()).toBe(201);
  const res = await page.request.post('/api/ai/ask', { data: { question: '¿cuánto descanso?' } });
  expect([res.status(), (await res.json()).error]).toEqual([403, 'ai_minor']);
  expect((await page.request.put('/api/ai', { data: { allowed: true, notice: 'google-comida' } })).status()).toBe(403);
  await page.goto('/ajustes');
  await expect(page.getByText('En tu rutina dijiste que tienes menos de 18 años.')).toBeVisible();
});

test('escribir la comida: permiso, revisión y guardar sin duplicar', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await allow(page, false);
  const { foods } = await (await page.request.get('/api/foods')).json();
  const id = (slug: string) => foods.find((f: { slug: string | null }) => f.slug === slug)?.id;
  test.skip(!id('huevo-pochado') || !id('frijol-guisado'), 'falta npm run db:foods');
  let asked = 0;
  await page.route('**/api/ai/food', (route) => {
    asked += 1;
    return route.fulfill({
      json: {
        left: 1,
        items: [
          { said: '3 huevos', foodId: id('huevo-pochado'), portion: 0, amount: 3, grams: 150, guessed: false },
          { said: 'frijoles', foodId: id('frijol-guisado'), portion: 0, amount: 0.5, grams: 92.5, guessed: true },
          { said: 'chapulines', foodId: null },
        ],
      },
    });
  });
  await page.goto('/nutricion');
  await page.getByRole('button', { name: 'Escribirlo' }).click();
  await expect(page.getByText('se manda a Google', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Tengo 18 años o más y acepto' }).click();
  await page.getByLabel('O escribe qué comiste').fill('3 huevos con frijoles y chapulines');
  await page.getByRole('button', { name: 'Entender' }).click();

  await expect(page.getByRole('heading', { name: 'Esto entendí' })).toBeFocused();
  await expect(page.getByText('No encontré «chapulines».')).toBeVisible();
  await expect(page.getByText('No dijiste cuánto', { exact: false })).toHaveCount(1);
  // Nada se guardó todavía.
  const day = async () => (await (await page.request.get(`/api/nutrition/${today()}`)).json()).logs;
  expect(await day()).toEqual([]);

  const beans = page.getByLabel(/^Cantidad de Frijoles/);
  await page.getByRole('button', { name: /^Más Frijoles/ }).click();
  await expect(beans).toHaveValue('1');
  await expect(page.getByText('No dijiste cuánto', { exact: false })).toHaveCount(0);

  // Se guarda, pero la respuesta se pierde en el camino: reintentar no duplica.
  await page.route('**/api/nutrition/logs', async (route) => {
    await route.fetch();
    await route.abort();
  });
  const save = page.getByRole('button', { name: 'Guardar 2 alimentos' });
  await save.click();
  await expect(page.getByText('No se pudo guardar', { exact: false })).toBeVisible();
  await page.unroute('**/api/nutrition/logs');
  await save.click();
  await expect(save).toHaveCount(0);
  const logs = await day();
  expect(logs.map((l: { servings: number }) => Number(l.servings))).toHaveLength(2);
  expect(asked).toBe(1);

  // Cambiar de día no tira una revisión a medias.
  await page.getByRole('button', { name: 'Escribirlo' }).click();
  await page.getByLabel('O escribe qué comiste').fill('3 huevos con frijoles y chapulines');
  await page.getByRole('button', { name: 'Entender' }).click();
  await expect(page.getByRole('heading', { name: 'Esto entendí' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Día anterior' }).click();
  await page.getByRole('button', { name: 'Escribirlo' }).click();
  await expect(page.getByRole('heading', { name: 'Esto entendí' })).toBeVisible();
  expect(asked).toBe(2);
});

test('leer un ticket: solo se guarda lo que la persona revisó', async ({ browser }) => {
  const { page, email } = await newAccount(browser, { serviceWorkers: 'block' });
  await allow(page, true);
  await nutritionPlan(page, email);
  const line = (good: string | null, text: string, grams: number | null, price: number, doubt = false) => ({
    good,
    text,
    grams,
    loose: false,
    price,
    doubt,
  });
  let photos: string[] = [];
  await page.route('**/api/ai/ticket', (route) => {
    ({ photos } = route.request().postDataJSON());
    return route.fulfill({
      json: {
        left: 7,
        store: 'walmart',
        date: today(),
        cut: false,
        lines: [
          line('huevo', 'HUEVO SJ BCO 30PZ', 1500, 92),
          line('arroz', 'ARROZ SOS 1K', 1000, 399, true),
          line('aguacate', 'AGUACATE HASS', null, 48.23),
          line(null, 'PAPEL HIG 12R', null, 109),
        ],
      },
    });
  });
  await page.goto('/nutricion/super');
  await page.getByRole('button', { name: 'Actualizar precios' }).click();
  // Tres fotos largas del mismo ticket caben en una consulta.
  await page.locator('input[type=file]').setInputFiles([TICKET, TICKET, TICKET]);
  await page.getByRole('button', { name: 'Leer precios', exact: true }).click();
  await expect(page.getByText('Revisa los precios')).toBeVisible();
  expect(photos.length).toBeGreaterThan(3);
  expect(photos.length).toBeLessThanOrEqual(10);

  // Lo dudoso y lo incompleto llegan sin marcar; el papel de baño, aparte.
  await expect(page.getByRole('checkbox', { name: /ARROZ SOS/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /AGUACATE HASS/ })).toBeDisabled();
  // Con un renglón abierto no se puede guardar: la corrección se perdería.
  const save = page.getByRole('button', { name: /^Guardar \d+ precios?$/ });
  await expect(save).toHaveText('Guardar 1 precio');
  await page.getByRole('button', { name: 'Corregir AGUACATE HASS' }).click();
  await expect(save).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Cuánto trae' }).fill('0.8');
  await page.getByRole('button', { name: 'Listo' }).click();
  // Un toque en «Cerrar» no tira lo leído.
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByText('se pierde lo que leí', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Seguir revisando' }).click();
  await save.click();
  await expect(page.getByText('Listo: guardé 2 precios de Walmart.')).toBeVisible();

  const { prices } = await (await page.request.get('/api/market')).json();
  const saved = prices.map((p: { good: string; price: number }) => [p.good, Number(p.price)]);
  expect(saved.sort()).toEqual([
    ['aguacate', 48.23],
    ['huevo', 92],
  ]);
});

test('contar tu caso salta lo ya dicho, y la salud se pregunta siempre', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await allow(page, true);
  const item = (field: string, step: string, label: string, said: string, value: unknown, always = false) => ({
    field,
    step,
    label,
    said,
    value,
    always,
  });
  await page.route('**/api/ai/case', (route) =>
    route.fulfill({
      json: {
        left: 5,
        items: [
          item('goal', 'goal', 'Objetivo', 'Bajar grasa', 'lose'),
          item('sex', 'sex', 'Sexo', 'Hombre', 'male'),
          item('ageText', 'body', 'Edad', '27 años', '27', true),
        ],
      },
    }),
  );
  await page.goto('/nutricion/plan');
  await page.getByRole('button', { name: /Prefieres contármelo/ }).click();
  await page.getByLabel('Con tus palabras').fill('Soy hombre, tengo 27 años y quiero bajar grasa');
  await page.getByRole('button', { name: 'Entender' }).click();
  await expect(page.getByText('Lo entendí así')).toBeVisible();
  await page.getByRole('button', { name: 'Usar estas respuestas' }).click();
  await expect(page.getByRole('heading', { name: 'Por tu seguridad' })).toBeVisible();
  // Recién llegado a una pregunta no se aceptan toques, para que uno doble no la salte.
  const answer = async (button: string, next: string) => {
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: next })).toBeVisible();
  };
  await answer('Nada de esto', '¿Qué sientes cuando cuentas o vigilas lo que comes?');
  await answer('Nada malo', 'Edad, estatura y peso');
  // La edad vuelve a salir, ya puesta, para confirmarla.
  await expect(page.getByLabel('Edad')).toHaveValue('27');
});

test('una duda enseña sus estudios; una delicada, a quién llamar', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await allow(page, true);
  const reply = (topic: string, text: string, sources: object[] = []) => ({
    topic,
    text,
    sources,
    practical: false,
  });
  const before: (string | undefined)[] = [];
  await page.route('**/api/ai/ask', (route) => {
    const { question, before: earlier } = route.request().postDataJSON();
    before.push(earlier?.question);
    if (/vomit/.test(question)) {
      const text = 'No es falta de voluntad. Llama a la Línea de la Vida, 800 911 2000.';
      return route.fulfill({ json: { left: 23, answer: reply('alimentacion', text) } });
    }
    // Por partes, como llega de verdad.
    const answer = reply('entreno', 'Unas 10 series por músculo [1].', [
      { cite: 'ACSM, 2026', title: 't', url: 'https://doi.org/10.1249/mss.0000000000003897', level: 'A' },
    ]);
    const steps = [{ partial: 'Unas 10' }, { answer }, { left: 24 }];
    return route.fulfill({
      contentType: 'application/x-ndjson; charset=utf-8',
      body: `${steps.map((step) => JSON.stringify(step)).join('\n')}\n`,
    });
  });
  await page.goto('/dudas?desde=entreno');
  const field = page.getByLabel('Tu duda');
  await field.fill('¿Cuántas series hago?');
  await field.press('Enter');
  await expect(page.getByRole('link', { name: 'Estudio 1: ACSM, 2026' })).toHaveAttribute(
    'href',
    'https://doi.org/10.1249/mss.0000000000003897',
  );
  await field.fill('comí de más y vomité');
  await field.press('Enter');
  await expect(page.getByRole('link', { name: '800 911 2000' })).toHaveAttribute('href', 'tel:8009112000');
  // El filtro recibe siempre la pregunta anterior, también si fue delicada.
  await field.fill('¿y qué ceno hoy?');
  await field.press('Enter');
  await expect(page.getByRole('link', { name: 'Estudio 1: ACSM, 2026' })).toHaveCount(2);
  expect(before).toEqual([undefined, '¿Cuántas series hago?', 'comí de más y vomité']);
  // La conversación no se guarda.
  await page.reload();
  await expect(page.getByText('¿Cuántas series hago?')).toHaveCount(0);
});

test('desde Hoy se llega a Dudas, y lo que comió se ofrece anotar', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await allow(page, true);
  await page.route('**/api/ai/ask', (route) => {
    const text = 'Eso va en tu diario de comida. Lo paso para allá, revisas las cantidades y lo guardas.';
    return route.fulfill({
      json: { left: 24, answer: { topic: 'anotar', text, sources: [], practical: false } },
    });
  });
  await page.goto('/hoy');
  await expect(page.getByLabel('Foto de tu comida')).toBeAttached();
  await page.getByRole('link', { name: 'Pregunta o cuenta qué comiste' }).click();
  await expect(page).toHaveURL(/\/dudas$/);
  await expect(page.getByLabel('Mandar una foto')).toBeAttached();
  const field = page.getByLabel('Tu duda');
  await field.fill('me comí tres tacos');
  await field.press('Enter');
  await page.getByRole('button', { name: 'Anotarlo' }).click();
  await expect(page).toHaveURL(/\/nutricion$/);
  // Llega escrito y se manda solo; sin modelo que conteste, no se pierde.
  await expect(page.getByLabel('O escribe qué comiste')).toHaveValue('me comí tres tacos');
});

test('foto: ofrece lo que esa persona suele anotar, y lo cambiado se guarda con su alimento', async ({ browser }) => {
  const { page } = await newAccount(browser);
  await allow(page, true);
  const api = page.request;
  const { foods, usual } = await (await api.get('/api/foods')).json();
  expect(usual).toEqual({});
  const id = (slug: string): string => foods.find((f: { slug: string | null }) => f.slug === slug)?.id;
  const [chicken, pork, berry] = ['pollo-pechuga-sin-piel-asada', 'cerdo-chuleta-asada', 'mora-azul'].map(id);
  test.skip(!chicken || !pork || !berry, 'falta npm run db:foods');
  for (const servings of [1.5, 1.8, 2]) {
    const res = await api.post('/api/nutrition/logs', {
      data: { requestId: randomUUID(), logDate: today(), meal: 'comida', items: [{ foodId: chicken, servings }] },
    });
    expect(res.ok(), await res.text()).toBe(true);
  }
  expect((await (await api.get('/api/foods')).json()).usual).toEqual({ [chicken]: 1.8 });
  // Lo ajeno no cuenta.
  const other = await newAccount(browser);
  expect((await (await other.page.request.get('/api/foods')).json()).usual).toEqual({});

  await page.route('**/api/ai/plate', (route) =>
    route.fulfill({
      json: {
        left: 9, sight: 'comida',
        items: [
          { said: 'pollo asado', foodId: chicken, portion: null, amount: 110, grams: 110, guessed: false },
          { said: 'moras azules', foodId: berry, portion: null, amount: 60, grams: 60, guessed: false },
        ],
      },
    }),
  );
  await page.goto('/nutricion');
  await page.getByLabel('Foto del plato').setInputFiles('evals/tickets/sams.jpg');
  await page.getByRole('button', { name: /^Sueles anotar .*180 g/ }).click();
  await page.getByRole('button', { name: /^Cambiar Pechuga de pollo/ }).click();
  await page.getByLabel('¿Qué es?').fill('chuleta');
  await page.getByRole('button', { name: 'Cerdo, chuleta sin hueso magra, a la plancha' }).click();
  await page.getByRole('button', { name: 'Guardar 2 alimentos' }).click();
  await expect
    .poll(async () => (await (await api.get(`/api/nutrition/${today()}`)).json()).logs.map((l: { food_id?: string; foodId?: string }) => l.food_id ?? l.foodId))
    .toEqual(expect.arrayContaining([pork, berry]));
});
