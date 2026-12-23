import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import { sessionCreateSchema } from '../../../lib/validation/set';
import { ApiError, startSession } from '../../../lib/sessions/store';

/**
 * POST /api/sessions — empezar sesión (F01).
 * Body: templateId? (uuid), clientId (uuid). 201 con la sesión
 * activa. 409 `active_session_exists` si ya hay una en curso.
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = sessionCreateSchema.safeParse(body);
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
    const session = await startSession(client, user.id, parsed.data);
    return NextResponse.json({ session }, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json(
        { error: e.code, ...(e.details ? e.details : {}) },
        { status: e.status },
      );
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
