import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../../lib/programs/http';
import {
  createNextCycle,
  proposeNextCycle,
} from '../../../../../lib/programs/store';
import {
  nextCycleSchema,
  programIdSchema,
} from '../../../../../lib/validation/program';

/**
 * POST /api/programs/[id]/next-cycle. Sin máximos devuelve la propuesta
 * y no cambia nada; con `maxes` y `startedOn` crea el ciclo.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ids = programIdSchema.safeParse(params);
  const body: unknown = await request.json().catch(() => null);
  const parsed = nextCycleSchema.safeParse(body);
  if (!ids.success || !parsed.success) return invalidInput();
  const { maxes, startedOn } = parsed.data;
  return withUser(async (client, userId) => {
    if (!maxes || !startedOn) {
      return NextResponse.json(await proposeNextCycle(client, userId, ids.data.id));
    }
    const program = await createNextCycle(client, userId, ids.data.id, maxes, startedOn);
    return NextResponse.json({ program }, { status: 201 });
  });
}
