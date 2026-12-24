import { NextResponse } from 'next/server';
import { addTicket } from '../../../../lib/market/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { shopTicketSchema } from '../../../../lib/validation/market';

/** POST /api/market/ticket — guardar los precios de un ticket ya revisado. */
export async function POST(request: Request) {
  const body = shopTicketSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ prices: await addTicket(client, userId, body.data) }, { status: 201 }),
  );
}
