import { NextResponse } from 'next/server';
import { shelfFor } from '../../../lib/backup/route';
import { makeBackup } from '../../../lib/backup/store';
import { withUser } from '../../../lib/nutrition/route';

export const maxDuration = 60;

/** Los días que tienen copia, del más nuevo al más viejo. */
export async function GET() {
  return withUser(async (_client, userId) =>
    NextResponse.json(
      { days: await shelfFor(userId).days() },
      { headers: { 'Cache-Control': 'no-store' } },
    ),
  );
}

/** Hace la de hoy, si falta. */
export async function POST() {
  return withUser(async (client, userId) =>
    NextResponse.json(await makeBackup(client, userId, shelfFor(userId))),
  );
}
