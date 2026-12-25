/**
 * E2E F02 — registrar una comida y ver macros del día (T6).
 *
 * Flujo real en el navegador contra `next dev`, con la API
 * interceptada (page.route): no hay backend vivo
 * en este entorno, así que los mocks devuelven lo mismo que
 * devolverían las rutas (mismos shapes de T6). Lo que se
 * prueba aquí es el flujo de UI: buscar alimento → añadir
 * con porción → ver totales → corregir la porción y ver los
 * macros recalculados.
 */
import { test, expect } from '@playwright/test';

const CHICKEN_ID = '11111111-1111-4111-8111-111111111111';
const RICE_ID = '22222222-2222-4222-8222-222222222222';

const FOODS = [
  {
    id: CHICKEN_ID,
    user_id: null,
    name: 'Pechuga de pollo cocida',
    source: 'seed',
    serving_g: 100,
    kcal: 156.4,
    protein_g: 31,
    carbs_g: 0,
    fat_g: 3.6,
  },
  {
    id: RICE_ID,
    user_id: null,
    name: 'Arroz blanco cocido',
    source: 'seed',
    serving_g: 100,
    kcal: 124.7,
    protein_g: 2.5,
    carbs_g: 28,
    fat_g: 0.3,
  },
];

const TARGET = { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 };

function macrosFor(foodId: string, servings: number) {
  const food = FOODS.find((f) => f.id === foodId)!;
  const round2 = (n: number) => Math.round(n * 100) / 100;
  return {
    kcal: round2(food.kcal * servings),
    proteinG: round2(food.protein_g * servings),
    carbsG: round2(food.carbs_g * servings),
    fatG: round2(food.fat_g * servings),
  };
}

test('F02: buscar pollo, añadir 2 porciones y corregir a 1', async ({
  page,
}) => {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
  const dayLogs: Array<Record<string, unknown>> = [];
  let seq = 0;

  function dayBody() {
    const totals = dayLogs.reduce(
      (
        acc: { kcal: number; proteinG: number; carbsG: number; fatG: number },
        log,
      ) => ({
        kcal: acc.kcal + (log.kcal as number),
        proteinG: acc.proteinG + (log.proteinG as number),
        carbsG: acc.carbsG + (log.carbsG as number),
        fatG: acc.fatG + (log.fatG as number),
      }),
      { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
    );
    return {
      date: today,
      logs: dayLogs,
      totals,
      target: TARGET,
      status: dayLogs.length === 0 ? 'empty' : 'under',
    };
  }

  await page.route('**/api/nutrition/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (url.includes('/api/nutrition/targets')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ target: TARGET, applies_to: 'default' }),
      });
      return;
    }
    if (url.includes('/api/nutrition/log') && method === 'POST') {
      const body = (await route.request().postDataJSON()) as Record<
        string,
        unknown
      >;
      seq += 1;
      const food = FOODS.find((f) => f.id === body.foodId)!;
      const macros = macrosFor(food.id, body.servings as number);
      const log = {
        id: `33333333-3333-4333-8333-3333333333${String(seq).padStart(2, '0')}`,
        clientId: body.clientId,
        foodId: food.id,
        foodName: food.name,
        servingG: food.serving_g,
        logDate: today,
        meal: body.meal,
        servings: body.servings,
        ...macros,
      };
      dayLogs.push(log);
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ log }),
      });
      return;
    }
    if (url.includes('/api/nutrition/log/') && method === 'PATCH') {
      const body = (await route.request().postDataJSON()) as Record<
        string,
        unknown
      >;
      const log = dayLogs[dayLogs.length - 1];
      const macros = macrosFor(log.foodId as string, body.servings as number);
      Object.assign(log, { servings: body.servings, ...macros });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ log }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(dayBody()),
    });
  });

  await page.route('**/api/foods', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ foods: FOODS }),
    });
  });

  // 1. Diario vacío: "Sin registros hoy", no 0 kcal como estado.
  await page.goto('/nutricion');
  await expect(page.getByRole('heading', { name: 'Nutrición' })).toBeVisible();
  await expect(page.getByText('Sin registros hoy').first()).toBeVisible();
  await expect(page.getByText('0 de 2,600 kcal')).toBeVisible();

  // 2. Buscar pollo y elegir la pechuga.
  await page.getByRole('button', { name: 'Añadir comida' }).click();
  await page.getByLabel('Buscar alimento').fill('pollo');
  await expect(
    page.getByRole('button', { name: /Pechuga de pollo cocida/ }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: /Pechuga de pollo cocida/ })
    .first()
    .click();

  // 3. 2 porciones y añadir: totales 313 kcal (312.8 redondeado), proteína 62 g.
  await page.getByLabel('Porciones', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Añadir 2 porciones' }).click();
  await expect(page.getByText('313 de 2,600 kcal')).toBeVisible();
  await expect(page.getByText('62 g / 200 g')).toBeVisible();
  const row = page.getByRole('button', { name: /^Pechuga de pollo cocida/ });
  await expect(row).toContainText('2 porciones');
  await expect(row).toContainText('313 kcal');
  await expect(page.getByText('Sin registros hoy').first()).toBeHidden();

  // 4. Corregir la porción a 1: los macros se recalculan (31 g).
  await row.click();
  await page
    .getByLabel('Porciones de Pechuga de pollo cocida')
    .fill('1');
  await page.getByRole('button', { name: 'Corregir' }).click();
  await expect(page.getByText('156 de 2,600 kcal')).toBeVisible();
  await expect(page.getByText('31 g / 200 g')).toBeVisible();
  await expect(row).toContainText('1 porción');
  await expect(row).toContainText('156 kcal');
});
