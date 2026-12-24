import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { finishSchema } from '../../../../../lib/validation/set';
import { ApiError, finishSession } from '../../../../../lib/sessions/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/sessions/[id]/finish — terminar sesión (F01).
 * Devuelve la sesión completada + resumen vs la última vez
 * (totales, volumen y mejor serie por ejercicio con delta).
 * Terminar dos veces → 409.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = finishSchema.safeParse(body ?? {});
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
    const { session, summary } = await finishSession(
      client,
      user.id,
      paramsParsed.data.id,
      parsed.data,
    );
    return NextResponse.json({ session, summary });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
