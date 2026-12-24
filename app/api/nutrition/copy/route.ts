import { NextResponse } from 'next/server';
import { copySchema } from '../../../../lib/validation/nutrition';
import { copyLogs } from '../../../../lib/nutrition/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';

/** POST /api/nutrition/copy — copiar un día o una comida a otra fecha. */
export async function POST(request: Request) {
  const body = copySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ count: await copyLogs(client, userId, body.data) }, { status: 201 }),
  );
}
