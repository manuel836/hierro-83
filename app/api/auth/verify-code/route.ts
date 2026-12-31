import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mayTry } from '../../../../lib/auth/attempts';
import { fromOtherSite } from '../../../../lib/auth/origin';
import { signOut, verifyCode } from '../../../../lib/auth/session';
import { getServerClient } from '../../../../lib/db/server';

const bodySchema = z.object({
  email: z.string().trim().max(254).email(),
  code: z.string().trim().regex(/^\d{4,10}$/),
});

/**
 * POST /api/auth/verify-code — abre la sesión con el código recibido
 * y prepara el perfil (ensure_profile, migración 0003): sin fila en
 * `profiles`, la base rechaza todo lo que el usuario guarde.
 */
export async function POST(request: Request) {
  if (fromOtherSite(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_code' }, { status: 400 });
  }
  if (!mayTry(request, 'verify', parsed.data.email)) {
    return NextResponse.json({ error: 'too_many' }, { status: 429 });
  }
  try {
    const session = await verifyCode(parsed.data.email, parsed.data.code);
    if (session === 'invalid_code') {
      return NextResponse.json({ error: session }, { status: 400 });
    }
    if (session === 'too_many_attempts') {
      return NextResponse.json({ error: session }, { status: 429 });
    }
    const { error } = await getServerClient(session).rpc('ensure_profile');
    if (!error) return NextResponse.json({ ok: true });
    console.error('verify-code: ensure_profile falló', error.message);
  } catch (error) {
    console.error('verify-code:', error);
  }
  // Una sesión sin perfil no puede guardar nada: mejor no dejarla abierta.
  await signOut();
  return NextResponse.json({ error: 'server_error' }, { status: 500 });
}
