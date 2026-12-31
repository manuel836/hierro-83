import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import {
  foodCreateSchema,
  foodQuerySchema,
} from '../../../lib/validation/food';
import { searchFoods } from '../../../lib/foods/search';
import {
  createFood,
  listFavoriteIds,
  listFoods,
  listRecent,
  RECENT_MAX,
} from '../../../lib/foods/store';
import { NutritionError } from '../../../lib/nutrition/errors';
import { localDate } from '../../../lib/nutrition/store';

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
    const [rows, favoriteIds, recent] = await Promise.all([
      listFoods(client, user.id),
      listFavoriteIds(client, user.id),
      listRecent(client, user.id, localDate()),
    ]);
    const foods = searchFoods(rows, { q, userId: user.id });
    const visible = new Set(rows.map(({ id }) => id));
    const recentIds = recent.ids.filter((id) => visible.has(id)).slice(0, RECENT_MAX);
    const usual = Object.fromEntries(Object.entries(recent.usual).filter(([id]) => visible.has(id)));
    return NextResponse.json({ foods, favoriteIds, recentIds, usual });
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
    const food = await createFood(client, user.id, parsed.data);
    return NextResponse.json({ food }, { status: 201 });
  } catch (e) {
    if (e instanceof NutritionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
