import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { ApiError } from '../../../../../lib/sessions/store';
import { syncSession } from '../../../../../lib/sessions/sync';
import { sessionUploadSchema } from '../../../../../lib/validation/session-sync';

/**
 * POST /api/sessions/[id]/sync — igualar un entreno (modo gimnasio).
 * El cuerpo es SessionUpload; repetirlo no cambia nada. 409
 * `active_session_exists` si quedaría abierto y ya hay otro.
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const id = z.uuid().safeParse((await props.params).id);
  const body: unknown = await request.json().catch(() => null);
  const parsed = sessionUploadSchema.safeParse(body);
  if (!id.success || !parsed.success) {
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
    const session = await syncSession(client, user.id, id.data, parsed.data);
    return NextResponse.json({ session });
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
