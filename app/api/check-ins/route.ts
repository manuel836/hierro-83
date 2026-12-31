import { NextResponse } from 'next/server';
import { answerCheckIn } from '../../../lib/coach/store';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { checkInBodySchema } from '../../../lib/validation/coach';

/** Quien entrena contesta o corrige el check-in que toca. */
export async function PUT(request: Request) {
  const parsed = checkInBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    await answerCheckIn(client, userId, parsed.data.due, parsed.data.answers);
    return NextResponse.json({ ok: true });
  });
}
