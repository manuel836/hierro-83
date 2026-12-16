import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sendMagicLink } from '../../../../lib/auth/magic-link';

const bodySchema = z.object({ email: z.string().email() });

/**
 * POST /api/auth/magic-link — envía el enlace de acceso por correo.
 * Sin UI de login en T0 (ruling del coordinador). Errores genéricos:
 * el cliente solo ve el código tipado, nunca el detalle interno.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  }

  // try/catch: si falta la config de Supabase (o falla el cliente),
  // el cliente solo ve el error genérico, nunca el detalle interno.
  let result;
  try {
    result = await sendMagicLink(parsed.data.email);
  } catch {
    return NextResponse.json({ error: 'send_failed' }, { status: 500 });
  }
  if (!result.ok) {
    return NextResponse.json({ error: 'send_failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
