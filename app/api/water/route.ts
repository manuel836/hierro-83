import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import {
  waterLogSchema,
  waterQuerySchema,
  waterSetSchema,
} from '../../../lib/validation/wellbeing';
import { addWaterMl, getWaterMl, setWaterMl } from '../../../lib/wellbeing/store';

/**
 * GET /api/water?date= — total de agua del día (0 si no hay
 * registro). POST /api/water — suma ml al total del día.
 * PUT /api/water — deja el total del día.
 * Errores genéricos: 400 `invalid_input`, 401 `unauthorized`,
 * 500 `server_error`. El objetivo (35 ml/kg, lib/calculators)
 * lo calcula el cliente con su último peso.
 */
function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function GET(request: Request) {
  const params = Object.fromEntries(
    new URL(request.url).searchParams.entries(),
  );
  const parsed = waterQuerySchema.safeParse(params);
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
  const logDate = parsed.data.date ?? todayLocal();
  try {
    const ml = await getWaterMl(client, user.id, logDate);
    return NextResponse.json({ logDate, ml });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const parsed = waterLogSchema.safeParse(body);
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
    const day = await addWaterMl(client, user.id, parsed.data);
    return NextResponse.json(day, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const parsed = waterSetSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(await setWaterMl(client, userId, parsed.data)),
  );
}
