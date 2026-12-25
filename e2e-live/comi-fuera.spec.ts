/** «Hoy comí fuera» con el diario de la base: se anota de verdad, se corrige allá y se nota aquí. */
import { expect, test, type Page } from '@playwright/test';
import { newAccount, nutritionPlan } from './cuenta';

const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const toggle = (page: Page, name: string) => card(page, name).locator('h2 button');
const kcal = async (page: Page, name: string) =>
  Number((await toggle(page, name).innerText()).match(/([\d,]+) kcal/)?.[1].replace(',', ''));
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Comí otra cosa' });
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());

test('tacos en lugar del menú: diario, cena, corrección y borrado', async ({ browser }) => {
  const { page, email } = await newAccount(browser);
  await nutritionPlan(page, email);
  await page.goto('/nutricion/menu');
  const dinner = await kcal(page, 'Cena');
  await toggle(page, 'Comida').click();
  await card(page, 'Comida').getByRole('button', { name: 'Comí fuera u otra cosa' }).click();
  await sheet(page).getByRole('tab', { name: 'Más o menos' }).click();
  await sheet(page).getByRole('button', { name: /^Tacos y refresco/ }).click();
  await sheet(page).getByRole('button', { name: 'Mucho' }).click();

  // La respuesta se pierde en el camino: lo encuentra en el diario y no lo anota otra vez.
  await page.route('**/api/nutrition/plan/log', async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await sheet(page).getByRole('button', { name: 'Anotar' }).click();
  await expect(sheet(page)).toBeHidden();
  await expect(toggle(page, 'Comida')).toContainText('Taco de carne · Refresco de cola');
  expect(await kcal(page, 'Comida')).toBe(1249);
  const lighter = await kcal(page, 'Cena');
  expect(lighter).toBeLessThan(dinner);

  const logs = async () => {
    const res = await page.request.get(`/api/nutrition/${day()}`);
    return ((await res.json()) as { logs: { id: string; meal: string; foodName: string; kcal: number }[] }).logs;
  };
  const saved = await logs();
  expect(saved.map((l) => [l.meal, l.foodName, Math.round(l.kcal)]).sort()).toEqual([
    ['comida', 'Refresco de cola', 155],
    ['comida', 'Taco de carne (pastor, bistec, suadero)', 1094],
  ]);
  // Lo de la pantalla era lo mismo que quedó en la base.
  await page.reload();
  expect(await kcal(page, 'Comida')).toBe(1249);
  expect(await kcal(page, 'Cena')).toBe(lighter);

  // Fueron 3 tacos, no 6: se corrige en el diario y la cena vuelve a subir.
  const tacos = saved.find((l) => l.foodName.startsWith('Taco'))!;
  await page.request.patch(`/api/nutrition/log/${tacos.id}`, { data: { servings: 2.25 } });
  await page.reload();
  expect(await kcal(page, 'Comida')).toBe(702);
  expect(await kcal(page, 'Cena')).toBeGreaterThan(lighter);

  // Agrega algo con el buscador, sobre lo que ya estaba.
  await toggle(page, 'Comida').click();
  await card(page, 'Comida').getByRole('button', { name: 'Volver al menú' }).click();
  await card(page, 'Comida').getByRole('button', { name: 'Comí algo más' }).click();
  await sheet(page).getByRole('tab', { name: 'Buscar' }).click();
  await sheet(page).getByRole('searchbox').fill('flan');
  await sheet(page).getByRole('button', { name: /^Flan casero/ }).click();
  await page.getByRole('dialog', { name: /Flan casero/ }).getByRole('button', { name: /^Añadir/ }).click();
  await expect(card(page, 'Ya está en tu diario')).toContainText('Flan casero');
  await sheet(page).getByRole('button', { name: 'Eso fue todo' }).click();
  await expect(toggle(page, 'Comida')).toContainText('1 más');
  expect(await logs()).toHaveLength(3);

  // Mandar otra vez el mismo envío, como en un reintento, no lo repite.
  const again = { date: day(), meal: 'cena', items: [{ slug: 'taco-carne', grams: 150 }], requestId: crypto.randomUUID() };
  for (let i = 0; i < 2; i++) expect((await page.request.post('/api/nutrition/plan/log', { data: again })).status()).toBe(201);
  expect(await logs()).toHaveLength(4);

  // Borrado todo en el diario, vuelve el menú de siempre.
  for (const { id } of await logs()) await page.request.delete(`/api/nutrition/log/${id}`);
  await page.reload();
  await expect(toggle(page, 'Comida')).not.toContainText('Fue otra cosa');
  expect(await kcal(page, 'Cena')).toBe(dinner);

  // Lo dicho en este teléfono se va al cerrar sesión.
  const kept = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('hierro83-menu')).length);
  expect(await kept()).toBeGreaterThan(0);
  await page.goto('/ajustes');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/entrar/);
  expect(await kept()).toBe(0);
});
