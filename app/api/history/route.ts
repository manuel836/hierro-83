import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import { listHistory } from '../../../lib/history/store';
import { historyQuerySchema } from '../../../lib/validation/history';

/**
 * GET /api/history?month=AAAA-MM — sesiones terminadas del mes local
 * (por defecto el actual) y la racha de semanas.
 */
export async function GET(request: Request) {
  const parsed = historyQuerySchema.safeParse({
    month: new URL(request.url).searchParams.get('month') ?? undefined,
  });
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
    return NextResponse.json(await listHistory(client, user.id, parsed.data.month));
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
