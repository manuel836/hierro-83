import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import { exportMe } from '../../../lib/import/strong';
import { takeRequest } from '../../../lib/limits/store';
import { NutritionError } from '../../../lib/nutrition/errors';

/**
 * GET /api/export — exportar todos mis datos como JSON (F06).
 * Descarga con nombre hierro83-export-YYYY-MM-DD.json. Solo
 * devuelve filas del usuario autenticado (RLS + filtro por
 * user_id en el store); nunca datos de otro usuario.
 */
export async function GET() {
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
    await takeRequest(client, 'export');
    const dump = await exportMe(client, user.id);
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(dump, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="hierro83-export-${date}.json"`,
      },
    });
  } catch (e) {
    if (e instanceof NutritionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
