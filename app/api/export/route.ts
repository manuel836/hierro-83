import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import { exportMe } from '../../../lib/import/strong';

/**
 * GET /api/export — exportar todos mis datos como JSON (F06).
 * Descarga con nombre hierro83-export-YYYY-MM-DD.json. Solo
 * devuelve filas del usuario autenticado (RLS + filtro por
 * user_id en el store); nunca datos de otro usuario.
 */
export async function GET() {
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
    const dump = await exportMe(client, user.id);
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(JSON.stringify(dump, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="hierro83-export-${date}.json"`,
      },
    });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
