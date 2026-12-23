import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import {
  sleepLogSchema,
  sleepQuerySchema,
} from '../../../lib/validation/wellbeing';
import { getSleepLogs, logSleep } from '../../../lib/wellbeing/store';

/**
 * GET /api/sleep?from&to — registros de sueño del rango.
 * POST /api/sleep — registra el sueño de un día (un segundo
 * registro actualiza, no duplica). Un día sin registro no es
 * cero horas: simplemente no hay fila. Errores genéricos:
 * 400 `invalid_input`, 401 `unauthorized`, 500 `server_error`.
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(
    new URL(request.url).searchParams.entries(),
  );
  const parsed = sleepQuerySchema.safeParse(params);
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
  const to = parsed.data.to ?? parsed.data.from ?? '';
  const from = parsed.data.from ?? to;
  if (!from || !to) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  try {
    const logs = await getSleepLogs(client, user.id, from, to);
    return NextResponse.json({ logs });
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
  const parsed = sleepLogSchema.safeParse(body);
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
    const log = await logSleep(client, user.id, parsed.data);
    return NextResponse.json({ log }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
