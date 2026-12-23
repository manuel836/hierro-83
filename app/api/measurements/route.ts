import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import { measurementSchema } from '../../../lib/validation/weight';
import { logMeasurement } from '../../../lib/weight/store';

/**
 * POST /api/measurements — registrar una medida (S16).
 * Extra fuera de la lista del plan T7 (que solo lista la
 * página y las dos rutas de peso): la página de progreso
 * necesita una ruta para guardar medidas. Errores genéricos:
 * 400 `invalid_input`, 401 `unauthorized`, 500 `server_error`.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const parsed = measurementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  let client;
  try {
    client = getServerSupabaseClient();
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
    const measurement = await logMeasurement(client, user.id, parsed.data);
    return NextResponse.json({ measurement }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
