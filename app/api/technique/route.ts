import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { listTechnique, saveTechnique } from '../../../lib/technique/store';
import { techniqueSetSchema } from '../../../lib/validation/technique';

export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ sets: await listTechnique(client, userId) }),
  );
}

export async function POST(request: Request) {
  const body = techniqueSetSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await saveTechnique(client, userId, body.data);
    return NextResponse.json({ ok: true });
  });
}
