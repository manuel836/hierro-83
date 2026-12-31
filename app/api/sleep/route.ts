import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import {
  sleepDeleteSchema,
  sleepLogSchema,
  sleepQuerySchema,
} from '../../../lib/validation/wellbeing';
import { deleteSleep, getSleepLogs, logSleep } from '../../../lib/wellbeing/store';

/**
 * GET /api/sleep?from&to — registros de sueño del rango.
 * POST /api/sleep — registra el sueño de un día (un segundo
 * registro actualiza, no duplica). Un día sin registro no es
 * cero horas: simplemente no hay fila.
 * DELETE /api/sleep?date= — borra la noche de ese día.
 * Errores genéricos:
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
    const log = await logSleep(client, user.id, parsed.data);
    return NextResponse.json({ log }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const parsed = sleepDeleteSchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    await deleteSleep(client, userId, parsed.data.date);
    return NextResponse.json({ ok: true });
  });
}
