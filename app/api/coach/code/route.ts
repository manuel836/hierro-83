import { NextResponse } from 'next/server';
import { getCode } from '../../../../lib/coach/store';
import { withUser } from '../../../../lib/nutrition/route';

export async function GET() {
  return withUser(async (client) => NextResponse.json({ code: await getCode(client) }));
}

/** Cambia el código: el anterior deja de servir. */
export async function POST() {
  return withUser(async (client) => NextResponse.json({ code: await getCode(client, true) }));
}
