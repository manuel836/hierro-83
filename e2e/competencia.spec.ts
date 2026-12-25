/** Día de competencia, con la API simulada: del plan al resultado, con prisas y equivocaciones. */
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 } });

const day = (ahead: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(Date.now() + ahead * 86_400_000);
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
  await page.getByLabel('Pasan antes de ti').fill('5');
  await expect(page.getByRole('row', { name: 'Sentadilla 9:23 10:05' })).toBeVisible();
  await expect(page.getByRole('row', { name: 'Banca 10:38 11:01' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await tap(page, 'Empezar la competencia');
  await expect(page.getByText('145 kg × 1')).toBeVisible();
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
  await expect(page.getByRole('timer')).toContainText('para pedirlo');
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
  await expect(page.getByText(/^De 100 que repitieron el segundo, 54 lo sacaron\./)).toBeVisible();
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
  await expect(page.getByRole('button', { name: 'Empezar la competencia' })).toBeDisabled();
  await page.getByLabel('Banca', { exact: true }).fill('mucho');
  await expect(page.getByText('Escribe solo los kilos, por ejemplo 162.5.')).toBeVisible();
  await page.getByLabel('Banca', { exact: true }).fill('100');
  await expect(page.getByRole('button', { name: /intento de/ })).toHaveCount(3);
  await tap(page, 'Empezar la competencia');
  await tap(page, 'Ya calenté');
  // El calentamiento salió pesado: baja una vez.
  await tap(page, 'El calentamiento salió pesado: abrir con 87.5 kg');
  await expect(page.getByRole('heading', { name: '87.5 kg' })).toBeVisible();
  await expect(page.getByRole('button', { name: /salió pesado/ })).toHaveCount(0);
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
