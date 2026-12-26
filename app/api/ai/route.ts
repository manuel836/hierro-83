import { NextResponse } from 'next/server';
import { aiReady } from '../../../lib/ai/models';
import { getAiAccess, setAiAccess } from '../../../lib/ai/store';
import { NutritionError } from '../../../lib/nutrition/errors';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { aiAccessSchema } from '../../../lib/validation/ai';

/** GET /api/ai — si hay ayuda con IA y si la persona la aceptó. */
export async function GET() {
  return withUser(async (client, userId) => {
    // Sin claves no se pregunta a la base: la app puede publicarse antes que su tabla.
    if (!aiReady()) return NextResponse.json({ available: false, allowed: false, minor: false });
    return NextResponse.json({ available: true, ...(await getAiAccess(client, userId)) });
  });
}

/** PUT /api/ai — aceptar o apagar. */
export async function PUT(request: Request) {
  const parsed = aiAccessSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    const { allowed } = parsed.data;
    if (allowed && (await getAiAccess(client, userId)).minor) throw new NutritionError(403, 'ai_minor');
    await setAiAccess(client, userId, allowed);
    return NextResponse.json({ available: aiReady(), allowed, minor: false });
  });
}
