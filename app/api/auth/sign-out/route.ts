import { NextResponse } from 'next/server';
import { fromOtherSite } from '../../../../lib/auth/origin';
import { signOut } from '../../../../lib/auth/session';

/** POST /api/auth/sign-out — cierra la sesión de este dispositivo. */
export async function POST(request: Request) {
  if (fromOtherSite(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  await signOut();
  return NextResponse.json({ ok: true });
}
