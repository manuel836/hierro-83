import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import {
  targetQuerySchema,
  targetUpsertSchema,
} from '../../../../lib/validation/food';
import { getTarget, getTargets, upsertTarget } from '../../../../lib/foods/store';

/**
 * GET /api/nutrition/targets — objetivos (S14).
 * Query opcional applies_to=default|training|rest: con ella
 * devuelve { target } para ese tipo de día; sin ella, { targets }
 * con los tres tipos. Sin fila guardada, el defecto del plan v3.1.
 * Errores genéricos: el cliente solo ve el código tipado.
 */
export async function GET(request: Request) {
  const parsed = targetQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const { applies_to } = parsed.data;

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
    if (applies_to) {
      const target = await getTarget(client, user.id, applies_to);
      return NextResponse.json({ target, applies_to });
    }
    const targets = await getTargets(client, user.id);
    return NextResponse.json({ targets });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * PUT /api/nutrition/targets — fijar objetivos (S14).
 * user_id lo pone el servidor desde la sesión, nunca del body.
 * Un PUT por (usuario, applies_to) actualiza, no duplica.
 */
export async function PUT(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = targetUpsertSchema.safeParse(body);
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
    const target = await upsertTarget(client, user.id, parsed.data);
    return NextResponse.json({ target, applies_to: parsed.data.appliesTo });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
