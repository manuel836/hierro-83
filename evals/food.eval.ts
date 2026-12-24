/**
 * ¿Entiende lo que la gente escribe que comió? Con los modelos de verdad.
 *   npm run eval:ai -- food            # todos los casos
 *   CASO='pastor|pozole' npm run eval:ai -- food   # solo los que digan eso
 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { amountOf, foodPrompt, listedFoods, readFoodLines } from '../lib/ai/food';
import { chat } from '../lib/ai/cloudflare';
import type { FoodRow } from '../lib/foods/search';

const foods = listedFoods(
  (JSON.parse(readFileSync('data/foods-usda.json', 'utf8')) as FoodRow[]).map((food) => ({
    ...food,
    user_id: null,
  })),
  '',
);

/** Qué alimento (cualquiera de esos) y entre cuántos gramos. */
type Want = [slugs: RegExp, low: number, high: number];

const CASES: [string, Want[]][] = [
  ['Desayuné 3 huevos con frijoles y 4 tortillas, y un café con leche', [[/^huevo-/, 130, 230], [/^frijol/, 80, 270], [/^tortilla-maiz/, 90, 120], [/^cafe-leche|^latte/, 230, 370]]],
  ['me comí dos tacos de bistec, uno de pastor y una coca de 600', [[/^taco-carne/, 150, 150], [/^taco-carne/, 75, 75], [/^refresco-cola$/, 600, 600]]],
  ['200 gramos de pechuga asada con taza y media de arroz y medio aguacate', [[/^pollo-pechuga/, 200, 200], [/^arroz-(blanco-cocido|rojo)/, 230, 250], [/^aguacate/, 60, 80]]],
  ['licuado de plátano con avena, un scoop de proteína y 300 ml de leche light', [[/^platano$/, 100, 130], [/^avena/, 20, 90], [/^proteina-suero/, 30, 35], [/^leche-(descremada|light)$/, 300, 300]]],
  ['una lata de atún con mayonesa y galletas saladas', [[/^atun-/, 95, 105], [/^mayonesa/, 10, 20], [/^galletas-saladas/, 10, 30]]],
  ['cené un plato de pozole con tres tostadas', [[/^pozole/, 490, 490], [/^tostada-maiz/, 30, 45]]],
  ['una manzana y un puño de almendras', [[/^manzana/, 150, 190], [/^almendra/, 25, 32]]],
  ['ayer en la noche nomás un yogur griego de 150 g', [[/^yogur-griego/, 150, 150]]],
  ['2 quesadillas de champiñones con queso oaxaca y salsa verde', [[/^quesadilla/, 130, 400], [/^salsa-verde/, 10, 60]]],
  ['medio kilo de carne asada entre dos, unas 6 tortillas y guacamole', [[/^res-/, 250, 250], [/^tortilla-maiz/, 140, 150], [/^guacamole/, 10, 70]]],
  ['un plato de chilaquiles verdes', [[/^chilaquiles/, 250, 260]]],
  ['dos rebanadas de pizza de pepperoni', [[/^pizza-pepperoni/, 240, 260]]],
  ['un bistec con nopales y frijoles de la olla', [[/^res-/, 110, 130], [/^nopal-cocido/, 25, 180], [/^frijol/, 80, 270]]],
  ['2 tamales de rajas y un champurrado', [[/^tamal-(rajas|queso)/, 200, 300], [/^champurrado/, 240, 250]]],
  ['medio litro de leche y 4 galletas marías', [[/^leche-entera$/, 500, 500], [/^galletas-marias/, 20, 25]]],
  ['un caldo de pollo con arroz y una manzana', [[/^caldo-pollo/, 240, 500], [/^arroz-/, 40, 200], [/^manzana/, 150, 190]]],
  ['no desayuné, solo un café negro', [[/^cafe/, 230, 250]]],
  ['tres cucharadas de crema de cacahuate con una rebanada de pan integral', [[/^crema-cacahuate/, 45, 50], [/^pan-integral/, 25, 45]]],
  ['150 g de salmón, brócoli y una papa', [[/^salmon-.*cocido/, 150, 150], [/^brocoli-cocido/, 70, 160], [/^papa-(cocida|horneada)/, 130, 180]]],
  ['una hamburguesa con papas y refresco', [[/^hamburguesa/, 160, 170], [/^papas-fritas/, 110, 120], [/^refresco/, 350, 375]]],
  ['me tomé 3 cervezas y unos cacahuates', [[/^cerveza$/, 1050, 1080], [/^cacahuate/, 25, 150]]],
  ['ensalada de lechuga, jitomate y pepino con una cucharadita de aceite de oliva', [[/^lechuga/, 30, 100], [/^jitomate/, 90, 200], [/^pepino/, 50, 310], [/^aceite-oliva/, 4, 5]]],
  ['un plátano y 2 claras', [[/^platano$/, 100, 130], [/^clara/, 60, 70]]],
  ['una concha y un chocolate caliente', [[/^pan-dulce/, 60, 100], [/^chocolate-caliente/, 240, 250]]],
  ['3 enchiladas de pollo con crema', [[/^enchilada-pollo/, 450, 450], [/^crema-acida/, 10, 20]]],
  ['una orden de tacos al pastor', [[/^taco-carne/, 225, 375]]],
  ['jugo de naranja y un sándwich de jamón', [[/^jugo-naranja/, 230, 260], [/^sandwich-jamon/, 130, 140]]],
  ['hoy me siento cansado y no quiero entrenar', []],
];

it('entiende lo que comió', async () => {
  const system = foodPrompt(foods);
  const chosen = CASES.filter(([text]) => new RegExp(process.env.CASO ?? '').test(text));
  const report: string[] = [];
  let right = 0;
  let total = 0;
  let extra = 0;
  let slowest = 0;
  const work = [...chosen];
  await Promise.all(
    Array.from({ length: 7 }, async () => {
      for (let next = work.shift(); next; next = work.shift()) {
        const [text, wants] = next;
        const start = Date.now();
        const reply = await chat({ system, user: text, maxTokens: 500 }, { timeoutMs: 40_000 });
        slowest = Math.max(slowest, Date.now() - start);
        const got = readFoodLines(reply.text, foods.length).map((item) => {
          const food = item.index === null ? null : foods[item.index];
          return { slug: food?.slug ?? '¿?', said: item.said, ...(food ? amountOf(food, item.quantity, item.unit) : { grams: 0 }) };
        });
        const left = [...got];
        const missing = wants.filter(([slug, low, high]) => {
          const at = left.findIndex((g) => slug.test(g.slug) && g.grams >= low && g.grams <= high);
          if (at >= 0) left.splice(at, 1);
          return at < 0;
        });
        total += wants.length;
        right += wants.length - missing.length;
        extra += left.length;
        if (missing.length || left.length) {
          report.push(`✗ ${text}\n    faltó ${missing.map(String).join(' · ') || '—'}\n    salió ${got.map((g) => `${g.slug} ${g.grams} g (${g.said})`).join(' · ') || reply.text}`);
        }
      }
    }),
  );
  console.log(`${report.join('\n')}\n\nComida: ${right}/${total} bien, ${extra} de más o fuera de rango · la más lenta ${(slowest / 1000).toFixed(1)} s · instrucciones ${system.length} letras`);
  expect(right / Math.max(1, total)).toBeGreaterThanOrEqual(0.9);
});
