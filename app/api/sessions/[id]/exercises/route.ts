import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { sessionExerciseSchema } from '../../../../../lib/validation/set';
import { ApiError, addSessionExercise } from '../../../../../lib/sessions/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/sessions/[id]/exercises — añade un ejercicio al final.
 * 409 `already_added` o `session_finished`.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = sessionExerciseSchema.safeParse(body);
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
    const exercise = await addSessionExercise(
      client,
      user.id,
      paramsParsed.data.id,
      parsed.data.exerciseId,
    );
    return NextResponse.json({ exercise }, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
