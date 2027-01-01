/** Día de competencia, con la API simulada: del plan al resultado, con prisas y equivocaciones. */
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City' });

const day = (ahead: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(Date.now() + ahead * 86_400_000);
/** La hora del teléfono, el día de la competencia. */
const clockAt = (time: string) => new Date(`${day(0)}T${time}:00-06:00`);
// Siempre temprano: a media mañana de verdad, la pantalla ya no deja cambiar la apertura.
test.beforeEach(({ page }) => page.clock.install({ time: clockAt('07:30') }));

const PROGRAM = {
  id: 'p', slug: null, name: 'Mi rutina', weeks: 8, status: 'active', startedOn: day(-50), totalDays: 24, doneDays: 20, nextDay: null,
  config: {
    trainingMax: { squat: 180, 'bench-press': 120, deadlift: 200 }, roundTo: 2.5, cycle: 1,
    planner: { powerlifting: { meetDate: day(9), deadliftStyle: 'sumo' } },
  },
};
/** Espera a que la pantalla vuelva a aceptar toques. */
async function tap(page: Page, name: string | RegExp) {
  await page.waitForTimeout(520);
  await page.getByRole('button', { name, exact: typeof name === 'string' }).click();
}
const weight = (page: Page) => page.getByRole('group', { name: /intento/ }).getByRole('status');

async function open(page: Page, program: object | null = PROGRAM) {
  await page.route('**/api/programs', (route) => route.fulfill({ json: { active: program, catalog: [], previous: [] } }));
  await page.goto('/entreno/competencia');
}

test('del plan al total, con un nulo, una corrección y la app cerrada a medias', async ({ page }) => {
  await open(page);
  // Viene de su programa.
  await expect(page.getByText('Faltan 9 días.')).toBeVisible();
  await expect(page.getByLabel('Sentadilla', { exact: true })).toHaveValue('180');
  await expect(page.getByText('Son las estimadas de tu programa.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: '1.er intento de sentadilla: 162.5 kg, 93 % de éxito' })).toBeVisible();
  await tap(page, 'Seguro');
  await expect(page.getByRole('button', { name: /^1\.er intento de sentadilla: 157\.5 kg/ })).toBeVisible();
  await tap(page, 'Normal');
  // Cambiar uno mueve solo a los que ya no caben.
  await tap(page, /^3\.er intento de banca/);
  await page.getByRole('button', { name: 'Subir 2.5 kg' }).click();
  await expect(page.getByRole('button', { name: /^3\.er intento de banca: 122\.5 kg/ })).toBeVisible();
  await page.getByLabel('Empieza a las').fill('10:00');
  await page.getByLabel('Pasan antes de ti').fill('9');
  // Al teclear «14» se pasa por «1»: los que van antes siguen siendo nueve.
  await page.getByLabel('Levantadores en tu grupo').press('ControlOrMeta+a');
  await page.getByLabel('Levantadores en tu grupo').pressSequentially('14');
  await expect(page.getByRole('row', { name: 'Sentadilla 9:27 10:09' })).toBeVisible();
  // Dejarlo vacío regresa lo que había al entrar.
  await page.getByLabel('Levantadores en tu grupo').press('Enter');
  await page.getByLabel('Levantadores en tu grupo').fill('');
  await page.getByLabel('Pasan antes de ti').fill('5');
  await expect(page.getByLabel('Levantadores en tu grupo')).toHaveValue('14');
  await page.getByLabel('Levantadores en tu grupo').fill('12');
  await expect(page.getByRole('row', { name: 'Sentadilla 9:23 10:05' })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Banca 10:38 11:01' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await tap(page, 'Empezar la competencia');
  await expect(page.getByText('145 kg × 1')).toBeVisible();
  // El límite para cambiar la apertura va a su hora: antes de la última serie.
  await expect(page.getByRole('listitem').filter({ hasText: /^9:57Hasta aquí puedes cambiar/ })).toBeVisible();
  expect((await page.getByRole('listitem').allInnerTexts()).findIndex((text) => text.startsWith('9:57'))).toBeLessThan(
    (await page.getByRole('listitem').allInnerTexts()).findIndex((text) => text.includes('145 kg')),
  );
  await tap(page, 'Ya calenté');
  await expect(page.getByRole('heading', { name: '162.5 kg' })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Válido' })).toBeInViewport();
  // Con doble toque, el segundo no contesta la pregunta que aparece ahí.
  await page.waitForTimeout(520);
  await page.getByRole('button', { name: 'Válido' }).dblclick();
  await expect(page.getByRole('heading', { name: '¿Cómo lo sentiste?' })).toBeVisible();
  await page.reload();
  await tap(page, 'Me sobró');
  await expect(weight(page)).toHaveText('175 kg');
  await expect(page.getByText('Te sobró: sube más que en tu plan.')).toBeInViewport();
  await expect(page.getByRole('timer')).toContainText('Te quedan menos de');
  await expect(page.getByRole('button', { name: 'Ya lo pedí' })).toBeInViewport();
  await page.getByRole('button', { name: 'Bajar 2.5 kg' }).click();
  await tap(page, 'Ya lo pedí');
  await expect(page.getByRole('heading', { name: '172.5 kg' })).toBeVisible();

  // Se equivocó de botón: lo corrige.
  await tap(page, 'Válido');
  await tap(page, 'Corregir lo último que anoté');
  await expect(page.getByRole('heading', { name: '172.5 kg' })).toBeVisible();
  await tap(page, 'Nulo');
  await tap(page, 'Me lo marcaron nulo');
  await expect(weight(page)).toHaveText('172.5 kg');
  await expect(page.getByRole('button', { name: 'Bajar 2.5 kg' })).toBeDisabled();
  await expect(page.getByText('Ya tienes uno válido: repite solo si te compensa.')).toBeInViewport();
  await expect(page.getByText(/^De 100 que repitieron el segundo, 53 lo sacaron\./)).toBeVisible();
  await tap(page, 'Ya lo pedí');
  await tap(page, 'Válido');
  // Tras el tercero sigue la banca, sin preguntar.
  await expect(page.getByRole('heading', { name: 'Calienta' })).toBeVisible();
  await expect(page.getByText('Abres con 107.5 kg')).toBeVisible();

  for (const _ of ['banca', 'peso muerto']) {
    await tap(page, 'Ya calenté');
    await tap(page, 'Válido');
    await tap(page, 'Al límite');
    await tap(page, 'No hacer más intentos aquí');
  }
  await expect(page.getByRole('heading', { name: '460 kg' })).toBeVisible();
  await expect(page.getByText('162.5 válido · 172.5 nulo · 172.5 válido')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('sin programa: pide las marcas, y lo que deja vacío no lo compite', async ({ page }) => {
  await open(page, null);
  const start = page.getByRole('button', { name: 'Empezar la competencia' });
  await expect(start).toBeDisabled();
  await expect(start).toHaveAccessibleDescription('Para empezar, escribe arriba tu mejor marca de al menos un levantamiento.');
  await page.getByLabel('Banca', { exact: true }).fill('mucho');
  await expect(start).toHaveAccessibleDescription('Para empezar, corrige tu marca de banca.');
  await expect(page.getByText('Escribe solo los kilos, por ejemplo 162.5.')).toBeVisible();
  await page.getByLabel('Banca', { exact: true }).fill('100');
  await expect(page.getByRole('button', { name: /intento de/ })).toHaveCount(3);
  await expect(page.getByText(/^Para empezar/)).toHaveCount(0);
  await tap(page, 'Empezar la competencia');
  // El calentamiento va pesado: baja una vez, desde la lista.
  await tap(page, /puedes cambiar tu apertura/);
  await tap(page, 'El calentamiento va pesado: abrir con 87.5 kg');
  await expect(page.getByText('Abres con 87.5 kg')).toBeVisible();
  await expect(page.getByRole('button', { name: /va pesado/ })).toHaveCount(0);
  await tap(page, 'Ya calenté');
  await expect(page.getByRole('heading', { name: '87.5 kg' })).toBeVisible();
  for (let i = 0; i < 3; i += 1) {
    await tap(page, 'Nulo');
    if (i === 2) break;
    await tap(page, 'No pude con el peso');
    await tap(page, 'Ya lo pedí');
  }
  await expect(page.getByText('Te faltó uno válido en banca.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Guardar en mi historial' })).toHaveCount(0);
  page.once('dialog', (dialog) => void dialog.accept());
  await tap(page, 'Borrar y empezar de nuevo');
  await expect(page.getByLabel('Banca', { exact: true })).toHaveValue('');
});

test('van tarde: pregunta antes de mover las horas, y corregir las regresa', async ({ page }) => {
  await page.clock.setSystemTime(clockAt('09:40'));
  await open(page);
  await page.getByLabel('Empieza a las').fill('10:00');
  await page.getByLabel('Pasan antes de ti').fill('5');
  await tap(page, 'Empezar la competencia');
  await expect(page.getByRole('button', { name: /Hasta aquí puedes cambiar/ })).toBeVisible();
  // Pasado el límite ya no lo ofrece.
  await page.clock.setSystemTime(clockAt('09:58'));
  await tap(page, /Ya pasó la hora de cambiar/);
  await expect(page.getByText('El límite fue cerca de las 9:57.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /va pesado/ })).toHaveCount(0);
  await tap(page, 'Ya calenté');

  await page.clock.setSystemTime(clockAt('10:30'));
  await tap(page, 'Válido');
  await tap(page, 'Como esperaba');
  await tap(page, 'Ya lo pedí');
  await expect(page.getByText('Segundo intento de sentadilla · cerca de las 10:17')).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Van 25 minutos tarde?' })).toBeVisible();
  await expect(page.getByText('Anotaste tu último intento a las 10:30, y tocaba cerca de las 10:05.')).toBeVisible();
  await tap(page, 'Sí, corrige');
  await expect(page.getByText('Segundo intento de sentadilla · cerca de las 10:42')).toBeVisible();
  await expect(page.getByRole('heading', { name: /^¿Van/ })).toHaveCount(0);
  await expect(page.getByText('Banca cerca de las 11:26')).toBeVisible();
  // El tercero lo anotó mucho después: la banca no se mueve.
  await page.clock.setSystemTime(clockAt('10:42'));
  await tap(page, 'Válido');
  await tap(page, 'Como esperaba');
  await tap(page, 'Ya lo pedí');
  await page.clock.setSystemTime(clockAt('11:20'));
  await tap(page, 'Válido');
  await expect(page.getByRole('heading', { name: '¿Van 26 minutos tarde?' })).toBeInViewport();
  await tap(page, 'No, déjalas');
  await expect(page.getByText('Abres con 107.5 kg cerca de las 11:26')).toBeVisible();
  // Corregir todo regresa las horas del principio.
  for (let i = 0; i < 7; i += 1) await tap(page, 'Corregir lo último que anoté');
  await expect(page.getByText('Primer intento de sentadilla · cerca de las 10:05')).toBeVisible();
  // Lo que se corrige a mano se ve en el plan.
  await page.getByRole('button', { name: '+5 min' }).click();
  await tap(page, 'Cambiar mis intentos o mi horario');
  await expect(page.getByLabel('Empieza a las')).toHaveValue('10:05');
  page.once('dialog', (dialog) => void dialog.accept());
  await tap(page, 'Borrar este plan y empezar otro');
  await expect(page.getByLabel('Empieza a las')).toHaveValue('09:00');
});

test('al guardar: pregunta el estilo, no dice que subió si no subió, y sin espacio no se pierde', async ({ page }) => {
  const [SQUAT, SUMO] = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000004'];
  let answer: 200 | 409 | 500 = 500;
  const uploads: { sets: { exerciseId: string }[] }[] = [];
  await page.route('**/api/exercises', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.fulfill({
      json: {
        exercises: [
          { id: SQUAT, user_id: null, name: 'Sentadilla trasera con barra' },
          { id: '00000000-0000-4000-8000-000000000003', user_id: null, name: 'Peso muerto con barra' },
          { id: SUMO, user_id: null, name: 'Peso muerto sumo con barra' },
        ],
      },
    });
  });
  await page.route('**/api/sessions/*/sync', async (route) => {
    if (answer !== 200) return route.fulfill({ status: answer, json: { error: answer === 409 ? 'exercise_missing' : 'server_error' } });
    const body = route.request().postDataJSON();
    uploads.push(body);
    const id = new URL(route.request().url()).pathname.split('/')[3];
    return route.fulfill({
      json: {
        session: { id, client_id: id, started_at: body.start.startedAt, ended_at: body.status.at, status: 'completed', sets: [], exercises: [] },
      },
    });
  });
  // El teléfono se queda sin espacio solo para el entreno.
  await page.addInitScript(() => {
    const keep = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'h83-entrenos' && sessionStorage.getItem('lleno') !== 'no') throw new DOMException('lleno', 'QuotaExceededError');
      keep.call(this, key, value);
    };
  });
  await open(page, null);
  await page.getByLabel('Sentadilla', { exact: true }).fill('180');
  await page.getByLabel('Peso muerto', { exact: true }).fill('200');
  await tap(page, 'Empezar la competencia');
  for (const _ of ['sentadilla', 'peso muerto']) {
    await tap(page, 'Ya calenté');
    await tap(page, 'Válido');
    await tap(page, 'Al límite');
    await tap(page, 'No hacer más intentos aquí');
  }
  const save = page.getByRole('button', { name: 'Guardar en mi historial' });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Sumo' }).click();
  await tap(page, 'Guardar en mi historial');
  // Mientras guarda no se puede corregir ni borrar.
  await expect(page.getByRole('button', { name: 'Guardando…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Corregir lo último que anoté' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Borrar y empezar de nuevo' })).toBeDisabled();
  await expect(page.getByText('No se pudo todavía.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(save).toBeEnabled();

  // Con espacio y sin servidor: queda guardado, pero no dice que ya está arriba.
  await page.evaluate(() => sessionStorage.setItem('lleno', 'no'));
  await tap(page, 'Guardar en mi historial');
  await expect(page.getByText('Quedó guardado en este teléfono.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver en mi historial' })).toHaveCount(0);
  // Si al subirlo después el servidor no lo acepta, no se queda diciendo que subirá solo.
  answer = 409;
  await page.reload();
  await expect(page.getByText('No se pudo guardar, y no es por tu internet.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Corregir lo último que anoté' })).toBeEnabled();
  answer = 200;
  await tap(page, 'Guardar en mi historial');
  await expect(page.getByText('Ya está en tu historial', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Ver en mi historial' })).toBeVisible();
  expect(uploads.map(({ sets }) => sets.map(({ exerciseId }) => exerciseId))).toEqual([[SQUAT, SUMO]]);
});

test('si el programa llega cuando vuelve la red, las marcas se ven', async ({ page }) => {
  let on = false;
  await page.route('**/api/programs', (route) =>
    on ? route.fulfill({ json: { active: PROGRAM, catalog: [], previous: [] } }) : route.abort('failed'),
  );
  await page.goto('/entreno/competencia');
  await expect(page.getByLabel('Sentadilla', { exact: true })).toHaveValue('');
  on = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByLabel('Sentadilla', { exact: true })).toHaveValue('180');
  await expect(page.getByRole('button', { name: /intento de/ })).toHaveCount(9);
});

test('si ya puso la fecha cuando llega el programa, también; y vaciar las marcas se respeta', async ({ page }) => {
  let on = false;
  await page.route('**/api/programs', (route) =>
    on ? route.fulfill({ json: { active: PROGRAM, catalog: [], previous: [] } }) : route.abort('failed'),
  );
  await page.goto('/entreno/competencia');
  await page.getByLabel('¿Qué día compites?').fill(day(5));
  on = true;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByLabel('Sentadilla', { exact: true })).toHaveValue('180');
  await expect(page.getByText('Faltan 5 días.')).toBeVisible();
  for (const lift of ['Sentadilla', 'Banca', 'Peso muerto']) await page.getByLabel(lift, { exact: true }).fill('');
  await expect(page.getByRole('button', { name: /intento de/ })).toHaveCount(0);
});

test('con pesos ligeros, bajar la apertura no se salta la última serie', async ({ page }) => {
  await open(page, null);
  await page.getByLabel('Sentadilla', { exact: true }).fill('70');
  await tap(page, 'Empezar la competencia');
  for (const kg of ['Barra sola × 8', '25 kg × 5', '30 kg × 3', '40 kg × 2', '50 kg × 1']) {
    await page.getByRole('button', { name: kg }).click();
  }
  await tap(page, /cambiar tu apertura/);
  await tap(page, 'El calentamiento va pesado: abrir con 60 kg');
  await expect(page.getByRole('heading', { name: 'Calienta' })).toBeVisible();
  await expect(page.getByRole('button', { name: '55 kg × 1' })).toHaveAttribute('aria-pressed', 'false');
  // Ya terminado, cambiarla no regresa al calentamiento.
  await tap(page, 'Ya calenté');
  await tap(page, /cambiar tu apertura|Cambia tu apertura/);
  await page.getByRole('button', { name: 'Subir 2.5 kg' }).click();
  await expect(page.getByRole('heading', { name: '62.5 kg' })).toBeVisible();
});
