import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { ApiError, discardSession } from '../../../../../lib/sessions/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/sessions/[id]/discard — descarta un entreno en curso.
 */
export async function POST(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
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
    const session = await discardSession(client, user.id, paramsParsed.data.id);
    return NextResponse.json({ session });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
