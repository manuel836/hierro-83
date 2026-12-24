import { NextResponse } from 'next/server';
import { savedMealIdSchema, savedMealLogSchema } from '../../../../../lib/validation/meal';
import { logSavedMeal } from '../../../../../lib/nutrition/meals';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';

/** POST /api/meals/[id]/log — registrar la comida completa. */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const id = savedMealIdSchema.safeParse(params.id);
  const body = savedMealLogSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { count: await logSavedMeal(client, userId, id.data, body.data) },
      { status: 201 },
    ),
  );
}
