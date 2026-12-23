import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { ApiError } from '../../../../lib/sessions/store';
import { listClients } from '../../../../lib/coach/store';

/**
 * GET /api/coach/clients — clientes con relación activa
 * para el coach autenticado (S18, F07). 401 sin sesión,
 * 500 `server_error` sin entorno Supabase.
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
    const clients = await listClients(client, user.id);
    return NextResponse.json({ clients });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
