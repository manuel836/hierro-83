/**
 * Datos difíciles pero posibles en las pantallas reales: nombres larguísimos,
 * 60 entrenos, una sola serie, cuenta vacía, letra grande y 320 px. Falla si
 * algo se sale, se corta, queda chico para el dedo o se muestra crudo. Las
 * capturas quedan en test-results/pantallas (ver .claude/skills/break-ui).
 */
import pg from 'pg';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { newAccount, nutritionPlan } from './cuenta';

const LONG = {
  person: 'María José de la Cruz y Fernández-Wiśniewska',
  exercise:
    'Elevaciones laterales con mancuernas en banco inclinado a una mano con pausa de dos segundos',
  routine:
    'Empuje pesado con énfasis en pecho superior, hombro lateral y tríceps (versión de 45 minutos)',
  folder: 'Acumulación de volumen, bloque de otoño',
  food: 'Barrita de proteína sabor chocolate con crema de cacahuate y trozos de galleta',
  brand: 'Laboratorios Internacionales de Nutrición Deportiva',
  notes:
    'Agarre neutro, codos pegados.\nSi molesta el hombro, baja el peso y acorta el recorrido; no llegues al fallo las primeras dos semanas.',
};

const VIEWS = [
  { name: '320-claro', width: 320, letter: 100, colorScheme: 'light' },
  { name: '390-oscuro-letra-130', width: 390, letter: 130, colorScheme: 'dark' },
] as const;

// Con `next dev` cada pantalla se compila la primera vez que se abre.
test.describe.configure({ timeout: 180_000 });

let db: pg.Client;
test.beforeAll(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
});
test.afterAll(() => db.end());

const one = async (sql: string, values: unknown[]) =>
  (await db.query(sql, values)).rows[0]?.id as string;

/** Muchos datos, y cada uno en su peor versión creíble. */
async function fillHard(user: string) {
  await db.query('update profiles set name = $2 where id = $1', [user, LONG.person]);
  const exercise = await one(
    `insert into exercises (user_id, name, muscle_groups, equipment, unilateral)
     values ($1, $2, '{hombros}', '{mancuernas}', true) returning id`,
    [user, LONG.exercise],
  );
  const routine = await one(
    `insert into workout_templates (user_id, name, folder) values ($1, $2, $3) returning id`,
    [user, LONG.routine, LONG.folder],
  );
  await db.query(
    `insert into template_exercises (template_id, exercise_id, position, target_sets,
       target_rep_min, target_rep_max, target_rir, target_rest_s, superset, notes)
     select $1, id, n, 12, 8, 12, 2, 900, case when n < 2 then 1 end, $3
     from (select id, row_number() over (order by user_id nulls last, name) - 1 as n
           from exercises where id = $2 or slug in ('bench-press', 'squat', 'romanian-deadlift')) q`,
    [routine, exercise, LONG.notes],
  );
  await db.query(
    `with s as (
       insert into workout_sessions (client_id, user_id, template_id, status, started_at, ended_at)
       select gen_random_uuid(), $1, case when n % 2 = 1 then $2::uuid end, 'completed',
              now() - make_interval(days => n * 2 + 1, mins => 185), now() - make_interval(days => n * 2 + 1)
       from generate_series(0, 59) n returning id, started_at)
     insert into sets (client_id, session_id, user_id, exercise_id, set_index, weight_kg, reps, rir)
     select gen_random_uuid(), s.id, $1, e.id, i, case when e.id = $3 then 42.25 else 287.5 end, 12, 10
     from s, generate_series(0, 9) i, exercises e
     where e.id = $3 or e.slug in ('squat', 'bench-press', 'deadlift')`,
    [user, routine, exercise],
  );
  await db.query(
    `insert into body_weight_logs (user_id, log_date, weight_kg)
     select $1, current_date - n, 129.9 - n * 0.35 from generate_series(0, 45) n`,
    [user],
  );
  const food = await one(
    `insert into foods (user_id, name, brand, serving_g, kcal, protein_g, carbs_g, fat_g)
     values ($1, $2, $3, 62.5, 324.56, 19.94, 27.75, 14.55) returning id`,
    [user, LONG.food, LONG.brand],
  );
  await db.query(
    `insert into food_logs (client_id, user_id, food_id, log_date, meal, servings, kcal, protein_g, carbs_g, fat_g)
     select gen_random_uuid(), $1, $2, (now() at time zone 'America/Mexico_City')::date, meal,
            1.25, 405.7, 24.93, 34.69, 18.19
     from unnest(array['desayuno', 'comida', 'pre-entreno', 'cena', 'snack']) meal, generate_series(1, 3)`,
    [user, food],
  );
  return { exercise, routine };
}

/** Exactamente uno de cada cosa: aquí fallan los plurales. */
async function fillOne(user: string) {
  await db.query("update profiles set name = 'Jo' where id = $1", [user]);
  await db.query(
    `with s as (
       insert into workout_sessions (client_id, user_id, status, started_at, ended_at)
       values (gen_random_uuid(), $1, 'completed', now() - interval '1 minute', now()) returning id)
     insert into sets (client_id, session_id, user_id, exercise_id, set_index, weight_kg, reps)
     select gen_random_uuid(), s.id, $1, e.id, 0, 2.5, 1 from s, exercises e where e.slug = 'bench-press'`,
    [user],
  );
  await db.query(
    'insert into body_weight_logs (user_id, log_date, weight_kg) values ($1, current_date, 90)',
    [user],
  );
}

/** Corre dentro de la página y devuelve lo que una persona vería mal. */
function defects(): string[] {
  const found = new Set<string>();
  const width = document.documentElement.clientWidth;
  const name = (el: Element) =>
    (el.getAttribute('aria-label') ?? el.textContent ?? el.tagName)
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 50);
  if (document.documentElement.scrollWidth > width + 1) {
    found.add(`la página mide ${document.documentElement.scrollWidth} de ${width}`);
  }
  for (const el of document.querySelectorAll<HTMLElement>('body *')) {
    const box = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    if (!box.width || !box.height || css.visibility === 'hidden') continue;
    if (el.closest('.sr-only, svg')) continue;
    const leaf = el.children.length === 0 && el.textContent!.trim() !== '';
    const scrolls = el.closest('.overflow-x-auto');
    if (leaf && !scrolls && (box.right > width + 1 || box.left < -1)) {
      found.add(`se sale: ${name(el)}`);
    }
    if (leaf && css.display !== 'inline' && css.overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1) {
      found.add(`no cabe en su caja: ${name(el)}`);
    }
    if (el instanceof HTMLInputElement && el.inputMode && el.value && el.scrollWidth > el.clientWidth + 1) {
      found.add(`cifra cortada: ${el.value} en ${name(el)}`);
    }
    if (el.matches('button, a, input, select, summary')) {
      // Un enlace dentro de un párrafo no es un botón, y siete días no caben
      // a 44 px en una pantalla de 320.
      if (el.closest('p, footer, .grid-cols-7')) continue;
      const area = (el.closest('label') ?? el).getBoundingClientRect();
      if (area.height < 43.5 || area.width < 43.5) {
        found.add(`chico para el dedo: ${Math.round(area.width)}×${Math.round(area.height)} ${name(el)}`);
      }
    }
  }
  const text = document.body.innerText;
  const rules: [string, RegExp][] = [
    ['valor crudo', /\b(NaN|undefined|null|Infinity|Invalid Date|\[object \w+\]|\d{4}-\d{2}-\d{2})\b/g],
    // Sin contar los números de un nombre o un correo.
    ['sin separador de miles', /(?<![\w.,-])\d{5,}(\.\d+)?(?![\w.,-])/g],
    [
      'plural',
      /(?<![\d.,–-])1 (series|entrenos|semanas|días|ejercicios|porciones|repeticiones|sesiones|minutos|músculos|rutinas|alimentos|registros)\b/g,
    ],
  ];
  for (const [label, rule] of rules) {
    for (const match of text.matchAll(rule)) found.add(`${label}: ${match[0]}`);
  }
  return [...found];
}

/** Una dirección, o una dirección y el botón que abre su panel. */
type Stop = string | [path: string, button: string];

/** Revisa en todas las vistas; devuelve los defectos en vez de parar en el primero. */
async function review(browser: Browser, from: Page, scenario: string, stops: Stop[]) {
  const storageState = await from.context().storageState();
  const problems: string[] = [];
  await Promise.all(
    VIEWS.map(async ({ name, width, letter, colorScheme }) => {
      const context = await browser.newContext({
        storageState,
        viewport: { width, height: 780 },
        colorScheme,
        hasTouch: true,
        isMobile: true,
        serviceWorkers: 'block',
        locale: 'es-MX',
        timezoneId: 'America/Mexico_City',
      });
      const page = await context.newPage();
      page.on('pageerror', (error) => problems.push(`${name}: error ${error.message}`));
      for (const stop of stops) {
        const [path, button] = typeof stop === 'string' ? [stop, ''] : stop;
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await page.addStyleTag({ content: `html { font-size: ${letter}% !important }` });
        if (button) await page.getByRole('button', { name: button }).first().click();
        const label = `${path.replace(/[0-9a-f-]{36}/, 'detalle')} ${button}`
          .trim()
          .replace(/[^\wáéíóúñ]+/gi, '-')
          .slice(1);
        for (const defect of await page.evaluate(defects)) {
          problems.push(`${scenario} ${name} ${label}: ${defect}`);
        }
        await page.screenshot({
          path: `test-results/pantallas/${scenario}-${name}-${label}.png`,
          fullPage: true,
        });
      }
      await context.close();
    }),
  );
  return problems;
}

const PAGES = [
  '/hoy',
  '/entreno',
  '/entreno/tecnica',
  '/ejercicios',
  '/historial',
  '/nutricion',
  '/nutricion/plan',
  '/nutricion/menu',
  '/nutricion/super',
  '/nutricion/revision',
  '/progreso',
  '/programas',
  '/dudas',
  '/ajustes',
];
const userId = (email: string) => one('select id from profiles where email = $1', [email]);

test('con datos larguísimos nada se sale ni se corta', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  const user = await userId(email);
  const { exercise, routine } = await fillHard(user);
  await nutritionPlan(page, email, 8);
  const session = await one(
    'select id from workout_sessions where user_id = $1 order by started_at desc limit 1',
    [user],
  );
  // Un entreno en curso con la rutina larga: la pantalla que más se usa.
  await page.goto('/entreno');
  await page
    .getByRole('article')
    .filter({ hasText: LONG.routine })
    .getByRole('button', { name: 'Empezar' })
    .click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);

  expect(
    await review(browser, page, 'dificil', [
      ...PAGES,
      new URL(page.url()).pathname,
      [new URL(page.url()).pathname, 'Calculadoras'],
      ['/nutricion', 'Añadir comida'],
      ['/nutricion', 'Escribe lo que comiste'],
      ['/nutricion', 'Objetivo: Normal'],
      `/historial/${session}`,
      `/ejercicios/${exercise}`,
      `/entreno/rutinas/${routine}`,
    ]),
  ).toEqual([]);
});

test('con uno de cada cosa los plurales salen bien', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  await fillOne(await userId(email));
  expect(await review(browser, page, 'uno', PAGES)).toEqual([]);
});

test('una cuenta sin nada explica qué hacer y no se ve rota', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  await db.query('delete from workout_templates where user_id = $1', [await userId(email)]);
  expect(await review(browser, page, 'vacio', PAGES)).toEqual([]);
});

test('en un iPhone, «Guardar serie» se ve sin deslizar, no se mueve y no duplica', async ({
  browser,
}) => {
  const { page } = await newAccount(browser, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  });
  // Instalada: la hora arriba y la raya de inicio abajo quitan lugar.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', {
    insets: { top: 47, topMax: 47, bottom: 34, bottomMax: 34 },
  });
  await page.goto('/entreno');
  await page.getByRole('button', { name: 'Empezar' }).first().click();
  await expect(page).toHaveURL(/\/entreno\/[0-9a-f-]{36}$/);

  const save = page.getByRole('button', { name: /^(Guardar serie|Guardando…|Serie guardada)$/ }).first();
  const tabs = page.getByRole('navigation').last();
  const top = async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    const [button, menu] = [await save.boundingBox(), await tabs.boundingBox()];
    expect(button!.y + button!.height).toBeLessThanOrEqual(menu!.y);
    return button!.y;
  };
  await expect(save).toBeVisible();
  await top();

  await page.getByLabel(/^Peso en kg, serie 1 de/).first().fill('100');
  await page.getByLabel(/^Repeticiones, serie 1 de/).first().fill('5');
  await save.click();
  await expect(page.getByText('Serie 2 de', { exact: false }).first()).toBeVisible();
  const second = await top();
  // Con el dedo en el mismo lugar, un segundo toque no guarda otra serie.
  const spot = (await save.boundingBox())!;
  await page.waitForTimeout(1100);
  await page.touchscreen.tap(spot.x + 60, spot.y + 20);
  await page.waitForTimeout(250);
  await page.touchscreen.tap(spot.x + 60, spot.y + 20);
  await expect(page.getByText('Serie 3 de', { exact: false }).first()).toBeVisible();
  await expect(save).toBeEnabled();
  expect(Math.abs((await top()) - second)).toBeLessThanOrEqual(1);
  await expect(page.getByText(/^Serie \d+: 100 kg × 5/)).toHaveCount(2);

  // Sin señal tampoco se mueve, y al volver deja de decir que falta subirla.
  await page.context().setOffline(true);
  await save.click();
  await expect(page.getByText('Guardada sin conexión')).toBeVisible();
  await expect(save).toBeEnabled();
  expect(Math.abs((await top()) - second)).toBeLessThanOrEqual(1);
  await page.context().setOffline(false);
  await expect(page.getByText('Por sincronizar', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Guardada sin conexión')).toHaveCount(0);
  await expect(page.getByText(/^Serie \d+: 100 kg × 5/)).toHaveCount(3);
});
