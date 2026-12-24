import { NextResponse } from 'next/server';
import { withUser } from '../../../lib/nutrition/route';
import { getToday } from '../../../lib/today/store';

export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ today: await getToday(client, userId) }),
  );
}
