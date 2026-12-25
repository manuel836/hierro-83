import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { deleteTechnique } from '../../../../lib/technique/store';
import { techniqueClientIdSchema } from '../../../../lib/validation/technique';

type Context = { params: Promise<{ clientId: string }> };

export async function DELETE(_request: Request, props: Context) {
  const params = await props.params;
  const clientId = techniqueClientIdSchema.safeParse(params.clientId);
  if (!clientId.success) return invalidInput();
  return withUser(async (client, userId) => {
    await deleteTechnique(client, userId, clientId.data);
    return NextResponse.json({ ok: true });
  });
}
