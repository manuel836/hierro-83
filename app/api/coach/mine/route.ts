import { NextResponse } from 'next/server';
import { getMyCoach, joinCoach, leaveCoach } from '../../../../lib/coach/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { codeBodySchema } from '../../../../lib/validation/coach';

/** El coach de quien entrena: verlo, conectarse y terminar. */
export async function GET() {
  return withUser(async (client, userId) => NextResponse.json(await getMyCoach(client, userId)));
}

export async function POST(request: Request) {
  const parsed = codeBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    await joinCoach(client, parsed.data.code);
    return NextResponse.json(await getMyCoach(client, userId), { status: 201 });
  });
}

export async function DELETE() {
  return withUser(async (client, userId) => {
    await leaveCoach(client, userId);
    return NextResponse.json({ ok: true });
  });
}
