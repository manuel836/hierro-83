import { NextResponse } from 'next/server';
import { foodIdSchema } from '../../../../../lib/validation/food';
import { setFavorite } from '../../../../../lib/foods/store';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';

type Context = { params: Promise<{ id: string }> };

async function toggle(rawId: string, favorite: boolean) {
  const id = foodIdSchema.safeParse(rawId);
  if (!id.success) return invalidInput();
  return withUser(async (client, userId) => {
    await setFavorite(client, userId, id.data, favorite);
    return NextResponse.json({ ok: true });
  });
}

export async function POST(_request: Request, props: Context) {
  const params = await props.params;
  return toggle(params.id, true);
}

export async function DELETE(_request: Request, props: Context) {
  const params = await props.params;
  return toggle(params.id, false);
}
