import { NextResponse } from 'next/server';
import { createPersonalProgram, getPlannerStart } from '../../../lib/planner/store';
import { invalidInput, withUser } from '../../../lib/programs/http';
import { plannerCreateSchema } from '../../../lib/validation/planner';

/** Lo que el cuestionario ya puede traer contestado. */
export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ start: await getPlannerStart(client, userId) }),
  );
}

/** Crea la rutina con las respuestas; el plan se calcula en el servidor. */
export async function POST(request: Request) {
  const body = plannerCreateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { program: await createPersonalProgram(client, userId, body.data) },
      { status: 201 },
    ),
  );
}
