import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../lib/programs/http';
import { getProgram } from '../../../../lib/programs/store';
import { programIdSchema } from '../../../../lib/validation/program';

/** GET /api/programs/[id] — programa con sus días y el estado de cada uno. */
export async function GET(
  _request: Request,
  { params }: { params: { id: string } },
) {
  const parsed = programIdSchema.safeParse(params);
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(await getProgram(client, userId, parsed.data.id)),
  );
}
