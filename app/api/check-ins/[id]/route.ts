import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { ApiError } from '../../../../lib/sessions/store';
import { answerCheckIn } from '../../../../lib/coach/checkins';
import {
  checkInAnswerSchema,
  coachClientIdSchema,
} from '../../../../lib/validation/coach';

/**
 * PATCH /api/check-ins/[id] — el cliente responde su
 * check-in (peso, sueño, energía, agujetas, estrés, foto
 * opcional) y queda `completed`. Solo el propio cliente;
 * responder uno perdido → 409. Extra sobre la lista del
 * plan T11 (como el DELETE extra de T2): sin esta ruta el
 * cliente no podría contestar lo que el coach crea.
 */
export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!coachClientIdSchema.safeParse(params.id).success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = checkInAnswerSchema.safeParse(body);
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
    const checkIn = await answerCheckIn(
      client,
      user.id,
      params.id,
      parsed.data.answers,
    );
    return NextResponse.json({ checkIn });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
