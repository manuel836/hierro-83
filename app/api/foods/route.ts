import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import {
  foodCreateSchema,
  foodQuerySchema,
} from '../../../lib/validation/food';
import { searchFoods } from '../../../lib/foods/search';
import { createFood, listFoods } from '../../../lib/foods/store';

/**
 * GET /api/foods — buscar alimentos (base propia, S15).
 * Query: q. Errores genéricos: el cliente solo ve el código tipado.
 */
export async function GET(request: Request) {
  const parsed = foodQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const { q } = parsed.data;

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
    const rows = await listFoods(client, user.id);
    const foods = searchFoods(rows, { q, userId: user.id });
    return NextResponse.json({ foods });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * POST /api/foods — crear alimento propio (S15).
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = foodCreateSchema.safeParse(body);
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
    const food = await createFood(client, user.id, parsed.data);
    return NextResponse.json({ food }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
