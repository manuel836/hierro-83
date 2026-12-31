import { NextResponse } from 'next/server';
import { requestedCopy } from '../../../../lib/backup/route';
import { restore } from '../../../../lib/backup/store';
import { takeRequest } from '../../../../lib/limits/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { backupGroupsSchema } from '../../../../lib/validation/backup';

export const maxDuration = 60;

/** Agrega lo que falta de los grupos escogidos: `?groups=entrenos,comida`. */
export async function POST(request: Request) {
  const groups = backupGroupsSchema.safeParse(new URL(request.url).searchParams.get('groups'));
  if (!groups.success) return invalidInput();
  return withUser(async (client, userId) => {
    await takeRequest(client, 'restore');
    return NextResponse.json(await restore(client, userId, await requestedCopy(request, userId), groups.data));
  });
}
