import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../../lib/db/supabase-server';
import { ApiError } from '../../../../../lib/sessions/store';
import { getClientOverview } from '../../../../../lib/coach/store';
import { coachClientIdSchema } from '../../../../../lib/validation/coach';

/**
 * GET /api/coach/clients/[id] — overview del cliente para
 * el coach: sesiones, peso, nutrición (S18, F07). Sin
 * relación activa → 403 `forbidden`; cliente inexistente
 * → 404 `not_found`; id no-uuid → 400 `invalid_input`.
 */
export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
) {
  if (!coachClientIdSchema.safeParse(params.id).success) {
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
    const overview = await getClientOverview(client, user.id, params.id);
    return NextResponse.json({ overview });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
