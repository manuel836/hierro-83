import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../../../../lib/programs/http';
import { startProgramDay } from '../../../../../../../lib/programs/store';
import {
  programDaySchema,
  programStartSchema,
} from '../../../../../../../lib/validation/program';

/**
 * POST /api/programs/[id]/days/[dayId]/start — empezar el entreno del día.
 * 409 `active_session_exists` (con sessionId) si hay una sesión en curso.
 */
export async function POST(
  request: Request,
  props: { params: Promise<{ id: string; dayId: string }> }
) {
  const params = await props.params;
  const ids = programDaySchema.safeParse(params);
  const body: unknown = await request.json().catch(() => null);
  const parsed = programStartSchema.safeParse(body);
  if (!ids.success || !parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    const result = await startProgramDay(
      client,
      userId,
      ids.data.id,
      ids.data.dayId,
      parsed.data.clientId,
    );
    return NextResponse.json(result, { status: 201 });
  });
}
