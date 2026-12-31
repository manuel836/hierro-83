import { NextResponse } from 'next/server';
import { listCardio, saveCardio } from '../../../lib/cardio/store';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { cardioLogSchema } from '../../../lib/validation/cardio';

export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ logs: await listCardio(client, userId) }),
  );
}

export async function POST(request: Request) {
  const body = cardioLogSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await saveCardio(client, userId, body.data);
    return NextResponse.json({ ok: true });
  });
}
