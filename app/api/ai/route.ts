import { NextResponse } from 'next/server';
import { aiKeys } from '../../../lib/ai/cloudflare';
import { hasAiAccess, setAiAccess } from '../../../lib/ai/store';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { aiAccessSchema } from '../../../lib/validation/ai';

/** GET /api/ai — si hay ayuda con IA y si la persona la aceptó. */
export async function GET() {
  return withUser(async (client, userId) => {
    // Sin claves no se pregunta a la base: la app puede publicarse antes que su tabla.
    const available = aiKeys() !== null;
    return NextResponse.json({ available, allowed: available && (await hasAiAccess(client, userId)) });
  });
}

/** PUT /api/ai — aceptar o apagar. */
export async function PUT(request: Request) {
  const parsed = aiAccessSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    await setAiAccess(client, userId, parsed.data.allowed);
    return NextResponse.json({ available: aiKeys() !== null, allowed: parsed.data.allowed });
  });
}
