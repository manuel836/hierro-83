import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../../lib/db/server';
import { exerciseReplaceSchema } from '../../../../../../lib/validation/set';
import { ApiError, removeSessionExercise, replaceSessionExercise } from '../../../../../../lib/sessions/store';

const paramsSchema = z.object({
  id: z.string().uuid(),
  exerciseId: z.string().uuid(),
});

/**
 * DELETE /api/sessions/[id]/exercises/[exerciseId] — quita el ejercicio.
 * 409 `has_sets` si ya tiene series.
 */
export async function DELETE(
  _request: Request,
  props: { params: Promise<{ id: string; exerciseId: string }> }
) {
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
    await removeSessionExercise(
      client,
      user.id,
      paramsParsed.data.id,
      paramsParsed.data.exerciseId,
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * PATCH /api/sessions/[id]/exercises/[exerciseId] — {replaceWith}: cambia
 * el ejercicio conservando objetivos. 409 `has_sets` o `already_added`.
 */
export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string; exerciseId: string }> }
) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = exerciseReplaceSchema.safeParse(body);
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
    await replaceSessionExercise(
      client,
      user.id,
      paramsParsed.data.id,
      paramsParsed.data.exerciseId,
      parsed.data.replaceWith,
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
