import { NextResponse } from 'next/server';
import { requestedCopy } from '../../../../lib/backup/route';
import { compare } from '../../../../lib/backup/store';
import { takeRequest } from '../../../../lib/limits/store';
import { withUser } from '../../../../lib/nutrition/route';

export const maxDuration = 60;

/** Cuánto falta de cada grupo. No cambia nada. */
export async function POST(request: Request) {
  return withUser(async (client, userId) => {
    await takeRequest(client, 'restore');
    return NextResponse.json(await compare(client, userId, await requestedCopy(request, userId)));
  });
}
