import { NextResponse } from 'next/server';
import { foodIdSchema, foodPatchSchema } from '../../../../lib/validation/food';
import { setFoodHidden, updateFood } from '../../../../lib/foods/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';

type Context = { params: Promise<{ id: string }> };

/** PATCH /api/foods/[id] — corregir un alimento propio. */
export async function PATCH(request: Request, props: Context) {
  const params = await props.params;
  const id = foodIdSchema.safeParse(params.id);
  const body = foodPatchSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ food: await updateFood(client, userId, id.data, body.data) }),
  );
}

/** DELETE /api/foods/[id] — borrar un alimento propio; lo que registró con él se queda. */
export async function DELETE(_request: Request, props: Context) {
  const params = await props.params;
  const id = foodIdSchema.safeParse(params.id);
  if (!id.success) return invalidInput();
  return withUser(async (client, userId) => {
    await setFoodHidden(client, userId, id.data, true);
    return NextResponse.json({ ok: true });
  });
}
