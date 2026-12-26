import { amountOf, foodPrompt, listedFoods, readFoodLines } from '../../../../lib/ai/food';
import { chat, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { listFoods } from '../../../../lib/foods/store';
import { aiFoodSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/** POST /api/ai/food — «3 huevos con frijoles» → alimentos de su biblioteca. No guarda nada. */
export async function POST(request: Request) {
  return aiRoute(request, 'food', aiFoodSchema, async ({ text }, { client, userId, signal }) => {
    const foods = listedFoods(await listFoods(client, userId), text);
    const reply = await chat(
      { system: foodPrompt(foods), user: text, maxTokens: 700 },
      { timeoutMs: 25_000, signal, ...HOW.food },
    );
    const items = readFoodLines(reply.text, foods.length).map(({ index, quantity, unit, said }) => {
      const food = index === null ? null : foods[index];
      return food
        ? { said, foodId: food.id!, ...amountOf(food, quantity, unit) }
        : { said, foodId: null };
    });
    return { items };
  });
}
