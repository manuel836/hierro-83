import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../../lib/programs/http';
import { finishProgram } from '../../../../../lib/programs/store';
import {
  programFinishSchema,
  programIdSchema,
} from '../../../../../lib/validation/program';

/** POST /api/programs/[id]/finish — terminar o archivar el programa. */
export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  const ids = programIdSchema.safeParse(params);
  const body: unknown = await request.json().catch(() => null);
  const parsed = programFinishSchema.safeParse(body);
  if (!ids.success || !parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    const program = await finishProgram(client, userId, ids.data.id, parsed.data.status);
    return NextResponse.json({ program });
  });
}
