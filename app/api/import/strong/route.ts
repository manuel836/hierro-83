import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { ApiError } from '../../../../lib/sessions/store';
import { importStrong } from '../../../../lib/import/strong';
import { importBodySchema } from '../../../../lib/validation/import';
import { takeRequest } from '../../../../lib/limits/store';
import { NutritionError } from '../../../../lib/nutrition/errors';

/**
 * POST /api/import/strong — importar un CSV de Strong (F06).
 * Body: { csv, weightUnit: 'kg' | 'lb' }. La unidad se confirma
 * ANTES de importar: sin ella, 400 y no se toca la BD.
 * 201 con el resumen: sesiones y series creadas, grupos ya
 * importados que se saltaron, y filas sin emparejar (fecha rota
 * o ejercicio desconocido). user_id lo pone el servidor desde
 * la sesión, nunca del body.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = importBodySchema.safeParse(body);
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
    await takeRequest(client, 'import');
    const summary = await importStrong(client, user.id, parsed.data.csv, {
      weightUnit: parsed.data.weightUnit,
    });
    return NextResponse.json({ summary }, { status: 201 });
  } catch (e) {
    if (e instanceof NutritionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    if (e instanceof ApiError) {
      return NextResponse.json(
        { error: e.code, ...(e.details ? e.details : {}) },
        { status: e.status },
      );
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
