import { NextResponse } from 'next/server';
import { swapInProgram } from '../../../../lib/planner/store';
import { invalidInput, withUser } from '../../../../lib/programs/http';
import { programSwapSchema } from '../../../../lib/validation/planner';

/** Cambia un ejercicio en los días que faltan del programa. */
export async function POST(request: Request) {
  const body = programSwapSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(await swapInProgram(client, userId, body.data)),
  );
}
