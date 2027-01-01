/**
 * Brincos al cargar: cada pantalla sin caché, con internet lento y el
 * procesador a un cuarto. Falla si el contenido se mueve solo. Mide la
 * versión compilada (`npx next build && npx next start`); con `next dev` se
 * salta. Ver .claude/skills/fix-layout-shift.
 */
import pg from 'pg';
import { expect, test, type Browser, type BrowserContext } from '@playwright/test';
import { newAccount, nutritionPlan } from './cuenta';

const LIMIT = 0.02;

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

interface Shift {
  at: number;
  value: number;
  moved: string[];
}

/** Corre antes que la página: apunta cada brinco y qué se movió. */
function record() {
  const shifts: Shift[] = [];
  Object.assign(window, { __shifts: shifts });
  // Nunca el texto: puede ser de la persona.
  const label = (node: Node | null) =>
    node instanceof HTMLElement
      ? [node.tagName.toLowerCase(), ...[...node.classList].slice(0, 3)].join('.')
      : '?';
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[];
    })[]) {
      if (entry.hadRecentInput) continue;
      shifts.push({
        at: Math.round(entry.startTime),
        value: entry.value,
        moved: entry.sources.map(
          (s) => `${label(s.node)} ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)}`,
        ),
      });
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

/** CLS como lo calcula Chrome: la peor ráfaga, de 5 s como máximo. */
function score(shifts: Shift[]): number {
  let worst = 0;
  let burst = 0;
  let start = 0;
  let last = Number.NEGATIVE_INFINITY;
  for (const { at, value } of shifts) {
    if (at - last > 1000 || at - start > 5000) {
      burst = 0;
      start = at;
    }
    burst += value;
    last = at;
    worst = Math.max(worst, burst);
  }
  return worst;
}

/** Cuenta con un mes de entrenos y, si se pide, un programa en marcha. */
async function prepare(browser: Browser, withProgram: boolean) {
  const { page, email } = await newAccount(browser);
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(
    `with u as (select id from profiles where email = $1), s as (
       insert into workout_sessions (client_id, user_id, status, started_at, ended_at)
       select gen_random_uuid(), u.id, 'completed', now() - make_interval(days => n * 2 + 1, mins => 65),
              now() - make_interval(days => n * 2 + 1)
       from u, generate_series(0, 14) n returning id, user_id)
     insert into sets (client_id, session_id, user_id, exercise_id, set_index, weight_kg, reps, rir)
     select gen_random_uuid(), s.id, s.user_id, e.id, i, 100, 5, 2
     from s, generate_series(0, 2) i, exercises e where e.slug in ('squat', 'bench-press', 'deadlift')`,
    [email],
  );
  await db.end();
  let program = '';
  if (withProgram) {
    const { catalog } = await (await page.request.get('/api/programs')).json();
    const created = await page.request.post('/api/programs', {
      data: {
        slug: catalog[0].slug,
        maxes: { squat: 160, 'bench-press': 120, deadlift: 170, ohp: 70 },
        startedOn: '2026-12-21',
      },
    });
    test.skip(!created.ok(), 'falta npm run db:exercises');
    program = (await created.json()).program.id;
    // Progreso se abre por primera vez con metas puestas.
    for (const [lift, targetKg] of [['squat', 150], ['bench', 130]] as const) {
      const dueOn = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
      expect((await page.request.put('/api/goals', { data: { lift, targetKg, dueOn } })).ok()).toBe(true);
    }
  }
  // Con la IA aceptada, /dudas se ve como se usa a diario.
  await page.request.put('/api/ai', { data: { allowed: true, notice: 'google-menu' } });
  // Ya abrió la app antes: la segunda visita es la que se repite cada día.
  await page.goto('/entreno');
  await page.waitForLoadState('networkidle');
  return { state: await page.context().storageState(), program };
}

/** Carga cada pantalla en frío y devuelve las que se mueven. */
async function measure(browser: Browser, storageState: StorageState, paths: string[]) {
  const context = await browser.newContext({
    storageState,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 300,
    downloadThroughput: 180_000,
    uploadThroughput: 84_000,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(record);
  const moving: string[] = [];
  for (const path of paths) {
    await page.goto(path, { waitUntil: 'load' });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    const shifts = await page.evaluate(
      () => (window as unknown as { __shifts: Shift[] }).__shifts,
    );
    const total = score(shifts);
    console.log(`${path.padEnd(12)} ${total.toFixed(3)}`);
    if (total <= LIMIT) continue;
    const detail = shifts
      .filter((s) => s.value > 0.005)
      .map((s) => `${s.at} ms ${s.moved.join(', ')}`);
    moving.push(`${path} ${total.toFixed(3)}: ${detail.join(' | ')}`);
  }
  await context.close();
  return moving;
}

test.beforeEach(async ({ request }) => {
  const cache = (await request.get('/entrar')).headers()['cache-control'] ?? '';
  test.skip(/no-store|no-cache/.test(cache), 'mide la versión compilada');
});

test('con un programa en marcha, nada brinca al cargar con internet lento', async ({ browser }) => {
  const { state, program } = await prepare(browser, true);
  // De dos en dos: más a la vez falsearía el procesador lento.
  const moving = await Promise.all([
    measure(browser, state, ['/hoy', '/entreno', '/nutricion', '/progreso']),
    measure(browser, state, ['/historial', '/ejercicios', '/programas', `/programas/${program}`, '/ajustes', '/dudas', '/entreno/tecnica']),
  ]);
  expect(moving.flat()).toEqual([]);
});

test('sin programa tampoco brincan Hoy ni Entreno', async ({ browser }) => {
  const { state } = await prepare(browser, false);
  expect(await measure(browser, state, ['/hoy', '/entreno'])).toEqual([]);
});

test('con plan de alimentación tampoco brincan sus pantallas', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  // Ocho días después ya toca la revisión: Hoy y Nutrición muestran su aviso.
  await nutritionPlan(page, email, 8);
  await page.goto('/nutricion/menu');
  await page.waitForLoadState('networkidle');
  const state = await page.context().storageState();
  const moving = await Promise.all([
    measure(browser, state, ['/nutricion', '/nutricion/menu', '/hoy']),
    measure(browser, state, ['/nutricion/plan', '/revision', '/nutricion/super', '/nutricion/cocina']),
  ]);
  expect(moving.flat()).toEqual([]);
});
