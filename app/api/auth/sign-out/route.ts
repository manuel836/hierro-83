import { NextResponse } from 'next/server';
import { signOut } from '../../../../lib/auth/session';

/** POST /api/auth/sign-out — cierra la sesión de este dispositivo. */
export async function POST() {
  await signOut();
  return NextResponse.json({ ok: true });
}
