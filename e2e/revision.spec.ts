/**
 * La revisión única de la semana. El servidor es el de verdad (lib/weekly/store.ts) sobre la
 * base falsa de las pruebas: lo que se ve sale de los dos motores.
 */
import { expect, test, type Page } from '@playwright/test';
import { ApiError } from '../lib/sessions/store';
import { getToday } from '../lib/today/store';
import { weekDecideSchema, weekSubmitSchema } from '../lib/validation/weekly';
import { briefWeek, decideWeek, getWeek, submitWeek } from '../lib/weekly/store';
import { getTargets } from '../lib/foods/store';
import { getNutriPlan } from '../lib/nutriplan/store';
import { activeOf, getProgram, listRows } from '../lib/programs/store';
import { ago, db, NOW, PROGRAM, seed, USER, type Setup } from '../tests/weekly-seed';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

async function open(page: Page, setup: Setup = {}, path = '/revision', extra: Record<string, object[]> = {}) {
  const base = db({ ...seed(setup), ...extra } as Parameters<typeof db>[0]);
  /** `works` false: sin red. */
  const server = { ...base, works: true, sent: [] as { method: string; body: any }[] };
  const { client } = base;
  await page.route(/\/api\//, async (route) => {
    if (!server.works) return route.abort();
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    try {
      if (url.pathname === '/api/today') return route.fulfill({ json: { today: await getToday(client, USER, NOW) } });
      if (url.pathname === `/api/programs/${PROGRAM}`) return route.fulfill({ json: await getProgram(client, USER, PROGRAM) });
      if (url.pathname === '/api/nutrition/plan') return route.fulfill({ json: await getNutriPlan(client, USER, NOW) });
      if (url.pathname === '/api/nutrition/targets') return route.fulfill({ json: { targets: await getTargets(client, USER) } });
      if (url.pathname.startsWith('/api/nutrition/')) {
        return route.fulfill({ json: { logs: [], totals: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }, dayType: 'default' } });
      }
      if (url.pathname === '/api/foods') return route.fulfill({ json: { foods: [] } });
      if (url.pathname === '/api/meals') return route.fulfill({ json: { meals: [] } });
      if (url.pathname !== '/api/review') return route.fulfill({ json: {} });
      if (url.searchParams.has('brief')) {
        const program = activeOf(await listRows(client, USER));
        return route.fulfill({ json: { review: (await briefWeek(client, USER, program, NOW)).review } });
      }
      if (method === 'GET') return route.fulfill({ json: { review: await getWeek(client, USER, NOW) } });
      const body = request.postDataJSON();
      server.sent.push({ method, body });
      const review =
        method === 'POST'
          ? await submitWeek(client, USER, weekSubmitSchema.parse(body), NOW)
          : await decideWeek(client, USER, weekDecideSchema.parse(body), NOW);
      return route.fulfill({ json: { review } });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      return route.fulfill({ status: e.status, json: { error: e.code } });
    }
  });
  await page.clock.setFixedTime(NOW);
  await page.goto(path);
  return server;
}

const pick = (page: Page, question: string | RegExp, answer: string) =>
  page.getByRole('group', { name: question }).getByRole('button', { name: answer, exact: true }).click();

/** Una semana buena: lo que no se pregunta no se toca. */
async function answer(page: Page, over: Record<string, string> = {}) {
  const calm: Record<string, string> = {
    '¿Cómo anduviste de energía?': 'Bien',
    '¿Cómo dormiste?': 'Bien',
    '¿Ganas de entrenar?': 'Normales',
    '¿Algún músculo seguía adolorido al volver a entrenarlo?': 'No',
    '¿Alguna molestia en una articulación?': 'No',
    '¿Te alcanzó el tiempo para entrenar?': 'Sí',
    '¿Qué tanto seguiste tu plan de comida?': 'Casi todo',
    '¿Cuánta hambre tuviste?': 'Normal',
    '¿Algo movió tu báscula?': 'No',
    '¿Te pasó algo de esto?': 'Nada de esto',
    ...over,
  };
  await expect(title(page, '¿Cómo te fue esta semana?')).toBeVisible();
  for (const [question, value] of Object.entries(calm)) {
    if (await page.getByRole('group', { name: question }).count()) await pick(page, question, value);
  }
}
const send = (page: Page) => page.getByRole('button', { name: 'Ver mis ajustes' }).click();
const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

test('un solo cuestionario para la rutina y la comida, y se aplica lo que elige', async ({ page }) => {
  const server = await open(page);
  await expect(title(page, '¿Cómo te fue esta semana?')).toBeVisible();
  const known = page.getByRole('region', { name: 'Lo que ya sé' });
  await expect(known.getByRole('listitem')).toHaveText([
    'Hiciste 2 de 2 entrenos.',
    /^7 días anotados: 2,\d{3}\skcal y \d+\sg de proteína en promedio\.$/,
    '13 pesajes en 2 semanas: tu promedio casi no cambió.',
  ]);
  // La fuerza sale de sus series, y lo que estorbó solo si algo costó.
  await expect(page.getByRole('group', { name: '¿Cómo va tu fuerza?' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: '¿Qué te estorbó más?' })).toHaveCount(0);
  // Es hombre: no se le pregunta por la regla.
  await expect(page.getByRole('group', { name: '¿Te pasó algo de esto?' }).getByRole('button')).toHaveCount(4);
  await answer(page);
  await send(page);

  await expect(title(page, 'Mis sugerencias')).toBeFocused();
  // Bajan las calorías, y por eso no suma series: lo dice en vez de contradecirse.
  await expect(page.getByRole('checkbox', { name: /^Baja a / })).toBeChecked();
  await expect(page.getByText('Las mismas series por ahora')).toBeVisible();
  await expect(page.getByText(/^Ibas a sumar series de .+\. Con menos comida cuesta más recuperarse/)).toBeVisible();
  await expect(page.getByRole('checkbox')).toHaveCount(1);

  await page.getByRole('button', { name: 'Aplicar 1 cambio' }).click();
  await expect(title(page, 'Semana revisada')).toBeFocused();
  await expect(page.getByRole('listitem').filter({ hasText: /^Baja a / })).toBeVisible();
  expect(server.sent.map((one) => one.method)).toEqual(['POST', 'PATCH']);
  expect(server.sent[0].body.answers).toEqual({
    energy: 'good', sleep: 'good', motivation: 'medium', stillSore: [], pain: [], timeOk: true,
    adherence: 'most', hunger: 'ok', waterShift: false, signs: [],
  });
  expect(server.tables.program_reviews[0]).toMatchObject({ accepted: [], decided_at: NOW.toISOString() });
  expect(server.tables.nutrition_reviews.at(-1)).toMatchObject({ accepted: ['calories'], decided_at: NOW.toISOString() });
  await page.getByRole('link', { name: 'Volver a Hoy', exact: true }).last().click();
  await expect(page).toHaveURL(/\/hoy$/);
  await expect(page.getByRole('link', { name: /¿Cómo te fue esta semana\?/ })).toHaveCount(0);
});

test('con algo sin contestar lleva a la primera que falta', async ({ page }) => {
  const server = await open(page);
  await expect(page.getByText('Faltan 10 preguntas')).toBeVisible();
  await pick(page, '¿Cómo anduviste de energía?', 'Bien');
  await send(page);
  const sleep = page.getByRole('group', { name: '¿Cómo dormiste?' });
  await expect(sleep).toBeFocused();
  await expect(sleep).toBeInViewport();
  await expect(page.getByText('Te falta contestar esta.')).toHaveCount(9);
  expect(server.sent).toEqual([]);

  await answer(page, { '¿Qué tanto seguiste tu plan de comida?': 'Poco' });
  // Algo le costó: ahora sí se pregunta qué.
  await expect(page.getByText('Falta 1 pregunta')).toBeVisible();
  await send(page);
  await expect(page.getByRole('group', { name: '¿Qué te estorbó más?' })).toBeFocused();
  await pick(page, '¿Qué te estorbó más?', 'Comer fuera');
  await expect(page.getByText(/^Falta/)).toHaveCount(0);
  // Si cambia de idea, lo que ya no viene al caso no se manda.
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
  expect(server.sent[0].body.answers).toMatchObject({ adherence: 'little', obstacle: 'eating-out' });
});

test('si toca descargar, la comida no baja y las dos lo cuentan', async ({ page }) => {
  await open(page);
  await answer(page, { '¿Cómo anduviste de energía?': 'Mal', '¿Cómo dormiste?': 'Mal' });
  await send(page);
  await expect(page.getByRole('checkbox')).toHaveCount(1);
  await expect(page.getByRole('checkbox', { name: /descarga/i })).toBeChecked();
  await expect(page.getByText('Come igual por ahora')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Baja a / })).toHaveCount(0);
});

test('sin dormir y con hambre, primero el sueño', async ({ page }) => {
  await open(page);
  await answer(page, { '¿Cómo dormiste?': 'Mal', '¿Cuánta hambre tuviste?': 'Mucha' });
  await pick(page, '¿Qué te estorbó más?', 'El hambre');
  await send(page);
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Duerme un poco más');
  await expect(page.locator('section').filter({ hasText: 'Duerme un poco más' })).toContainText('Sueño');
  await expect(page.getByText('Primero, dormir', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Baja a / })).toHaveCount(0);
});

test('molestias y músculos: lo ya contado sale marcado, se corrige y no se puede saltar', async ({ page }) => {
  const server = await open(page, {
    feedback: [{ session_id: 'sd3-2', feedback: { pain: { area: 'knee', level: 5 } } }],
  });
  const pain = page.getByRole('group', { name: '¿Alguna molestia en una articulación?' });
  const button = (name: string) => pain.getByRole('button', { name, exact: true });
  await expect(button('Sí')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('Rodilla')).toHaveAttribute('aria-pressed', 'true');
  const level = (area: string) => pain.getByRole('slider', { name: `Intensidad de la molestia en ${area}` });
  await expect(level('rodilla')).toHaveValue('5');
  await button('Hombro').click();
  await level('hombro').fill('4');
  await button('Rodilla').click();
  await expect(level('rodilla')).toHaveCount(0);

  // «Sí» sin decir cuál no es una respuesta.
  const sore = page.getByRole('group', { name: '¿Algún músculo seguía adolorido al volver a entrenarlo?' });
  await expect(sore.getByRole('button')).toHaveCount(2);
  await answer(page, { '¿Algún músculo seguía adolorido al volver a entrenarlo?': 'Sí', '¿Alguna molestia en una articulación?': 'Sí' });
  await expect(page.getByText('Falta 1 pregunta')).toBeVisible();
  await send(page);
  await expect(sore).toBeFocused();
  // Marcar uno y quitarlo tampoco.
  await sore.getByRole('button', { name: 'pecho' }).click();
  await expect(page.getByText(/^Falta/)).toHaveCount(0);
  await sore.getByRole('button', { name: 'pecho' }).click();
  await expect(page.getByText('Falta 1 pregunta')).toBeVisible();
  await sore.getByRole('button', { name: 'espalda' }).click();
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
  expect(server.sent[0].body.answers).toMatchObject({ pain: [{ area: 'shoulder', level: 4 }], stillSore: ['espalda'] });
});

test('decir que no duele nada borra lo que venía marcado', async ({ page }) => {
  const server = await open(page, {
    feedback: [{ session_id: 'sd3-2', feedback: { pain: { area: 'knee', level: 5 } } }],
  });
  await answer(page);
  await expect(page.getByRole('slider')).toHaveCount(0);
  // «No» queda elegido y las zonas se guardan.
  const pain = page.getByRole('group', { name: '¿Alguna molestia en una articulación?' }).getByRole('button');
  await expect(pain).toHaveText(['Sí', 'No']);
  await expect(pain.last()).toHaveAttribute('aria-pressed', 'true');
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
  expect(server.sent[0].body.answers.pain).toEqual([]);
  await expect(page.getByRole('checkbox', { name: /^Cambia / })).toHaveCount(0);
});

test('una señal de salud: se aplica al contestar, no se puede quitar y en el entreno no se sube nada', async ({ page }) => {
  const server = await open(page, { eats: { sex: 'female' }, gain: 5 });
  const signs = page.getByRole('group', { name: '¿Te pasó algo de esto?' });
  await answer(page);
  await signs.getByRole('button', { name: /^Tres meses sin regla/ }).click();
  await expect(signs.getByRole('button', { name: 'Nada de esto' })).toHaveAttribute('aria-pressed', 'false');
  await expect(signs.getByRole('status')).toHaveText('Al continuar, tu plan deja de recortar comida.');
  await send(page);
  await expect(page.getByText('Por tu salud, tu plan ya no recorta comida.')).toBeVisible();
  await expect(page.getByRole('alert').first()).toContainText('Habla con un profesional de salud');
  await expect(page.getByRole('checkbox', { name: /Pausa la dieta/ })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /Pausa la dieta/ })).toBeVisible();
  expect(server.calls[0]).toMatchObject(['apply_nutrition_review', { p_accepted: ['stop'], p_final: false }]);
  expect(JSON.stringify(server.tables.program_reviews)).not.toMatch(/regla|no-period/);
});

test('si una parte falla, la otra queda hecha y se decide lo que falta', async ({ page }) => {
  const server = await open(page);
  await answer(page);
  await send(page);
  server.failing.apply_nutrition_review = '500';
  await page.getByRole('button', { name: 'Aplicar 1 cambio' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No se pudo guardar todo' })).toBeVisible();
  // La rutina ya quedó: solo se ve la comida.
  await expect(page.getByText('Las mismas series por ahora')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /^Baja a / })).toBeChecked();
  delete server.failing.apply_nutrition_review;
  await page.getByRole('button', { name: 'Aplicar 1 cambio' }).click();
  await expect(title(page, 'Semana revisada')).toBeVisible();
  expect(server.calls.filter(([name]) => name === 'apply_program_review')).toHaveLength(1);
});

test('sin señal no se pierde lo contestado', async ({ page }) => {
  const server = await open(page);
  await answer(page);
  server.works = false;
  await send(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Revisa tu conexión' })).toBeVisible();
  await expect(page.getByRole('group', { name: '¿Cómo dormiste?' }).getByRole('button', { name: 'Bien' })).toHaveAttribute('aria-pressed', 'true');
  server.works = true;
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
});

test('si algo cambió mientras contestaba, se pregunta lo que falta y se conserva lo demás', async ({ page }) => {
  const server = await open(page, {
    weighs: false,
    feedback: [{ session_id: 'sd3-2', feedback: { pain: { area: 'knee', level: 5 } } }],
  });
  await expect(page.getByRole('group', { name: '¿Algo movió tu báscula?' })).toHaveCount(0);
  await answer(page);
  // Se pesó desde otra pantalla: ahora hay que saber si algo movió la báscula.
  server.tables.body_weight_logs.push({ id: 'w', user_id: USER, log_date: '2026-12-25', weight_kg: 80 });
  await send(page);
  await expect(page.getByRole('alert').filter({ hasText: 'Algo cambió mientras tanto' })).toBeVisible();
  await expect(page.getByText('Falta 1 pregunta')).toBeVisible();
  // Dijo que ya no le duele: lo que contó al entrenar no vuelve a marcarse solo.
  await expect(page.getByRole('slider')).toHaveCount(0);
  await pick(page, '¿Algo movió tu báscula?', 'No');
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
});

test('quien tiene una sola parte ve solo la suya', async ({ page }) => {
  await open(page, { food: null });
  await expect(page.getByText('Con esto y tus series ajusto tu rutina.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Tu comida' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Lo que ya sé' }).getByRole('listitem')).toHaveCount(1);
  await page.unrouteAll();

  await open(page, { weeks: 0 });
  await expect(page.getByText('Con esto y tus datos ajusto tu plan de comida.')).toBeVisible();
  await expect(page.getByRole('group', { name: '¿Cómo dormiste?' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: '¿Cómo va tu fuerza?' })).toBeVisible();
  await answer(page, { '¿Cómo va tu fuerza?': 'Igual' });
  await send(page);
  await page.getByRole('button', { name: 'Dejar todo igual' }).click();
  await expect(page.getByText('Todo sigue igual.')).toBeVisible();
  await expect(page.getByText('La siguiente es el 1 de enero.')).toBeVisible();
});

test('comiendo por porciones no se ve ni una caloría en todo el recorrido', async ({ page }) => {
  await open(page, { eats: { tracking: 'portions' } }, '/hoy');
  const clean = async () => expect(await page.locator('main').innerText()).not.toMatch(/kcal|calor[ií]a/i);
  await expect(page.getByText('Sigue tus porciones del día.')).toBeVisible();
  await clean();
  await page.getByRole('link', { name: /¿Cómo te fue esta semana\?/ }).click();
  await expect(page.getByText('7 días anotados.')).toBeVisible();
  await clean();
  await answer(page);
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
  await clean();
  await page.getByRole('button', { name: /^Aplicar/ }).click();
  await expect(title(page, 'Semana revisada')).toBeVisible();
  await clean();
});

test('si deja de contar, Hoy no le enseña calorías ni con una copia vieja', async ({ page }) => {
  const server = await open(page, {}, '/hoy');
  await expect(page.locator('main')).toContainText('kcal');
  await page.locator('a[href="/revision"]').click();
  await answer(page, { '¿Te pasó algo de esto?': 'Atracones' });
  await send(page);
  await expect(page.getByRole('checkbox', { name: 'Deja de contar por ahora' })).toBeChecked();
  await page.getByRole('button', { name: /^Aplicar/ }).click();
  await expect(title(page, 'Semana revisada')).toBeVisible();
  // Vuelve sin señal: Hoy abre lo que guardó antes de la revisión.
  server.works = false;
  await page.getByRole('link', { name: 'Volver a Hoy', exact: true }).last().click();
  await expect(page.getByText('Sigue tus porciones del día.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText('kcal');
});

test('un solo aviso en Hoy, y las direcciones viejas llevan a la misma pantalla', async ({ page }) => {
  await open(page, {}, '/hoy');
  const banner = page.locator('a[href="/revision"]');
  await expect(banner).toHaveCount(1);
  await expect(banner).toContainText('Contesta y ajusto tu rutina y tu comida');
  for (const old of ['/nutricion/revision', `/programas/${PROGRAM}/revision`]) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/revision$/);
    await expect(title(page, '¿Cómo te fue esta semana?')).toBeVisible();
  }
  await answer(page);
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
  await page.goto('/hoy');
  await expect(banner).toContainText('Tienes ajustes por decidir');
  await expect(banner).toContainText('Elige qué cambia en tu rutina y tu comida');
});

test('en Nutrición y en la rutina, el aviso sale solo si toca esa parte', async ({ page }) => {
  const banner = page.locator('a[href="/revision"]');
  // La semana 3 de entreno ya se decidió y la comida ya no espera más.
  const trained = {
    program_reviews: [{ id: 't3', program_id: PROGRAM, week: 3, answers: { pain: [] }, suggestions: [], accepted: [], decided_at: `${ago(1)}T18:00:00Z` }],
  };
  await open(page, { food: 41 }, '/nutricion', trained);
  await expect(banner).toContainText('Contesta y ajusto tu plan de comida');
  await page.goto(`/programas/${PROGRAM}`);
  await expect(page.getByRole('heading', { name: 'Mi rutina' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(banner).toHaveCount(0);
  await page.unrouteAll();

  // Al revés: toca el entreno, y el plan de comida apenas empezó.
  await open(page, { food: 3, decided: 0 }, `/programas/${PROGRAM}`);
  await expect(banner).toContainText('Contesta y ajusto tu rutina');
  await page.goto('/nutricion');
  await expect(page.getByRole('link', { name: /Tu menú de hoy/ })).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test('todavía no toca, o no hay qué revisar', async ({ page }) => {
  await open(page, { weeks: 0, food: 3, decided: 0 });
  await expect(title(page, 'Todavía no toca')).toBeVisible();
  await expect(page.getByText('La siguiente es el 29 de diciembre.')).toBeVisible();
  await page.unrouteAll();
  await open(page, { weeks: 0, food: null });
  await expect(title(page, 'Todavía no hay qué revisar')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Crear mi rutina' })).toHaveAttribute('href', '/programas/personal');
});

test('a 320 px nada se sale y todo se puede tocar con el pulgar', async ({ page }) => {
  await open(page, { eats: { sex: 'female' }, weeks: 3 });
  await answer(page, { '¿Qué tanto seguiste tu plan de comida?': 'Poco' });
  const check = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const small = await page.locator('main').locator('button, a, summary').evaluateAll((all) =>
      all.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent),
    );
    expect(small).toEqual([]);
  };
  await check();
  await pick(page, '¿Qué te estorbó más?', 'Nada');
  await send(page);
  await expect(title(page, 'Mis sugerencias')).toBeVisible();
  await check();
});
