import { NextResponse } from 'next/server';
import { sendMessage } from '../../../../../lib/coach/messages';
import { myLink } from '../../../../../lib/coach/store';
import { NutritionError } from '../../../../../lib/nutrition/errors';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';
import { messageBodySchema } from '../../../../../lib/validation/coach';

/** Quien entrena le escribe a su coach. */
export async function POST(request: Request) {
  const parsed = messageBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    const link = await myLink(client);
    if (!link) throw new NutritionError(403, 'forbidden');
    const message = await sendMessage(client, userId, link.id, parsed.data);
    return NextResponse.json({ message }, { status: 201 });
  });
}
