import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import { getStats } from '../../../lib/stats/store';
import { statsQuerySchema } from '../../../lib/validation/history';

/** GET /api/stats?weeks=8 — series por grupo, 1RM estimados y total. */
export async function GET(request: Request) {
  const parsed = statsQuerySchema.safeParse({
    weeks: new URL(request.url).searchParams.get('weeks') ?? undefined,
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
    return NextResponse.json(await getStats(client, user.id, parsed.data.weeks));
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
