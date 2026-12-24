/**
 * Recorrido real: entrar con código, entrenar, comer, pesarse, subir
 * una foto, salir y borrar la cuenta. Usa el backend local
 * (`npm run dev:backend`) y su buzón; crea cuentas en cada corrida.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, test, type APIResponse } from '@playwright/test';
import { newAccount, NUTRITION_ANSWERS, signIn } from './cuenta';

test('sin sesión la API responde 401 y la cabecera ofrece entrar', async ({
  page,
}) => {
  await page.goto('/ajustes');
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible();
  expect((await page.request.get('/api/me')).status()).toBe(401);
});

test('una cuenta guarda sus datos y otra no los ve', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const api = page.request;
  const json = async (res: APIResponse): Promise<any> => {
    expect(res.ok(), `${res.url()} ${res.status()} ${await res.text()}`).toBe(
      true,
    );
    return res.json();
  };

  const { profile } = await json(await api.get('/api/me'));
  expect(profile.email).toBe(email);
  // La cuenta nueva trae plantillas: aún no hay pantalla para crearlas.
  await page.goto('/entreno');
  await expect(page.getByText('Día A — Sentadilla')).toBeVisible();

  // Entreno con PR: comprueba también las políticas de personal_records.
  const { exercises } = await json(await api.get('/api/exercises'));
  const { template } = await json(
    await api.post('/api/templates', {
      data: {
        name: 'Prueba',
        folder: 'Prueba',
        exercises: [
          {
            exercise_id: exercises[0].id,
            position: 0,
            target_sets: 1,
            target_rep_min: 5,
            target_rep_max: 5,
            target_rir: 2,
            target_rest_s: 60,
          },
        ],
      },
    }),
  );
  await page.reload();
  await page
    .getByRole('article')
    .filter({ hasText: 'Prueba' })
    .getByRole('button', { name: 'Empezar' })
    .click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);
  const sessionPath = `/api/sessions/${page.url().split('/').pop()}`;
  await page.getByLabel(/^Peso en kg, serie 1 de/).fill('100');
  await page.getByLabel(/^Repeticiones, serie 1 de/).fill('5');
  await page.getByLabel(/^RIR, serie 1 de/).fill('2');
  await page.getByRole('button', { name: 'Guardar serie' }).click();
  await expect(page.getByText('Serie 1: 100 kg × 5 · RIR 2')).toBeVisible();
  await page.getByRole('button', { name: 'Terminar sesión' }).click();
  await expect(page.getByText(/1 serie · 500 kg de volumen/)).toBeVisible();
  const prs = await json(await api.get('/api/progress/prs'));
  expect(JSON.stringify(prs)).toContain(exercises[0].id);

  await page.goto('/nutricion');
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  await page.getByLabel('Buscar alimento').fill('pollo');
  await page
    .getByRole('button', { name: /Pechuga de pollo cocida/ })
    .first()
    .click();
  await page.getByLabel('Porciones', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Añadir 2 porciones' }).click();
  const row = page.getByRole('button', { name: /^Pechuga de pollo cocida/ });
  await expect(row).toContainText('2 porciones');
  await expect(row).toContainText('313 kcal');

  await json(
    await api.post('/api/weight', {
      data: { logDate: '2026-12-20', weightKg: 80 },
    }),
  );

  // Foto: sube desde el navegador a Storage y se muestra firmada.
  await page.goto('/progreso');
  await page.getByRole('tab', { name: 'Cuerpo' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  const photo = page.locator('img[src*="progress-photos"]');
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1);

  const other = await newAccount(browser);
  expect(
    (await other.page.request.get(sessionPath)).status(),
  ).toBe(404);
  // La foto ajena no se puede registrar como propia para que se firme.
  const { photos: mine } = await json(await api.get('/api/progress/photos'));
  const theft = await other.page.request.post('/api/progress/photos', {
    data: {
      logDate: '2026-12-20',
      side: 'front',
      storagePath: mine[0].storagePath,
    },
  });
  expect(theft.status()).toBe(400);
  expect((await fetch(mine[0].signedUrl)).status).toBe(200);
  expect((await fetch(mine[0].signedUrl.split('?')[0])).status).toBe(403);
  const { photos } = await json(
    await other.page.request.get('/api/progress/photos'),
  );
  expect(photos).toEqual([]);

  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  expect((await api.get('/api/me')).status()).toBe(401);

  // Al volver a entrar, los datos siguen ahí.
  await signIn(page, email);
  expect((await api.get(sessionPath)).ok()).toBe(true);
  const dump = JSON.stringify(await json(await api.get('/api/export')));
  expect(dump).toContain('Prueba');

  // Borrar los datos y volver a entrar: cuenta vacía y utilizable.
  const [photo2] = (await json(await api.get('/api/progress/photos'))).photos;
  await json(await api.delete('/api/me', { data: { confirm: true } }));
  expect((await fetch(photo2.signedUrl)).status).toBe(404);
  expect((await api.get('/api/me')).status()).toBe(401);
  await signIn(page, email);
  expect((await json(await api.get('/api/me'))).profile.email).toBe(email);
});

test('no se puede salir en silencio con series sin subir', async ({
  browser,
}) => {
  const { page } = await newAccount(browser);
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Empezar' }).first().click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);
  await page.getByLabel(/^Peso en kg, serie 1 de/).first().fill('60');
  await page.getByLabel(/^Repeticiones, serie 1 de/).first().fill('8');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Guardar serie' }).first().click();
  await expect(page.getByText(/1 por sincronizar/)).toBeVisible();

  // Vuelve la red, pero la base falla: avisa y no cierra la sesión.
  await page.route('**/api/sync/push', async (route) => {
    const { changes } = route.request().postDataJSON() as {
      changes: { entity: string; clientId: string }[];
    };
    await route.fulfill({
      json: {
        applied: [],
        conflicts: changes.map(({ entity, clientId }) => ({
          entity,
          clientId,
          reason: 'server_error',
        })),
      },
    });
  });
  await page.context().setOffline(false);
  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByText('Hay 1 cambio sin subir.')).toBeVisible();
  expect((await page.request.get('/api/me')).status()).toBe(200);

  // Cuando sí se puede subir, sale sin perder nada ni dejar rastro.
  await page.unroute('**/api/sync/push');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByText(/por sincronizar/)).toBeHidden();
});

test('un entreno libre se arma, se corrige y se descarta sin dejar récord', async ({
  browser,
}) => {
  const { page } = await newAccount(browser);
  const api = page.request;
  // Con las plantillas a la vista, la página ya responde a los toques.
  await page.goto('/entreno');
  await expect(page.getByText('Día A — Sentadilla')).toBeVisible();
  await page.getByRole('button', { name: 'Entreno libre' }).click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: /Añadir ejercicio/ }).click();
  const panel = page.getByRole('dialog');
  await panel.getByLabel(/Buscar/).first().fill('press de banca');
  await panel.getByRole('button', { name: /^Press de banca/ }).first().click();
  await page.getByLabel(/^Peso en kg, serie 1 de/).fill('100');
  await page.getByLabel(/^Repeticiones, serie 1 de/).fill('5');
  await page.getByRole('button', { name: 'Guardar serie' }).click();
  await expect(page.getByText('Serie 1: 100 kg × 5')).toBeVisible();

  await page.getByRole('button', { name: /^Editar serie 1/ }).click();
  await page.getByLabel('Peso (kg)', { exact: true }).first().fill('90');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Serie 1: 90 kg × 5')).toBeVisible();
  const prs = async () =>
    JSON.stringify(await (await api.get('/api/progress/prs')).json());
  expect(await prs()).toContain('90');
  expect(await prs()).not.toContain('"weightKg":100');

  const sessionPath = `/api/sessions/${page.url().split('/').pop()}`;
  expect((await api.post(`${sessionPath}/discard`)).ok()).toBe(true);
  expect(await prs()).not.toContain('"weightKg":90');
});

test('comer: guardar una comida, repetirla sin duplicar y copiar el día', async ({
  browser,
}) => {
  const { page } = await newAccount(browser);
  const api = page.request;
  const { foods } = await (await api.get('/api/foods')).json();
  const day = async (date: string) =>
    (await (await api.get(`/api/nutrition/${date}`)).json()).logs as unknown[];
  const logged = await api.post('/api/nutrition/log', {
    data: {
      clientId: randomUUID(),
      foodId: foods[0].id,
      logDate: '2026-12-20',
      meal: 'desayuno',
      servings: 2,
    },
  });
  expect(logged.ok(), await logged.text()).toBe(true);
  const saved = await api.post('/api/meals', {
    data: { name: 'Mi desayuno', date: '2026-12-20', meal: 'desayuno' },
  });
  expect(saved.status(), await saved.text()).toBe(201);
  const { meal } = await saved.json();
  const again = {
    data: { date: '2026-12-21', meal: 'cena', requestId: randomUUID() },
  };
  expect((await api.post(`/api/meals/${meal.id}/log`, again)).ok()).toBe(true);
  await api.post(`/api/meals/${meal.id}/log`, again);
  expect(await day('2026-12-21')).toHaveLength(1);
  const copied = await api.post('/api/nutrition/copy', {
    data: { fromDate: '2026-12-20', toDate: '2026-12-22', requestId: randomUUID() },
  });
  expect(copied.status(), await copied.text()).toBe(201);
  expect(await day('2026-12-22')).toHaveLength(1);
  // Sin respuesta del servidor, repetir la petición no crea otra fila.
  const own = {
    data: {
      id: randomUUID(),
      name: 'Agua de jamaica',
      serving_g: 100,
      kcal: 20,
      protein_g: 0,
      carbs_g: 5,
      fat_g: 0,
      barcode: '036000291452',
    },
  };
  const first = await api.post('/api/foods', own);
  expect(first.ok(), await first.text()).toBe(true);
  expect((await api.post('/api/foods', own)).ok()).toBe(true);
  // El mismo código escrito con 13 dígitos es el mismo producto.
  const found = await api.get('/api/foods/barcode/0036000291452');
  expect((await found.json()).food.id).toBe(own.data.id);
  const twice = {
    data: { id: randomUUID(), name: 'Otra', date: '2026-12-20', meal: 'desayuno' },
  };
  expect((await api.post('/api/meals', twice)).ok()).toBe(true);
  expect((await api.post('/api/meals', twice)).ok()).toBe(true);
  const { meals } = await (await api.get('/api/meals')).json();
  expect(meals).toHaveLength(2);
  const favorite = await api.post(`/api/foods/${foods[0].id}/favorite`);
  expect(favorite.ok(), await favorite.text()).toBe(true);
  expect((await (await api.get('/api/foods')).json()).favoriteIds).toEqual([
    foods[0].id,
  ]);
});

test('un programa crea sus días y empieza el primero con los pesos', async ({
  browser,
}) => {
  const { page } = await newAccount(browser);
  const api = page.request;
  const { exercises } = await (await api.get('/api/exercises')).json();
  // Los programas usan la biblioteca, que no viene en el repositorio.
  test.skip(exercises.length < 100, 'falta npm run db:exercises');
  const data = {
    slug: '531',
    maxes: { squat: 160, 'bench-press': 120, deadlift: 170, ohp: 70 },
    startedOn: '2026-12-21',
  };
  const { catalog } = await (await api.get('/api/programs')).json();
  data.slug = catalog[0].slug;
  const created = await api.post('/api/programs', { data });
  expect(created.status(), await created.text()).toBe(201);
  expect((await api.post('/api/programs', { data })).status()).toBe(409);
  await page.goto('/programas');
  await page.getByRole('button', { name: 'Empezar entreno del programa' }).click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);
  // 65 % de 144 kg (90 % de 160), a 2.5 kg.
  await expect(page.getByText(/Programa: 5 × 92\.5 kg/)).toBeVisible();
});

test('rutina a la medida: se crea, se revisa la semana y se cambia una máquina', async ({
  browser,
}) => {
  const { page } = await newAccount(browser);
  const api = page.request;
  const { exercises } = await (await api.get('/api/exercises')).json();
  test.skip(exercises.length < 100, 'falta npm run db:exercises');
  const answers = {
    goal: 'hypertrophy',
    experience: 'intermediate',
    daysPerWeek: 2,
    minutes: 45,
    equipment: 'gym',
    age: '18-39',
    recovery: 'good',
    currentVolume: null,
    priorities: ['pecho'],
    soreAreas: [],
    excluded: [],
    unavailable: [],
    missingStations: ['leg-press'],
    favorites: [],
    weekdays: [0, 3],
    split: 'auto',
    method: 'auto',
    reps: 'mixed',
    tools: 'mixed',
    supersets: true,
    phase: 'maintenance',
    otherSport: 'none',
    volumePreference: 'normal',
  };
  const data = { id: randomUUID(), answers, startedOn: '2026-12-21' };
  const created = await api.post('/api/planner', { data });
  expect(created.status(), await created.text()).toBe(201);
  const { program } = await created.json();
  // Reintentar da el mismo; otra rutina choca con la activa.
  const retry = await api.post('/api/planner', { data });
  expect((await retry.json()).program.id).toBe(program.id);
  const another = await api.post('/api/planner', { data: { ...data, id: randomUUID() } });
  expect(another.status()).toBe(409);
  const base = `/api/programs/${program.id}`;
  const days = async () => (await (await api.get(base)).json()).days;

  for (const day of (await days()).filter((d: { week: number }) => d.week === 1)) {
    const started = await api.post(`${base}/days/${day.id}/start`, {
      data: { clientId: randomUUID() },
    });
    const path = `/api/sessions/${(await started.json()).sessionId}`;
    const { session } = await (await api.get(path)).json();
    const saved = await api.post(`${path}/sets`, {
      data: {
        clientId: randomUUID(),
        exerciseId: session.exercises[0].exercise_id,
        setIndex: 0,
        weightKg: 50,
        reps: 8,
        rir: 2,
      },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
    expect((await api.post(`${path}/finish`, { data: {} })).ok()).toBe(true);
    const feedback = await api.patch(`${path}/feedback`, {
      data: { feedback: { effort: 'right', energy: 'good', pain: null } },
    });
    expect(feedback.ok(), await feedback.text()).toBe(true);
  }

  await page.goto('/hoy');
  await page.getByRole('link', { name: /¿Cómo te fue en la semana 1\?/ }).click();
  const pick = (group: string, option: RegExp) =>
    page
      .getByRole('group', { name: group, exact: true })
      .getByRole('button', { name: option })
      .click();
  await pick('Recuperación', /^Mal/);
  await pick('Sueño', /^Mal$/);
  await pick('Estrés', /^Mucho$/);
  await pick('Ganas de entrenar', /^Pocas$/);
  await pick('Tiempo', /^Sí$/);
  const before = await days();
  await page.getByRole('button', { name: 'Ver mis ajustes' }).click();
  await expect(page.getByText(/descarga/i).first()).toBeVisible();
  await page.getByRole('button', { name: /^Aplicar/ }).click();
  await expect(page.getByRole('heading', { name: 'Semana 1 revisada' })).toBeVisible();
  const sets = (list: { week: number; prescription: { sets: unknown[] }[] }[], week: number) =>
    list
      .filter((d) => d.week === week)
      .flatMap((d) => d.prescription)
      .reduce((n, e) => n + e.sets.length, 0);
  const after = await days();
  expect(sets(after, 2)).toBeLessThan(sets(before, 2));
  expect(sets(after, 1)).toBe(sets(before, 1));

  // «No está en mi gym»: cambia en lo que falta y se recuerda.
  const next = after.find((d: { status: string }) => d.status === 'pending');
  const from = next.prescription[0].slug;
  const started = await api.post(`${base}/days/${next.id}/start`, {
    data: { clientId: randomUUID() },
  });
  const { session } = await (
    await api.get(`/api/sessions/${(await started.json()).sessionId}`)
  ).json();
  const inUse = new Set(session.exercises.map((e: { exercise_id: string }) => e.exercise_id));
  const swapped = await api.post('/api/programs/swap', {
    data: {
      programDayId: next.id,
      fromExerciseId: session.exercises[0].exercise_id,
      toExerciseId: exercises.find((e: { id: string }) => !inUse.has(e.id)).id,
      reason: 'unavailable',
    },
  });
  expect(swapped.ok(), await swapped.text()).toBe(true);
  expect((await swapped.json()).changedDays).toBeGreaterThan(0);

  // Otra pestaña cambia el día entre que se lee y se escribe: 409, no se pisa.
  const later = (await days()).find((d: { status: string }) => d.status === 'pending');
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('begin');
    await db.query('select 1 from programs where id = $1 for update', [program.id]);
    await db.query(
      `update program_days set prescription = jsonb_set(prescription, '{0,restS}', '77')
        where id = $1`,
      [later.id],
    );
    const slug = later.prescription[0].slug;
    const { rows } = await db.query('select id from exercises where slug = $1', [slug]);
    const clash = api.post('/api/programs/swap', {
      data: {
        programDayId: later.id,
        fromExerciseId: rows[0].id,
        toExerciseId: exercises.find((e: { id: string }) => !inUse.has(e.id)).id,
        reason: 'dislike',
      },
      timeout: 10_000,
    });
    await expect(async () => {
      const waiting = await db.query(
        `select 1 from pg_stat_activity where wait_event_type = 'Lock'`,
      );
      expect(waiting.rowCount).toBeGreaterThan(0);
    }).toPass({ timeout: 8_000 });
    await db.query('commit');
    expect((await clash).status()).toBe(409);
  } finally {
    await db.end();
  }
  const pending = (await days()).filter((d: { status: string }) => d.status === 'pending');
  expect(JSON.stringify(pending)).not.toContain(`"${from}"`);
  const { start } = await (await api.get('/api/planner')).json();
  expect(start.gym).toEqual({ unavailable: [from], missingStations: ['leg-press'] });
});

test('plan de alimentación: se crea, se registra el menú, se exporta y se borra', async ({
  browser,
}) => {
  const { page } = await newAccount(browser);
  const api = page.request;
  const slugs = ['pollo-pechuga-sin-piel-asada', 'limon'];
  const { foods } = await (await api.get('/api/foods')).json();
  test.skip(
    !slugs.every((slug) => foods.some((f: { slug: string | null }) => f.slug === slug)),
    'falta npm run db:foods',
  );
  const answers = NUTRITION_ANSWERS;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
  const data = { id: randomUUID(), answers, startedOn: today };
  const created = await api.post('/api/nutrition/plan', { data });
  expect(created.status(), await created.text()).toBe(201);
  const { plan } = await created.json();
  // Reintentar da el mismo; otro plan choca con el activo.
  const retry = await api.post('/api/nutrition/plan', { data });
  expect((await retry.json()).plan.id).toBe(plan.id);
  const other = { ...data, id: randomUUID(), answers: { ...answers, goal: 'maintain' } };
  expect((await api.post('/api/nutrition/plan', { data: other })).status()).toBe(409);
  const replaced = await api.post('/api/nutrition/plan', {
    data: { ...other, replace: true },
  });
  expect(replaced.status(), await replaced.text()).toBe(201);
  const next = (await replaced.json()).plan;
  expect(next.targets.default.kcal).toBeGreaterThan(plan.targets.default.kcal);
  const { targets } = await (await api.get('/api/nutrition/targets')).json();
  expect(targets).toEqual(next.targets);

  const meal = {
    data: {
      date: today,
      meal: 'comida',
      items: slugs.map((slug) => ({ slug, grams: 100 })),
      requestId: randomUUID(),
    },
  };
  const logged = await api.post('/api/nutrition/plan/log', meal);
  expect(logged.status(), await logged.text()).toBe(201);
  expect((await api.post('/api/nutrition/plan/log', meal)).status()).toBe(201);
  expect((await (await api.get(`/api/nutrition/${today}`)).json()).logs).toHaveLength(2);
  const marked = await api.patch('/api/nutrition/plan', {
    data: { planId: next.id, slug: 'limon', list: 'excluded', on: true },
  });
  expect((await marked.json()).plan.answers.excluded).toEqual(['limon']);

  const dump = await (await api.get('/api/export')).json();
  expect(dump.nutritionPlans).toHaveLength(2);
  expect(dump.nutritionReviews).toEqual([]);
  expect(dump.waterLogs).toEqual([]);

  const { profile } = await (await api.get('/api/me')).json();
  expect((await api.delete('/api/me', { data: { confirm: true } })).ok()).toBe(true);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    for (const table of ['nutrition_plans', 'nutrition_reviews', 'water_logs']) {
      const { rows } = await db.query(`select 1 from ${table} where user_id = $1`, [profile.id]);
      expect(rows, table).toEqual([]);
    }
  } finally {
    await db.end();
  }
});
