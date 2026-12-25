import { NextResponse } from 'next/server';
import { setFoodHidden } from '../../../../../lib/foods/store';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';
import { foodIdSchema } from '../../../../../lib/validation/food';

/** POST /api/foods/[id]/restore — deshacer un borrado. */
export async function POST(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const id = foodIdSchema.safeParse(params.id);
  if (!id.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ food: await setFoodHidden(client, userId, id.data, false) }),
  );
}
