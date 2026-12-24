import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { exerciseIdSchema } from '../../../../lib/validation/exercise';
import {
  getExercise,
  getExerciseHistory,
} from '../../../../lib/exercises/store';

/**
 * GET /api/exercises/[id] — ficha e historial propio.
 * Un ejercicio que no es visible responde 404, sin distinguir el motivo.
 */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  let client;
  try {
    client = getServerClient();
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const id = exerciseIdSchema.safeParse(params.id);
  if (!id.success) {
    return NextResponse.json({ error: 'exercise_not_found' }, { status: 404 });
  }

  try {
    const exercise = await getExercise(client, user.id, id.data);
    if (!exercise) {
      return NextResponse.json({ error: 'exercise_not_found' }, { status: 404 });
    }
    const history = await getExerciseHistory(client, user.id, id.data);
    return NextResponse.json({ exercise, history });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
