import { NextResponse } from 'next/server';
import { deleteCardio } from '../../../../lib/cardio/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { cardioIdSchema } from '../../../../lib/validation/cardio';

type Context = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, props: Context) {
  const params = await props.params;
  const id = cardioIdSchema.safeParse(params.id);
  if (!id.success) return invalidInput();
  return withUser(async (client, userId) => {
    await deleteCardio(client, userId, id.data);
    return NextResponse.json({ ok: true });
  });
}
