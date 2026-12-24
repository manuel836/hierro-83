import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { logCreateSchema } from '../../../../lib/validation/nutrition';
import { NutritionError } from '../../../../lib/nutrition/errors';
import { logFood } from '../../../../lib/nutrition/store';

/**
 * POST /api/nutrition/log — registrar una comida (F02).
 * Los macros se calculan en el servidor desde el alimento;
 * el cliente solo manda alimento, fecha, comida y porciones.
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = logCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  let client;
  try {
    client = getServerClient();
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    const log = await logFood(client, user.id, parsed.data);
    return NextResponse.json({ log }, { status: 201 });
  } catch (e) {
    if (e instanceof NutritionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    if (e instanceof Error && e.message === 'food_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
