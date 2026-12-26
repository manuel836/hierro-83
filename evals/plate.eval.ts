/**
 * ¿Qué tanto falla al calcular una comida por su foto? Con los modelos de verdad y 40 platos pesados
 * de Nutrition5k (Google, CC BY 4.0). Las fotos se descargan al correrla: no van en el repositorio.
 *   npm run eval:ai -- plate
 */
import { expect, it } from 'vitest';
import seed from '../data/foods-usda.json';
import { listedFoods } from '../lib/ai/food';
import { chat, HOW } from '../lib/ai/models';
import { PLATE_ASK, platePrompt, plateRange, readPlate, servedAs } from '../lib/ai/plate';
import { scaleFoodMacros, type FoodRow } from '../lib/foods/search';
import { plates } from './plates.json';

const PHOTOS = 'https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset/imagery/realsense_overhead';
const AT_ONCE = 8;
const foods = listedFoods(seed.map((food) => ({ ...food, id: food.slug, user_id: null })) as unknown as FoodRow[], '');
const system = platePrompt(foods);

async function look(id: string) {
  const res = await fetch(`${PHOTOS}/${id}/rgb.png`);
  const photo = `data:image/png;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  const { text } = await chat({ system, user: PLATE_ASK, images: [photo], maxTokens: 900 }, HOW.plate);
  const total = { kcal: 0, protein: 0, lost: 0 };
  for (const { index, grams } of readPlate(text, foods.length).seen) {
    if (index === null) total.lost += 1;
    else {
      const macros = scaleFoodMacros(foods[index], servedAs(foods[index], grams).grams / foods[index].serving_g);
      total.kcal += macros.kcal;
      total.protein += macros.proteinG;
    }
  }
  return total;
}

it('calcula platos pesados', async () => {
  const waiting = [...plates] as [string, number, number, number][];
  const off: number[] = [];
  const proteinOff: number[] = [];
  let inside = 0;
  let lost = 0;
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let plate = waiting.shift(); plate; plate = waiting.shift()) {
        const [id, kcal, protein] = plate;
        const said = await look(id);
        const [low, high] = plateRange(said.kcal);
        off.push(Math.abs(said.kcal / kcal - 1) * 100);
        proteinOff.push(Math.abs(said.protein - protein));
        inside += Number(kcal >= low && kcal <= high);
        lost += said.lost;
      }
    }),
  );
  const at = (list: number[], share: number) => [...list].sort((a, b) => a - b)[Math.ceil(list.length * share) - 1];
  console.log(
    `Platos: la mitad falla menos de ${at(off, 0.5).toFixed(0)} % y 8 de cada 10 menos de ${at(off, 0.8).toFixed(0)} %; ` +
      `proteína ${at(proteinOff, 0.5).toFixed(0)} g; ${inside} de ${off.length} dentro del margen; ${lost} alimentos sin encontrar`,
  );
  expect(at(off, 0.5)).toBeLessThan(30);
  expect(inside / off.length).toBeGreaterThan(0.55);
});
