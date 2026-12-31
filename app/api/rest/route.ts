import { NextResponse } from 'next/server';
import { withUser } from '../../../lib/nutrition/route';
import { getRest } from '../../../lib/wellbeing/store';

/** GET /api/rest — sus últimas noches y el agua de hoy: `{ rest }`. */
export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ rest: await getRest(client, userId) }),
  );
}
