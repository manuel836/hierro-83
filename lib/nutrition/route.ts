import { NextResponse } from 'next/server';
import { getServerClient } from '../db/server';
import { NutritionError } from './errors';

type Client = ReturnType<typeof getServerClient>;

/** Sesión + errores genéricos para las rutas de nutrición y alimentos. */
export async function withUser(
  run: (client: Client, userId: string) => Promise<NextResponse>,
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
    if (e instanceof NutritionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export function invalidInput(): NextResponse {
  return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
}
