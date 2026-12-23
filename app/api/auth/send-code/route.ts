import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sendCode } from '../../../../lib/auth/session';

const bodySchema = z.object({ email: z.string().trim().email() });

/**
 * POST /api/auth/send-code — envía el código de acceso por correo.
 * Lo usa /entrar. El cliente solo ve códigos de error genéricos.
 */
export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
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
