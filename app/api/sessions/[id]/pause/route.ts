import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { pauseSchema } from '../../../../../lib/validation/set';
import { ApiError, pauseSession } from '../../../../../lib/sessions/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/sessions/[id]/pause — pausar o reanudar (F01).
 * Body: { action: 'pause' | 'resume' } (por defecto 'pause').
 * Pausar solo desde active; reanudar solo desde paused; si no,
 * 409 `invalid_session_transition`. Una sesión pausada sigue
 * siendo "en curso": bloquea empezar otra nueva.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = pauseSchema.safeParse(body ?? {});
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
    const session = await pauseSession(
      client,
      user.id,
      paramsParsed.data.id,
      parsed.data,
    );
    return NextResponse.json({ session });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
