import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { pushBodySchema } from '../../../../lib/validation/sync';
import { pushChanges } from '../../../../lib/sync/queue';

/**
 * POST /api/sync/push — subir cambios pendientes (T8).
 * Idempotente por client_id; un conflicto no tumba el resto
 * del lote. Errores genéricos al cliente.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = pushBodySchema.safeParse(body);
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
    const result = await pushChanges(
      client,
      user.id,
      parsed.data.changes,
    );
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
