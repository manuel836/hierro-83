import { NextResponse } from 'next/server';
import { withUser } from '../../../../lib/programs/http';
import { getMaxes } from '../../../../lib/programs/store';

/** GET /api/programs/maxes — 1RM estimado reciente de cada levantamiento. */
export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ maxes: await getMaxes(client, userId) }),
  );
}
