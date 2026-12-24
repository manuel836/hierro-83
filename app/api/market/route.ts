import { NextResponse } from 'next/server';
import { getShopping, savePrefs } from '../../../lib/market/store';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { shopPrefsSchema } from '../../../lib/validation/market';

/** Preferencias de compra y precios anotados. */
export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json(await getShopping(client, userId)),
  );
}

export async function PUT(request: Request) {
  const body = shopPrefsSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ prefs: await savePrefs(client, userId, body.data) }),
  );
}
