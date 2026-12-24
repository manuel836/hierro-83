import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../../../lib/db/server';
import { ApiError } from '../../../../../../lib/sessions/store';
import { reviewSession } from '../../../../../../lib/coach/review';
import {
  coachClientIdSchema,
  reviewBodySchema,
} from '../../../../../../lib/validation/coach';

/**
 * POST /api/coach/clients/[id]/review — el coach activo deja
 * feedback y nota para la siguiente sesión en una sesión de
 * su cliente (S18, F07). Body: { sessionId, feedback,
 * nextSessionNote? }. Sin relación activa → 403; sesión
 * inexistente o de otro cliente → 404. La nota aparece en la
 * siguiente sesión del cliente (S10).
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!coachClientIdSchema.safeParse(params.id).success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = reviewBodySchema.safeParse(body);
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
    const review = await reviewSession(client, user.id, parsed.data);
    return NextResponse.json({ review }, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
