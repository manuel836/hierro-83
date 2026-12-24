import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import {
  exerciseCreateSchema,
  exerciseQuerySchema,
} from '../../../lib/validation/exercise';
import {
  INFINITY_GYM_EQUIPMENT,
  INFINITY_GYM_NAME,
} from '../../../lib/exercises/seed-exercises';
import {
  filterByGymEquipment,
  searchExercises,
} from '../../../lib/exercises/search';
import {
  createExercise,
  listExercises,
} from '../../../lib/exercises/store';

/**
 * GET /api/exercises — biblioteca + propios (S11).
 * Query: q, muscle, equipment, gym=infinity|all.
 * Errores genéricos: el cliente solo ve el código tipado.
 */
export async function GET(request: Request) {
  const parsed = exerciseQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const { q, muscle, equipment, gym } = parsed.data;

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
    const rows = await listExercises(client, user.id);
    let found = searchExercises(rows, { q, muscle, equipment, userId: user.id });
    if (gym === 'infinity') {
      found = filterByGymEquipment(found, INFINITY_GYM_EQUIPMENT);
    }
    return NextResponse.json(
      { exercises: found, gym: INFINITY_GYM_NAME },
      { headers: { 'Cache-Control': 'private, max-age=300', Vary: 'Cookie' } },
    );
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * POST /api/exercises — crear ejercicio propio (S11).
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = exerciseCreateSchema.safeParse(body);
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
    const exercise = await createExercise(client, user.id, parsed.data);
    return NextResponse.json({ exercise }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
