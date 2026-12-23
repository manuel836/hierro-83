import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { pullQuerySchema } from '../../../../lib/validation/sync';
import { pullChanges } from '../../../../lib/sync/queue';

/**
 * GET /api/sync/pull?since=ISO — cambios del servidor (T8).
 * Sin `since`, devuelve todo lo del usuario. Solo lectura.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = pullQuerySchema.safeParse({
    since: url.searchParams.get('since') ?? undefined,
  });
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
    const changes = await pullChanges(
      client,
      user.id,
      parsed.data.since,
    );
    return NextResponse.json(
      { changes, since: parsed.data.since ?? null },
      { status: 200 },
    );
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
