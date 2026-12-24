/** Sesión y errores comunes de las rutas de programas. */
import { NextResponse } from 'next/server';
import { getServerClient } from '../db/server';
import { ApiError } from '../sessions/store';

export async function withUser(
  run: (
    client: ReturnType<typeof getServerClient>,
    userId: string,
  ) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    const client = getServerClient();
    const {
      data: { user },
    } = await client.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    return await run(client, user.id);
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json(
        { error: e.code, ...(e.details ?? {}) },
        { status: e.status },
      );
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export const invalidInput = () =>
  NextResponse.json({ error: 'invalid_input' }, { status: 400 });
