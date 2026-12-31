import { NextResponse } from 'next/server';
import { z } from 'zod';
import { giveBack, mayTry } from '../../../../lib/auth/attempts';
import { openSession, refused } from '../../../../lib/auth/open';
import { fromOtherSite } from '../../../../lib/auth/origin';

const bodySchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(128),
});

/** POST /api/auth/enter — entra con correo y contraseña. */
export async function POST(request: Request) {
  if (fromOtherSite(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const badEmail = parsed.error.issues.some((issue) => issue.path[0] !== 'password');
    return NextResponse.json({ error: badEmail ? 'invalid_email' : 'wrong_login' }, { status: 400 });
  }
  const { email, password } = parsed.data;
  if (!mayTry(request, 'enter', email)) {
    return NextResponse.json({ error: 'too_many' }, { status: 429 });
  }
  const opened = await openSession(email, password);
  if (opened === 'ok') return NextResponse.json({ ok: true });
  if (opened === 'busy' || opened === 'down') giveBack(request, 'enter', email);
  return refused(opened);
}
