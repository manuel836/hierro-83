import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { setCreateSchema } from '../../../../../lib/validation/set';
import { ApiError, saveSet } from '../../../../../lib/sessions/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/sessions/[id]/sets — guardar serie (F01).
 * Idempotente por client_id: un reintento devuelve la serie
 * existente con `deduped: true` (200), nunca duplica.
 * Peso 0 o reps 0 → 400 `invalid_input` con `fieldErrors`
 * vinculado al campo. Sesión no activa → 409.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const paramsParsed = paramsSchema.safeParse(params);
  if (!paramsParsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = setCreateSchema.safeParse(body);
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
    const { set, deduped } = await saveSet(
      client,
      user.id,
      paramsParsed.data.id,
      parsed.data,
    );
    return NextResponse.json({ set, deduped }, { status: deduped ? 200 : 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json(
        { error: e.code, ...(e.fieldErrors ? { fieldErrors: e.fieldErrors } : {}) },
        { status: e.status },
      );
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
