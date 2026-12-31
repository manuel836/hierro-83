import { NextResponse } from 'next/server';
import { z } from 'zod';
import { giveBack, mayTry } from '../../../../lib/auth/attempts';
import { openSession, refused } from '../../../../lib/auth/open';
import { fromOtherSite } from '../../../../lib/auth/origin';
import { passwordProblem } from '../../../../lib/auth/password';
import { setPassword } from '../../../../lib/auth/session';

const bodySchema = z.object({
  email: z.string().trim().max(254).email(),
  // Pegado del correo puede traer espacios o guiones.
  code: z.string().transform((text) => text.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\d{4,10}$/)),
  password: z.string(),
});

/**
 * POST /api/auth/verify-code — pone la contraseña nueva con el código
 * recibido y abre la sesión con ella.
 */
export async function POST(request: Request) {
  if (fromOtherSite(request)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    // La versión anterior de la app no la manda: su código no está mal.
    if (parsed.error.issues.some((issue) => issue.path[0] === 'password')) {
      return NextResponse.json({ error: 'outdated' }, { status: 400 });
    }
    return NextResponse.json({ error: 'invalid_code' }, { status: 400 });
  }
  const { email, code, password } = parsed.data;
  // Antes de gastar el código.
  if (passwordProblem(password, email)) {
    return NextResponse.json({ error: 'weak_password' }, { status: 400 });
  }
  if (!mayTry(request, 'verify', email)) {
    return NextResponse.json({ error: 'too_many' }, { status: 429 });
  }
  let saved: Awaited<ReturnType<typeof setPassword>> = 'down';
  try {
    saved = await setPassword(email, code, password);
  } catch (error) {
    console.error('verify-code:', error);
  }
  if (saved !== 'saved') {
    if (saved === 'busy' || saved === 'down') giveBack(request, 'verify', email);
    return refused(saved);
  }
  const opened = await openSession(email, password);
  if (opened === 'ok') return NextResponse.json({ ok: true });
  if (opened === 'busy' || opened === 'down') giveBack(request, 'verify', email);
  // La contraseña ya cambió: solo falta entrar con ella.
  return NextResponse.json({ error: 'saved' }, { status: 502 });
}
