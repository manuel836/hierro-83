/** «Hoy comí fuera», con la API simulada: decir qué comió y ver cómo se acomoda lo que falta. */
import { expect, test, type Page } from '@playwright/test';
import foodsUsda from '../data/foods-usda.json';
import { toAnswers } from '../lib/nutriplan/draft';
import { buildNutriPlan, startState } from '../lib/nutriplan/plan';
import type { NutriAnswers } from '../lib/nutriplan/types';
import { menuKey, stableId } from '../lib/nutrition/stable-id';

test.use({ serviceWorkers: 'block', viewport: { width: 320, height: 640 }, timezoneId: 'America/Mexico_City', locale: 'es-MX' });

const TODAY = '2026-12-28';
const DRAFT = {
  goal: 'lose', sex: 'male', ageText: '32', heightText: '176', weightText: '90', trainingDays: 4, trainingMinutes: 60,
  trainTime: 'evening', meals: 4, method: 'mexican',
  // Fijo, para que lo que cabe en el día no dependa de cómo se estime el gasto.
  knownText: '3040',
};
const LIBRARY = foodsUsda.map((f) => ({ ...f, id: `id-${f.slug}`, user_id: null, source: 'usda', barcode: null, brand: null }));

interface Log {
  id: string; clientId: string; meal: string; foodName: string; servingG: number; servings: number; logDate: string;
  kcal: number; proteinG: number; carbsG: number; fatG: number;
}
type Sent = { url: string; body: Record<string, any> };

async function open(page: Page, { over = {}, hour = '15:30', day = '' }: { over?: Partial<NutriAnswers>; hour?: string; day?: string } = {}) {
  const answers = { ...toAnswers(DRAFT as Parameters<typeof toAnswers>[0])!, ...over };
  const built = buildNutriPlan(answers, { today: TODAY });
  const plan = {
    id: 'plan', startedOn: TODAY, updatedAt: `${TODAY}T00:00:00Z`, answers, state: startState(built, TODAY), targets: built.targets,
  };
  /** `lost`: guarda, pero su respuesta no llega al teléfono; `deaf`: tampoco se puede leer el diario. */
  const server = { works: true, lost: false, deaf: false, answer: [] as object[], logs: [] as Log[], sent: [] as Sent[] };
  const add = (clientId: string, logDate: string, meal: string, food: (typeof LIBRARY)[number], servings: number) => {
    if (server.logs.some((l) => l.clientId === clientId)) return;
    const by = (n: number) => Math.round(n * servings * 100) / 100;
    server.logs.push({
      id: clientId, clientId, logDate, meal, foodName: food.name, servingG: food.serving_g, servings,
      kcal: by(food.kcal), proteinG: by(food.protein_g), carbsG: by(food.carbs_g), fatG: by(food.fat_g),
    });
  };
  await page.route(/\/api\//, async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname;
    const method = request.method();
    if (!server.works) return route.abort();
    if (method === 'GET') {
      if (url === '/api/nutrition/plan') return route.fulfill({ json: { plan } });
      if (url === '/api/foods') return route.fulfill({ json: { foods: LIBRARY } });
      if (url === '/api/ai') return route.fulfill({ json: { available: true, allowed: true } });
      const date = /^\/api\/nutrition\/(\d{4}-\d\d-\d\d)$/.exec(url)?.[1];
      if (date && server.deaf) return route.abort();
      if (date) return route.fulfill({ json: { logs: server.logs.filter((l) => l.logDate === date), dayType: 'default' } });
      return route.fulfill({ json: {} });
    }
    const body = request.postDataJSON() as Record<string, any>;
    server.sent.push({ url, body });
    if (url === '/api/ai/food') return route.fulfill({ json: { items: server.answer, left: 20 } });
    if (url === '/api/nutrition/plan/log') {
      for (const [i, { slug, grams }] of (body.items as { slug: string; grams: number }[]).entries()) {
        const food = LIBRARY.find((f) => f.slug === slug)!;
        add(await stableId(body.requestId, menuKey(i, slug)), body.date, body.meal, food, Math.round(grams) / 100);
      }
    } else if (url === '/api/nutrition/logs') {
      for (const [i, item] of (body.items as { foodId: string; servings: number }[]).entries()) {
        add(await stableId(body.requestId, String(i)), body.logDate, body.meal, LIBRARY.find((f) => f.id === item.foodId)!, item.servings);
      }
    } else if (url === '/api/nutrition/log') {
      add(body.clientId, body.logDate, body.meal, LIBRARY.find((f) => f.id === body.foodId)!, body.servings);
    }
    return server.lost ? route.abort() : route.fulfill({ status: 201, json: {} });
  });
  await page.clock.setFixedTime(new Date(`${TODAY}T${hour}:00-06:00`));
  await page.goto(`/nutricion/menu${day ? `?fecha=${day}` : ''}`);
  await expect(page.getByRole('region', { name: 'Cena' })).toBeVisible();
  return { server, add: (meal: string, slug: string, servings: number, logDate = TODAY) =>
    add(`${meal}-${slug}`, logDate, meal, LIBRARY.find((f) => f.slug === slug)!, servings) };
}

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const toggle = (page: Page, name: string) => card(page, name).locator('h2 button');
const kcal = async (page: Page, name: string) =>
  Number((await toggle(page, name).innerText()).match(/([\d,]+) kcal/)?.[1].replace(',', ''));
const total = async (page: Page) =>
  Number((await card(page, 'Resumen del día').locator('dd').first().innerText()).match(/^[\d,]+/)![0].replace(',', ''));
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Comí otra cosa' });
/** Abre la hoja de esa comida, plegada o no. */
async function ask(page: Page, name: string) {
  const button = card(page, name).getByRole('button', { name: 'Comí fuera u otra cosa' });
  if (!(await button.isVisible())) await toggle(page, name).click();
  await button.click();
  await expect(sheet(page)).toBeVisible();
}

const NOTE = 'Acomodé lo que falta';
const pick = async (page: Page, option: RegExp, size?: string) => {
  await sheet(page).getByRole('tab', { name: 'Más o menos' }).click();
  await sheet(page).getByRole('button', { name: option }).click();
  if (size) await sheet(page).getByRole('button', { name: size, exact: true }).click();
};

test('más o menos: la cena baja, el diario lo tiene y al volver sigue igual', async ({ page }) => {
  const { server } = await open(page);
  const before = { snack: await kcal(page, 'Antes de entrenar'), dinner: await kcal(page, 'Cena'), total: await total(page) };
  await ask(page, 'Comida');
  await expect(sheet(page).getByText('Comida, en lugar de «Burrito de pechuga de pavo».')).toBeVisible();
  await pick(page, /^Tacos y refresco/, 'Mucho');
  await expect(sheet(page).getByText('6 tacos de carne, 1 refresco · unas 1,250 kcal')).toBeVisible();
  expect(await fits(page)).toBe(true);
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(sheet(page)).toBeHidden();

  // Lo que comió, lo que cambió y por qué.
  await expect(toggle(page, 'Comida')).toContainText(/Fue otra cosa\s*Taco de carne\s· Refresco de cola/);
  expect(await kcal(page, 'Comida')).toBe(1249);
  await expect(page.getByRole('heading', { name: NOTE })).toBeFocused();
  const dinner = await kcal(page, 'Cena');
  expect(dinner).toBeLessThan(before.dinner);
  expect(dinner).toBeGreaterThan(before.dinner * 0.65);
  expect(await kcal(page, 'Antes de entrenar')).toBeLessThan(before.snack);
  const near = (n: number) => (Math.round(n / 10) * 10).toLocaleString('en-US');
  await expect(card(page, NOTE)).toContainText(`Cena: ${near(dinner)} kcal (eran ${near(before.dinner)})`);
  await expect(card(page, NOTE)).toContainText('Cuento lo del menú en: desayuno. Si fue distinto, dilo en su tarjeta.');
  await expect(card(page, NOTE)).toContainText('Mañana sigue tu menú normal.');
  await expect(toggle(page, 'Cena')).toContainText('Acomodada');
  await expect(toggle(page, 'Desayuno')).not.toContainText('Acomodada');
  const after = await total(page);
  expect(Math.abs(after - (before.total - 730 + 1249 - (before.dinner - dinner) - (before.snack - (await kcal(page, 'Antes de entrenar')))))).toBeLessThan(4);
  expect(await fits(page)).toBe(true);
  expect(server.logs.map((l) => [l.meal, l.foodName, l.servings])).toEqual([
    ['comida', 'Taco de carne (pastor, bistec, suadero)', 4.5],
    ['comida', 'Refresco de cola', 3.7],
  ]);

  // Al volver a abrir sale lo mismo, leído del diario.
  await page.reload();
  await expect(toggle(page, 'Comida')).toContainText('Taco de carne · Refresco de cola');
  expect(await kcal(page, 'Cena')).toBe(dinner);
  expect(await total(page)).toBe(after);

  // La cena acomodada se registra con sus cantidades nuevas.
  await toggle(page, 'Cena').click();
  await card(page, 'Cena').getByRole('button', { name: 'Registrar' }).click();
  await expect(card(page, 'Cena').getByText('Registrado en Cena')).toBeVisible();
  const eaten = server.logs.filter((l) => l.meal === 'cena').reduce((sum, l) => sum + l.kcal, 0);
  // El diario guarda centésimas de 100 g: una cucharadita de aceite se redondea.
  expect(Math.abs(eaten - dinner)).toBeLessThan(10);
  expect(await kcal(page, 'Cena')).toBe(dinner);
});

test('con sus palabras; lo que no se encontró, en el buscador', async ({ page }) => {
  const { server } = await open(page);
  server.answer = [
    { said: '3 quesadillas', foodId: 'id-quesadilla-verdura', portion: 0, amount: 3 },
    { said: 'un mazapán', foodId: null },
  ];
  await ask(page, 'Comida');
  await expect(sheet(page).getByText('Cuenta también la bebida, las salsas y lo que picaste.')).toBeVisible();
  await sheet(page).getByRole('textbox', { name: 'O escribe qué comiste' }).fill('3 quesadillas y un mazapán');
  await sheet(page).getByRole('button', { name: 'Entender' }).click();
  await expect(sheet(page).getByText('No encontré «un mazapán».')).toBeVisible();
  expect(await fits(page)).toBe(true);

  // Va al buscador con el texto puesto; elige algo parecido y regresa a lo suyo.
  await sheet(page).getByRole('button', { name: 'Buscar', exact: true }).click();
  const search = sheet(page).getByRole('searchbox');
  await expect(search).toHaveValue('un mazapán');
  await search.fill('chocolate con leche');
  await sheet(page).getByRole('button', { name: /^Chocolate con leche/ }).click();
  await page.getByRole('dialog', { name: /Chocolate con leche/ }).getByRole('button', { name: /^Añadir/ }).click();
  await expect(sheet(page).getByRole('heading', { name: 'Ya está en tu diario' })).toBeVisible();
  await expect(card(page, 'Ya está en tu diario')).toContainText('Chocolate con leche');
  await sheet(page).getByRole('tab', { name: 'Escribir' }).click();
  await sheet(page).getByRole('button', { name: 'Guardar 1 alimento' }).click();
  await expect(sheet(page)).toBeHidden();

  await expect(toggle(page, 'Comida')).toContainText('Chocolate con leche · Quesadilla de champiñones');
  expect(server.logs.map((l) => l.meal)).toEqual(['comida', 'comida']);
  expect(await kcal(page, 'Comida')).toBe(Math.round(server.logs.reduce((sum, l) => sum + l.kcal, 0)));
});

test('si ya estaba en el diario basta un toque, y el desayuno también cuenta', async ({ page }) => {
  const { server, add } = await open(page);
  add('desayuno', 'pan-dulce', 1.4);
  add('desayuno', 'cafe-leche', 2.48);
  add('comida', 'pizza-queso-restaurante', 4.76);
  await page.reload();
  // Lo ya anotado no queda abierto: se abre lo que sigue.
  await expect(card(page, 'Antes de entrenar').getByRole('button', { name: 'Registrar' })).toBeVisible();
  const dinner = await kcal(page, 'Cena');
  await expect(card(page, 'Comida').getByText('Ya anotaste en Comida: Pizza de queso.')).toBeVisible();
  await card(page, 'Comida').getByRole('button', { name: 'Eso fue lo que comí' }).click();
  await expect(page.getByRole('heading', { name: NOTE })).toBeFocused();
  await expect(toggle(page, 'Comida')).toContainText('Pizza de queso');
  await expect(toggle(page, 'Desayuno')).toContainText(/Fue otra cosa\s*Pan dulce\s· Café con leche/);
  await expect(card(page, NOTE)).not.toContainText('Cuento lo del menú');
  expect(await kcal(page, 'Cena')).toBeLessThan(dinner);
  expect(server.sent).toEqual([]);

  // Corregido en el diario, aquí se nota; y borrado, vuelve el menú.
  server.logs.find((l) => l.meal === 'comida')!.kcal = 300;
  await page.reload();
  expect(await kcal(page, 'Comida')).toBe(300);
  server.logs = [];
  await page.reload();
  await expect(toggle(page, 'Comida')).toContainText('Burrito');
  expect(await kcal(page, 'Cena')).toBe(dinner);
});

test('agregar a lo que ya estaba: «Eso fue todo»', async ({ page }) => {
  const { add } = await open(page);
  add('comida', 'refresco-cola', 3.7);
  await page.reload();
  await toggle(page, 'Comida').click();
  await card(page, 'Comida').getByRole('button', { name: 'Comí algo más' }).click();
  await expect(card(page, 'Ya está en tu diario')).toContainText('Refresco de cola');
  // Con algo anotado no se puede decir que no comió nada.
  await sheet(page).getByRole('tab', { name: 'Más o menos' }).click();
  await expect(sheet(page).getByRole('button', { name: /No comí nada/ })).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Eso fue todo' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(toggle(page, 'Comida')).toContainText('Refresco de cola');
});

test('no comió nada: lo que falta sube; y se puede arrepentir', async ({ page }) => {
  const { server } = await open(page);
  const usual = { dinner: await kcal(page, 'Cena'), total: await total(page) };
  await ask(page, 'Comida');
  await pick(page, /^No comí nada/);
  await sheet(page).getByRole('button', { name: 'Listo' }).click();
  await expect(toggle(page, 'Comida')).toContainText('No comiste nada');
  await expect(toggle(page, 'Comida')).not.toContainText('kcal');
  expect(await kcal(page, 'Cena')).toBeGreaterThan(usual.dinner);
  await expect(card(page, NOTE)).toContainText('Si te da hambre, sírvete más.');
  // Un solo aviso: el de «no cuadra con tus alimentos» no viene al caso.
  await expect(page.getByText(/Con los alimentos que dejaste/)).toHaveCount(0);
  expect(server.sent).toEqual([]);
  await page.reload();
  await expect(toggle(page, 'Comida')).toContainText('No comiste nada');

  await toggle(page, 'Comida').click();
  await card(page, 'Comida').getByRole('button', { name: 'Volver al menú' }).click();
  await expect(page.getByRole('heading', { name: NOTE })).toHaveCount(0);
  expect(await kcal(page, 'Cena')).toBe(usual.dinner);
  expect(await total(page)).toBe(usual.total);
  await page.getByRole('status').getByRole('button', { name: 'Deshacer' }).click();
  await expect(toggle(page, 'Comida')).toContainText('No comiste nada');
});

test('«No comí nada» toma en cuenta lo que ya anotó antes en el diario', async ({ page }) => {
  const { add } = await open(page);
  add('comida', 'pizza-queso-restaurante', 3.57);
  await page.reload();
  await ask(page, 'Antes de entrenar');
  await pick(page, /^No comí nada/);
  await sheet(page).getByRole('button', { name: 'Listo' }).click();
  await expect(toggle(page, 'Comida')).toContainText('Pizza de queso');
  await expect(card(page, NOTE)).toContainText('Cuento lo del menú en: desayuno.');
});

test('por porciones no sale ni una caloría, ni antes ni después', async ({ page }) => {
  await open(page, { over: { tracking: 'portions' } });
  await ask(page, 'Comida');
  await pick(page, /^Pizza y refresco/, 'Mucho');
  await expect(sheet(page).getByText('5 rebanadas de pizza, 1 refresco', { exact: true })).toBeVisible();
  await expect(sheet(page)).not.toContainText(/kcal|calor/i);
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(card(page, NOTE)).toContainText('Cena: un poco menos');
  await expect(card(page, NOTE)).toContainText('No lo compenses mañana: un día no cambia tu semana.');
  await toggle(page, 'Comida').click();
  await card(page, NOTE).getByText('¿Por qué así?').click();
  await expect(card(page, NOTE)).toContainText('Por qué no compensar mañana');
  await expect(page.locator('main')).not.toContainText(/kcal|calorías/i);
  expect(await fits(page)).toBe(true);
});

test('con calma por salud, lo que falta no se mueve', async ({ page }) => {
  await open(page, { over: { gentle: true } });
  const dinner = await kcal(page, 'Cena');
  await ask(page, 'Comida');
  await pick(page, /^Fiesta o bufet/, 'Mucho');
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(card(page, 'Lo que falta sigue igual')).toContainText('Tu plan va con calma: no recorto ni aumento nada.');
  expect(await kcal(page, 'Cena')).toBe(dinner);
});

test('sin señal no se pierde nada, y reintentar no lo anota dos veces', async ({ page }) => {
  const { server } = await open(page);
  await ask(page, 'Comida');
  await pick(page, /^Hamburguesa/);
  const save = sheet(page).getByRole('button', { name: 'Anotar' });
  const failed = sheet(page).getByRole('alert');
  server.works = false;
  await save.click();
  await expect(failed).toHaveText('No se pudo guardar. Revisa tu conexión e inténtalo otra vez.');
  await expect(toggle(page, 'Comida')).toContainText('Burrito');
  expect(server.logs).toHaveLength(0);
  // Esta vez sí llegó, pero su respuesta se perdió: lo encuentra en el diario.
  Object.assign(server, { works: true, lost: true });
  await save.click();
  await expect(sheet(page)).toBeHidden();
  expect(server.logs).toHaveLength(3);
  expect(server.sent).toHaveLength(1);
  await expect(page.getByRole('heading', { name: NOTE })).toBeFocused();
});

test('si lo de antes sí se guardó, no anota otra cosa encima', async ({ page }) => {
  const { server } = await open(page);
  await ask(page, 'Comida');
  await pick(page, /^Tacos y refresco/);
  const save = sheet(page).getByRole('button', { name: 'Anotar' });
  // Guarda, pero ni la respuesta ni el diario llegan al teléfono.
  Object.assign(server, { lost: true, deaf: true });
  await save.click();
  await expect(sheet(page).getByRole('alert')).toBeVisible();
  expect(server.logs).toHaveLength(2);

  // Cierra sin querer y vuelve: lo elegido sigue ahí. Ahora dice que fueron más.
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  Object.assign(server, { lost: false, deaf: false });
  await card(page, 'Comida').getByRole('button', { name: 'Comí fuera u otra cosa' }).click();
  await sheet(page).getByRole('button', { name: 'Mucho', exact: true }).click();
  await save.click();
  await expect(sheet(page).getByText('Lo que mandaste hace un momento sí se guardó. Si falta algo, agrégalo.')).toBeVisible();
  await expect(card(page, 'Ya está en tu diario')).toContainText(/Taco de carne.*300 g/);
  await expect(page.getByRole('heading', { name: 'Ya está en tu diario' })).toBeFocused();
  expect(server.logs).toHaveLength(2);
  await sheet(page).getByRole('button', { name: 'Eso fue todo' }).click();
  expect(await kcal(page, 'Comida')).toBe(884);
});

test('lo escrito no se pierde al cerrar la hoja', async ({ page }) => {
  await open(page);
  await ask(page, 'Comida');
  const text = sheet(page).getByRole('textbox', { name: 'O escribe qué comiste' });
  await text.fill('dos tortas y un agua de jamaica');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await card(page, 'Comida').getByRole('button', { name: 'Comí fuera u otra cosa' }).click();
  await expect(text).toHaveValue('dos tortas y un agua de jamaica');
});

test('entre colaciones, lo dicho es de esa y no de la de antes', async ({ page }) => {
  await open(page, { over: { meals: 6, trainTime: 'varies' } });
  const before = await kcal(page, 'Comida');
  await ask(page, 'Media tarde');
  await pick(page, /^Pastel/);
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(toggle(page, 'Media tarde')).toContainText(/Fue otra cosa\s*Pastel de chocolate/);
  await expect(toggle(page, 'Media mañana')).not.toContainText('Fue otra cosa');
  expect(await kcal(page, 'Comida')).toBe(before);
  await page.reload();
  await expect(toggle(page, 'Media tarde')).toContainText('Pastel de chocolate');
  // La otra colación no se adjudica lo de esta.
  await toggle(page, 'Media mañana').click();
  await expect(card(page, 'Media mañana')).not.toContainText('Ya anotaste');
});

test('de noche, la comida que ya pasó no se acomoda', async ({ page }) => {
  await open(page, { hour: '20:30' });
  const usual = { lunch: await kcal(page, 'Comida'), dinner: await kcal(page, 'Cena') };
  await ask(page, 'Desayuno');
  await pick(page, /^Tacos y refresco/, 'Mucho');
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(card(page, NOTE)).toContainText('Cuento lo del menú en: comida. Si fue distinto, dilo en su tarjeta.');
  expect(await kcal(page, 'Comida')).toBe(usual.lunch);
  await expect(toggle(page, 'Comida')).not.toContainText('Acomodada');
  expect(await kcal(page, 'Cena')).toBeLessThan(usual.dinner);
});

test('volver a decir algo que se borró en el diario sí lo anota', async ({ page }) => {
  const { server } = await open(page);
  await ask(page, 'Comida');
  await pick(page, /^Tacos y refresco/);
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(sheet(page)).toBeHidden();
  // Borra los tacos allá y deja el refresco: el servidor recuerda los envíos borrados.
  const sent = new Set(server.logs.map((l) => l.clientId));
  server.logs = server.logs.filter((l) => l.foodName === 'Refresco de cola');
  await page.reload();
  await expect(toggle(page, 'Comida')).toContainText('Refresco de cola');
  await toggle(page, 'Comida').click();
  await card(page, 'Comida').getByRole('button', { name: 'Volver al menú' }).click();
  await expect(toggle(page, 'Comida')).toBeFocused();
  await card(page, 'Comida').getByRole('button', { name: 'Comí algo más' }).click();
  await pick(page, /^Tacos y refresco/);
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(sheet(page)).toBeHidden();
  const tacos = server.logs.find((l) => l.foodName.startsWith('Taco'))!;
  expect(sent.has(tacos.clientId)).toBe(false);
  await expect(toggle(page, 'Comida')).toContainText('1 más');
});

test('ayer solo queda dicho; mañana todavía no se puede', async ({ page }) => {
  await open(page, { day: '2026-12-27' });
  const dinner = await kcal(page, 'Cena');
  await ask(page, 'Comida');
  await pick(page, /^Fiesta o bufet/, 'Mucho');
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(page.getByRole('status').getByText('Quedó en tu diario.')).toBeVisible();
  await expect(toggle(page, 'Comida')).toContainText('Carnitas de cerdo');
  expect(await kcal(page, 'Cena')).toBe(dinner);
  await expect(page.getByRole('heading', { name: NOTE })).toHaveCount(0);

  await page.getByRole('button', { name: 'Día siguiente' }).click();
  await expect(page.getByRole('button', { name: 'Hoy' })).toBeVisible();
  await page.getByRole('button', { name: 'Día siguiente' }).click();
  await expect(card(page, 'Desayuno').getByRole('button', { name: 'Registrar' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comí fuera u otra cosa' })).toHaveCount(0);
});

test('al escribir, lo que suele anotar se ofrece solo si no dijo cuánto', async ({ page }) => {
  const { server } = await open(page);
  const rice = LIBRARY[0];
  await page.route('**/api/foods', (route) => route.fulfill({ json: { foods: LIBRARY, usual: { [rice.id]: 3 }, recentIds: [rice.id] } }));
  const said = { said: 'eso', foodId: rice.id, portion: null, amount: 100, grams: 100 };
  server.answer = [{ ...said, guessed: false }];
  await ask(page, 'Comida');
  await sheet(page).getByLabel('O escribe qué comiste').fill('eso mismo');
  await sheet(page).getByRole('button', { name: 'Entender' }).click();
  const offer = sheet(page).getByRole('button', { name: /^Sueles anotar/ });
  await expect(sheet(page).getByRole('heading', { name: 'Esto entendí' })).toBeVisible();
  await expect(offer).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Cambiar lo que escribí' }).click();
  server.answer = [{ ...said, guessed: true }];
  await sheet(page).getByRole('button', { name: 'Entender' }).click();
  await expect(offer).toBeVisible();
});
