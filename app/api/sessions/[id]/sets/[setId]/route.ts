import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../../lib/db/server';
import { setUpdateSchema } from '../../../../../../lib/validation/set';
import { ApiError, deleteSet, updateSet } from '../../../../../../lib/sessions/store';

const paramsSchema = z.object({
  id: z.string().uuid(),
  setId: z.string().uuid(),
});

/**
 * PATCH /api/sessions/[id]/sets/[setId] — corrige una serie propia y
 * recalcula los PR.
 */
export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string; setId: string }> }
) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = setUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'invalid_input',
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 },
    );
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
    const set = await updateSet(
      client,
      user.id,
      paramsParsed.data.id,
      paramsParsed.data.setId,
      parsed.data,
    );
    return NextResponse.json({ set });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * DELETE /api/sessions/[id]/sets/[setId] — borra una serie propia y
 * recalcula los PR.
 */
export async function DELETE(
  _request: Request,
  props: { params: Promise<{ id: string; setId: string }> }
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
    await deleteSet(
      client,
      user.id,
      paramsParsed.data.id,
      paramsParsed.data.setId,
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
