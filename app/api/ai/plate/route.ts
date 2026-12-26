import { listedFoods } from '../../../../lib/ai/food';
import { chat, HOW } from '../../../../lib/ai/models';
import { PLATE_ASK, platePrompt, readPlate, servedAs } from '../../../../lib/ai/plate';
import { aiRoute } from '../../../../lib/ai/route';
import { listFoods } from '../../../../lib/foods/store';
import { aiPlateSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/**
 * POST /api/ai/plate — foto de una comida → alimentos de la biblioteca. No guarda la foto ni la
 * comida. Cuenta en el tope de las comidas escritas: es otra forma de anotar lo mismo.
 */
export async function POST(request: Request) {
  return aiRoute(request, 'food', aiPlateSchema, async ({ photo }, { client, userId, signal }) => {
    // Sin texto no se sabe a cuáles de los propios se parece: no se mandan.
    const foods = listedFoods(await listFoods(client, userId), '');
    const reply = await chat(
      { system: platePrompt(foods), user: PLATE_ASK, images: [photo], maxTokens: 900 },
      { ...HOW.plate, signal },
    );
    const { sight, seen } = readPlate(reply.text, foods.length);
    const items = seen.map(({ index, grams, said }) => {
      const food = index === null ? null : foods[index];
      return food ? { said, foodId: food.id!, ...servedAs(food, grams) } : { said, foodId: null };
    });
    return { sight, items };
  });
}
