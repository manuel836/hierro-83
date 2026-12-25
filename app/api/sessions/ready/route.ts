import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { getReady } from '../../../../lib/sessions/ready';
import { ApiError } from '../../../../lib/sessions/store';

/**
 * GET /api/sessions/ready — lo que se puede empezar sin señal (modo
 * gimnasio). El teléfono lo guarda y arranca con ello si hace falta.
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
    const ready = await getReady(client, user.id);
    return NextResponse.json({ ready });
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
