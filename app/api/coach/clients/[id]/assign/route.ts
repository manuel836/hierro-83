import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../../../lib/db/server';
import { ApiError } from '../../../../../../lib/sessions/store';
import {
  assignNutritionTarget,
  assignProgram,
} from '../../../../../../lib/coach/store';
import {
  assignBodySchema,
  coachClientIdSchema,
} from '../../../../../../lib/validation/coach';

/**
 * POST /api/coach/clients/[id]/assign — el coach activo
 * asigna un programa y/o un objetivo de nutrición al
 * cliente (S18, F07). Body: { program?: { name, weeks },
 * target?: { applies_to?, kcal, protein_g, carbs_g, fat_g } },
 * al menos uno de los dos. Sin relación activa → 403.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!coachClientIdSchema.safeParse(params.id).success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = assignBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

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

  try {
    const result: Record<string, unknown> = {};
    if (parsed.data.program) {
      result.program = await assignProgram(
        client,
        user.id,
        params.id,
        parsed.data.program,
      );
    }
    if (parsed.data.target) {
      result.target = await assignNutritionTarget(
        client,
        user.id,
        params.id,
        parsed.data.target,
      );
    }
    return NextResponse.json(result, { status: 201 });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
