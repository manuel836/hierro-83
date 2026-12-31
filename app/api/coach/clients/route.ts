import { NextResponse } from 'next/server';
import { listAthletes } from '../../../../lib/coach/store';
import { withUser } from '../../../../lib/nutrition/route';

/** A quiénes entrena. */
export async function GET() {
  return withUser(async (client, userId) => NextResponse.json({ clients: await listAthletes(client, userId) }));
}
