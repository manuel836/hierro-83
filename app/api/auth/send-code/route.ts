import { NextResponse } from 'next/server';
import { z } from 'zod';
import { mayTry } from '../../../../lib/auth/attempts';
import { fromOtherSite } from '../../../../lib/auth/origin';
import { sendCode } from '../../../../lib/auth/session';

const bodySchema = z.object({ email: z.string().trim().max(254).email() });

/**
 * POST /api/auth/send-code — envía el código de acceso por correo.
 * Lo usa /entrar. El cliente solo ve códigos de error genéricos.
 */
export async function POST(request: Request) {
  if (fromOtherSite(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  }
  if (!mayTry(request, 'send', parsed.data.email)) {
    return NextResponse.json({ error: 'too_many' }, { status: 429 });
  }
  try {
    if (await sendCode(parsed.data.email)) {
      return NextResponse.json({ ok: true });
    }
  } catch (error) {
    console.error('send-code:', error);
  }
  return NextResponse.json({ error: 'send_failed' }, { status: 500 });
}
