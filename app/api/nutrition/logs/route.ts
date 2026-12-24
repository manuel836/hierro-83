import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { logMany } from '../../../../lib/nutrition/store';
import { logBatchSchema } from '../../../../lib/validation/nutrition';

/** POST /api/nutrition/logs — registrar varios alimentos de una comida. */
export async function POST(request: Request) {
  const body = logBatchSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  const { logDate, meal, items, requestId } = body.data;
  return withUser(async (client, userId) => {
    const count = await logMany(
      client,
      userId,
      logDate,
      items.map((item, i) => ({ ...item, meal, key: String(i) })),
      requestId,
    );
    return NextResponse.json({ count }, { status: 201 });
  });
}
