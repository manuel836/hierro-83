import { NextResponse } from 'next/server';
import { NutritionError } from '../../../lib/nutrition/errors';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { alertCancelSchema, alertRequestSchema } from '../../../lib/rest/alert';
import { NO_SESSION } from '../../../lib/rest/next';
import { cancelAlert, scheduleAlert, vapidKeys, type VapidKeys } from '../../../lib/rest/send';

function keys(): VapidKeys {
  const found = vapidKeys();
  if (!found) throw new NutritionError(503, 'not_configured');
  return found;
}

/** La clave pública con la que el teléfono se suscribe. */
export async function GET() {
  return withUser(async () => NextResponse.json({ key: keys().publicKey }));
}

/** Programa el aviso. 202: saldrá cuando acabe el descanso. */
export async function POST(request: Request) {
  const parsed = alertRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (_client, userId) => {
    keys();
    const { id, seconds, body, sessionId, subscription } = parsed.data;
    // La dirección desde donde se abrió la app: ahí está instalada.
    const origin = request.headers.get('origin');
    const path = sessionId === NO_SESSION ? '/entreno' : `/entreno/sesion#${sessionId}`;
    const url = new URL(path, origin && origin !== 'null' ? origin : request.url).href;
    await scheduleAlert(
      { id, userId, endsAt: Date.now() + seconds * 1000, body, url, subscription },
      seconds,
    );
    return NextResponse.json({ ok: true }, { status: 202 });
  });
}

export async function DELETE(request: Request) {
  const parsed = alertCancelSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (_client, userId) => {
    await cancelAlert(userId, parsed.data.id);
    return new NextResponse(null, { status: 204 });
  });
}
