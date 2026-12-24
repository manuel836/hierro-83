import { NextResponse } from 'next/server';
import { savedMealIdSchema, savedMealRenameSchema } from '../../../../lib/validation/meal';
import { deleteSavedMeal, renameSavedMeal } from '../../../../lib/nutrition/meals';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, props: Context) {
  const params = await props.params;
  const id = savedMealIdSchema.safeParse(params.id);
  const body = savedMealRenameSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await renameSavedMeal(client, userId, id.data, body.data.name);
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(_request: Request, props: Context) {
  const params = await props.params;
  const id = savedMealIdSchema.safeParse(params.id);
  if (!id.success) return invalidInput();
  return withUser(async (client, userId) => {
    await deleteSavedMeal(client, userId, id.data);
    return NextResponse.json({ ok: true });
  });
}
