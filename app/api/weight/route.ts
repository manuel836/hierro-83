import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import { weightLogSchema } from '../../../lib/validation/weight';
import { logWeight } from '../../../lib/weight/store';

/**
 * POST /api/weight — registrar un peso (F05).
 * Un segundo pesaje el mismo día actualiza el registro, no
 * duplica (índice único weight_one_per_user_day). Errores
 * genéricos: 400 `invalid_input`, 401 `unauthorized`,
 * 500 `server_error`.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const parsed = weightLogSchema.safeParse(body);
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
    const log = await logWeight(client, user.id, parsed.data);
    return NextResponse.json({ log }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
