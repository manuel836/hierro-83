import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import { ApiError } from '../../../lib/sessions/store';
import {
  createCheckIn,
  listCheckInsForClient,
  todayLocal,
} from '../../../lib/coach/checkins';
import {
  checkInCreateSchema,
  coachClientIdSchema,
} from '../../../lib/validation/coach';

/**
 * GET /api/check-ins — lista check-ins: sin `clientId`, los
 * propios; con `clientId`, los de ese cliente (solo él o su
 * coach activo). POST — el coach activo crea un check-in
 * para su cliente. Body: { clientId, dueDate }.
 */

async function getClientAndUser() {
  let client;
  try {
    client = getServerSupabaseClient();
  } catch {
    return { error: 'server_error' as const, status: 500 };
  }
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return { error: 'unauthorized' as const, status: 401 };
  return { client, user };
}

export async function GET(request: Request) {
  const resolved = await getClientAndUser();
  if ('error' in resolved) {
    return NextResponse.json(
      { error: resolved.error },
      { status: resolved.status },
    );
  }
  const clientId =
    new URL(request.url).searchParams.get('clientId') ?? resolved.user.id;
  if (!coachClientIdSchema.safeParse(clientId).success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  try {
    const checkIns = await listCheckInsForClient(
      resolved.client,
      resolved.user.id,
      clientId,
      todayLocal(),
    );
    return NextResponse.json({ checkIns });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = checkInCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const resolved = await getClientAndUser();
  if ('error' in resolved) {
    return NextResponse.json(
      { error: resolved.error },
      { status: resolved.status },
    );
  }
  try {
    const checkIn = await createCheckIn(
      resolved.client,
      resolved.user.id,
      parsed.data.clientId,
      { dueDate: parsed.data.dueDate },
    );
    return NextResponse.json({ checkIn }, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
