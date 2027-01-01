import { NextResponse } from 'next/server';
import { decideRoutine } from '../../../../../lib/coach/routine-store';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';
import { routineDecisionSchema } from '../../../../../lib/validation/coach';

/** Quien entrena empieza o rechaza la rutina que le mandaron. */
export async function POST(request: Request) {
  const parsed = routineDecisionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => NextResponse.json(await decideRoutine(client, userId, parsed.data)));
}
