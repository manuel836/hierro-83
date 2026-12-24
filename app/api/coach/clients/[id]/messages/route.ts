import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../../../lib/db/server';
import { ApiError } from '../../../../../../lib/sessions/store';
import { listMessages, sendMessage } from '../../../../../../lib/coach/messages';
import {
  coachClientIdSchema,
  messageBodySchema,
} from '../../../../../../lib/validation/coach';

/**
 * GET/POST /api/coach/clients/[id]/messages — mensajería
 * coach↔cliente (F07). `[id]` es la otra parte: si quien
 * llama es el coach, es su cliente; si es el cliente, es su
 * coach. Sin relación activa → 403. El sender_id lo pone el
 * servidor desde la sesión.
 */
async function getClientAndUser() {
  let client;
  try {
    client = getServerClient();
  } catch {
    return { error: 'server_error' as const, status: 500 };
  }
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return { error: 'unauthorized' as const, status: 401 };
  return { client, user };
}

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!coachClientIdSchema.safeParse(params.id).success) {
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
    const messages = await listMessages(
      resolved.client,
      resolved.user.id,
      params.id,
    );
    return NextResponse.json({ messages });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!coachClientIdSchema.safeParse(params.id).success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = messageBodySchema.safeParse(body);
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
    const message = await sendMessage(
      resolved.client,
      resolved.user.id,
      params.id,
      parsed.data.body,
    );
    return NextResponse.json({ message }, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
