import { NextResponse } from 'next/server';
import { peekCoach } from '../../../../lib/coach/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { codeBodySchema } from '../../../../lib/validation/coach';

/** De quién es un código, antes de aceptarlo. */
export async function POST(request: Request) {
  const parsed = codeBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ name: await peekCoach(client, userId, parsed.data.code) }),
  );
}
