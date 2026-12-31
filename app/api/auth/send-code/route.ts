import { NextResponse } from 'next/server';
import { z } from 'zod';
import { giveBack, mayTry } from '../../../../lib/auth/attempts';
import { refused } from '../../../../lib/auth/open';
import { fromOtherSite } from '../../../../lib/auth/origin';
import { sendCode } from '../../../../lib/auth/session';

const bodySchema = z.object({
  email: z.string().trim().max(254).email(),
  kind: z.enum(['new', 'reset']).default('reset'),
});

/**
 * POST /api/auth/send-code — envía el código para crear o cambiar la contraseña.
 * Lo usa /entrar. El cliente solo ve códigos de error genéricos.
 */
export async function POST(request: Request) {
  if (fromOtherSite(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  }
  const { email, kind } = parsed.data;
  if (!mayTry(request, 'send', email)) {
    return NextResponse.json({ error: 'too_many' }, { status: 429 });
  }
  let sent: Awaited<ReturnType<typeof sendCode>> = 'down';
  try {
    sent = await sendCode(email, kind);
  } catch (error) {
    console.error('send-code:', error);
  }
  if (sent === 'sent') return NextResponse.json({ ok: true });
  giveBack(request, 'send', email);
  return refused(sent);
}
