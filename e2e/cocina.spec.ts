/** Cocina de la semana, con la API simulada: planearla, cocinar con los pasos y lo que sigue entre semana. */
import { expect, test, type Page } from '@playwright/test';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildNutriPlan } from '../lib/nutriplan/plan';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const FRIDAY = '2026-12-25';
const SUNDAY = '2026-12-27';
const DRAFT = {
  goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '88', trainingDays: 4, trainingMinutes: 60,
  trainTime: 'evening', meals: 4, method: 'mexican', cooking: 'cook',
  // Fijo, para que el menú no dependa de cómo se estime el gasto.
  knownText: '3020',
};

const clock = (page: Page, day: string, hour = '10:00') => page.clock.setFixedTime(new Date(`${day}T${hour}:00-06:00`));

/** Contesta el plan; `works` en falso, el servidor no contesta. */
async function kitchen(page: Page, day: string, over: object | null = {}) {
  const answers = over && toAnswers({ ...DRAFT, ...over } as Parameters<typeof toAnswers>[0])!;
  const plan = answers && {
    id: 'plan', startedOn: '2026-12-01', updatedAt: '2026-12-01T00:00:00Z', answers, state: {},
    targets: buildNutriPlan(answers, { today: FRIDAY }).targets,
  };
  const server = { works: true };
  await page.route(/\/api\//, (route) => {
    const { pathname } = new URL(route.request().url());
    if (!server.works) return route.abort();
    if (pathname === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
    if (pathname === '/api/market') return route.fulfill({ json: { prefs: { city: null, stores: ['walmart'], maxStores: 1 }, prices: [] } });
    // El diario de un día en que ya entrenó.
    if (/^\/api\/nutrition\/\d/.test(pathname)) return route.fulfill({ json: { logs: [], dayType: 'training' } });
    return route.fulfill({ json: {} });
  });
  await clock(page, day);
  await page.goto('/nutricion/cocina');
  return server;
}
const card = (page: Page, name: string | RegExp) => page.getByRole('region', { name, exact: true });
const total = async (page: Page) => (await card(page, 'Resumen').locator('p').first().innerText()).trim();
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('planear: el próximo domingo, con lo que tiene su cocina', async ({ page }) => {
  await kitchen(page, FRIDAY);
  await expect(page.getByText('Cocinas el domingo 27')).toBeVisible();
  await expect(page.getByText('para comer hasta el sábado 2')).toBeVisible();
  await expect(card(page, 'Remojo')).toContainText(/Sábado 26 en la noche.*de frijol negro/);
  expect(await fits(page)).toBe(true);

  // Con olla exprés tarda menos, y se acuerda.
  const before = await total(page);
  await page.getByRole('switch', { name: 'Tengo olla exprés' }).click();
  await expect.poll(() => total(page)).not.toBe(before);
  const faster = await total(page);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Tengo olla exprés' })).toBeChecked();
  expect(await total(page)).toBe(faster);

  // Cada cosa dice cómo, y cada recipiente qué lleva.
  await page.getByText('Frijoles negros de la olla').first().click();
  await expect(page.getByText(/35 minutos desde que silbe la olla/)).toBeVisible();
  await page.getByText('Qué lleva cada recipiente').click();
  await expect(card(page, 'Lunes 28')).toContainText('Refri');
  await expect(card(page, 'Jueves 31')).toContainText('Congelador');
  expect(await fits(page)).toBe(true);

  // La lista del súper, desde el mismo día.
  await page.getByRole('link', { name: 'Ver la lista del súper' }).click();
  await expect(page.getByText('Del dom 27 de dic al sáb 2 de ene')).toBeVisible();
  await page.getByRole('link', { name: 'Cocina de la semana' }).click();

  // De hoy al domingo que sigue: antes no se puede.
  await page.getByRole('button', { name: 'Cocinar antes' }).click();
  await page.getByRole('button', { name: 'Cocinar antes' }).click();
  await expect(page.getByText('Cocinas hoy')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cocinar antes' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Empezar a cocinar' })).toBeVisible();
});

test('cocinar menos cosas cambia el menú, y se deshace', async ({ page }) => {
  await kitchen(page, FRIDAY);
  const fewer = page.getByRole('region', { name: /^Cocina \d cosas? menos$/ });
  await expect(fewer).toBeVisible();
  const things = async () => Number((await card(page, 'Resumen').getByText(/cosas que cocer/).innerText()).split(' ')[0]);
  const [first, gone] = [await things(), Number((await fewer.getByRole('heading').innerText()).split(' ')[1])];
  const [, from, to] = (await fewer.getByRole('listitem').first().innerText()).match(/\n(.+) por (.+)$/)!;
  await fewer.getByRole('button', { name: 'Cambiar mi menú' }).click();
  await expect(page.getByText('Listo: ya cambió tu menú.')).toBeVisible();
  await expect(fewer).toHaveCount(0);
  expect(await things()).toBe(first - gone);
  const steps = card(page, 'En este orden');
  await expect(steps.getByText(from, { exact: true })).toHaveCount(0);
  await expect(steps.getByText(to, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(fewer).toBeVisible();
  expect(await things()).toBe(first);

  // Dos cambios seguidos se deshacen juntos: con horno propone unos, y sin él, otro más.
  const oven = page.getByRole('switch', { name: 'Tengo horno' });
  await oven.click();
  await fewer.getByRole('button', { name: 'Cambiar mi menú' }).click();
  await expect(fewer).toHaveCount(0);
  await oven.click();
  await fewer.getByRole('button', { name: 'Cambiar mi menú' }).click();
  await expect(fewer).toHaveCount(0);
  expect(await things()).toBeLessThan(first - gone);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(fewer).toBeVisible();
  expect(await things()).toBe(first);
});

test('cocinar: a qué hora sale cada olla, y lo empezado no cambia aunque cambie el menú', async ({ page }) => {
  const server = await kitchen(page, SUNDAY);
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  await expect(card(page, 'Remojo')).toContainText('¿Ya lo remojaste?');
  const beans = page.getByRole('checkbox', { name: /^Frijoles negros de la olla.*Tira el agua/ });
  await beans.click();
  // 4 minutos para ponerlos y 90 en la lumbre, desde que se marcó.
  const cooking = page.getByRole('checkbox', { name: /^Frijoles negros de la olla Sale a las 11:30/ });
  await expect(cooking).toBeChecked();
  await expect(card(page, 'Remojo')).toHaveCount(0);
  await expect(page.getByText(/^Llevas 1 de \d+\./)).toBeVisible();
  await page.getByRole('checkbox', { name: /^Cena Refri/ }).first().click();
  expect(await fits(page)).toBe(true);

  // Sin señal, en otro momento y con otro menú: sigue igual.
  server.works = false;
  await page.evaluate(() => Object.keys(localStorage).forEach((key) => /^(hierro83-menu|h83-copia)/.test(key) && localStorage.removeItem(key)));
  await clock(page, SUNDAY, '12:00');
  await page.reload();
  await expect(cooking).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /^Cena Refri/ }).first()).toBeChecked();
  // Marcado por error, se desmarca.
  await cooking.click();
  await expect(beans).not.toBeChecked();
  // Y todo se puede volver a planear.
  server.works = true;
  await page.reload();
  await page.getByRole('button', { name: 'Volver a planearla' }).click();
  await expect(page.getByRole('button', { name: 'Empezar a cocinar' })).toBeVisible();
});

test('entre semana: qué pasar al refri, el repaso, y planear la siguiente', async ({ page }) => {
  await kitchen(page, SUNDAY);
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  await clock(page, '2026-12-30');
  await page.reload();
  await expect(page.getByText('Cocinaste el domingo 27')).toBeVisible();
  await expect(card(page, 'Repaso')).toContainText(/Hoy toca un repaso.*Papa cocida/);
  await card(page, 'Repaso').getByRole('checkbox').click();
  await expect(card(page, 'Repaso')).toContainText('Sale a las 10:32');
  await expect(card(page, 'Jueves 31')).toContainText(/Esta noche pasa al refri: .*comida/);
  await expect(card(page, 'Martes 29')).toHaveCount(0);
  expect(await fits(page)).toBe(true);

  await page.getByRole('button', { name: 'Planear la siguiente' }).click();
  await expect(page.getByText('Cocinas el domingo 3')).toBeVisible();
  // La de esta semana sigue ahí.
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Cocinar antes' }).click();
  await expect(page.getByText('Cocinaste el domingo 27')).toBeVisible();
  // Y al otro domingo ya no.
  await clock(page, '2027-01-03');
  await page.reload();
  await expect(page.getByText('Cocinas hoy')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Empezar a cocinar' })).toBeVisible();
});

test('de noche se sigue cocinando, y un repaso que se pasó sigue pendiente', async ({ page }) => {
  await kitchen(page, SUNDAY);
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  await clock(page, '2026-12-28', '00:10');
  await page.reload();
  await expect(card(page, 'Cuece en este orden')).toBeVisible();
  await clock(page, '2026-12-28', '08:00');
  await page.reload();
  await expect(card(page, 'Lo que tienes listo')).toBeVisible();
  await expect(card(page, 'Cuece en este orden')).toHaveCount(0);

  await clock(page, '2026-12-31', '08:00');
  await page.reload();
  await expect(card(page, 'Repaso')).toContainText('Te falta el repaso del miércoles');
  await card(page, 'Repaso').getByRole('checkbox').click();
  await expect(card(page, 'Repaso')).toHaveCount(0);
});

test('si cocinó en sábado, la siguiente es el otro sábado; y avisa si se enciman', async ({ page }) => {
  await kitchen(page, '2026-12-26');
  await page.getByRole('button', { name: 'Cocinar antes' }).click();
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  await clock(page, SUNDAY);
  await page.reload();
  await page.getByRole('button', { name: 'Planear la siguiente' }).click();
  await expect(page.getByText('Cocinas el sábado 2')).toBeVisible();
  const stocked = page.getByText('Ya tienes comida hecha hasta el viernes 1.', { exact: false });
  await expect(stocked).toHaveCount(0);
  await page.getByRole('button', { name: 'Cocinar antes' }).click();
  await expect(page.getByText('Cocinas el viernes 1')).toBeVisible();
  await expect(stocked).toBeVisible();
  await expect(page.getByRole('region', { name: /^Cocina \d/ })).toHaveCount(0);
});

test('el menú de lo ya cocinado no cambia porque ese día entrene', async ({ page }) => {
  await kitchen(page, SUNDAY, { dayPattern: 'training-more' });
  const type = (name: string) => page.getByRole('group', { name: 'Tipo de día' }).getByRole('button', { name });
  await page.goto('/nutricion/menu?fecha=2026-12-30');
  await expect(type('Entreno')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/nutricion/cocina');
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  await page.goto('/nutricion/menu?fecha=2026-12-30');
  await expect(type('Normal')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Es el menú de lo que ya cocinaste.')).toBeVisible();
  // Lo que elija la persona manda, y otra semana sigue como siempre.
  await type('Entreno').click();
  await expect(type('Entreno')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/nutricion/menu?fecha=2027-01-03');
  await expect(type('Entreno')).toHaveAttribute('aria-pressed', 'true');
});

test('el pescado dice cómo se cuece y a qué temperatura desde el primer día', async ({ page }) => {
  await kitchen(page, SUNDAY, { method: 'flexible', diet: 'pescatarian' });
  await page.getByRole('button', { name: 'Empezar a cocinar' }).click();
  await expect(card(page, 'Crudo, en porciones')).toContainText(/Tilapia: En la sartén.*63.°C/);
  await expect(card(page, 'Domingo 27')).toContainText('Al servir: Tilapia');
  expect(await fits(page)).toBe(true);
});

test('por porciones no se ve ni una caloría ni un gramo cocido', async ({ page }) => {
  await kitchen(page, SUNDAY, { tracking: 'portions' });
  await expect(card(page, 'En este orden')).toContainText(/Salen [\d/ ]+ palmas?/);
  await expect(card(page, 'En este orden')).not.toContainText(/Salen [\d.]+ g/);
  await page.getByText('Qué lleva cada recipiente').click();
  await expect(card(page, 'Lunes 28')).toContainText(/palma|puño/);
  await expect(card(page, 'Lunes 28')).not.toContainText(/\d g\b/);
  await expect(page.locator('main')).not.toContainText(/kcal|calor[ií]as/i);
});

test('un menú que no se cuece lo dice, y separa el pescado crudo', async ({ page }) => {
  await kitchen(page, FRIDAY, { method: 'keto', diet: 'pescatarian', cooking: 'none', meals: 3 });
  await expect(page.getByText('Nada que adelantar')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Empezar a cocinar' })).toHaveCount(0);
  expect(await fits(page)).toBe(true);
});

test('sin plan y sin señal', async ({ page }) => {
  const server = await kitchen(page, FRIDAY, null);
  await expect(page.getByRole('link', { name: 'Armar mi plan' })).toBeVisible();
  server.works = false;
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText('No se pudo cargar tu plan. Revisa tu conexión.')).toBeVisible();
  server.works = true;
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('link', { name: 'Armar mi plan' })).toBeVisible();
});

test('en la lista del súper, la foto es la casilla y lo sin precio se puede buscar', async ({ page }) => {
  await kitchen(page, FRIDAY);
  await page.route('**/api/market/prices**', (route) => route.fulfill({ json: { offers: [], late: [] } }));
  await page.goto('/nutricion/super');
  // Nadie publica la pechuga de pavo.
  const box = page.getByRole('checkbox', { name: 'Pechuga de pavo natural en el carrito' });
  await box.click();
  await expect(box).toBeChecked();
  expect(await fits(page)).toBe(true);
  await page.getByRole('button', { name: /^Pechuga de pavo natural/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Pechuga de pavo natural' });
  await expect(sheet.getByText('Nadie publica su precio.', { exact: false })).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'Buscar su precio en internet' })).toHaveAttribute(
    'href',
    `https://www.google.com/search?q=${encodeURIComponent('precio Pechuga de pavo natural Walmart')}`,
  );
  expect(await fits(page)).toBe(true);
});
