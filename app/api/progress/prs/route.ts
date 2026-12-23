import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { benchPressDisclaimer } from '../../../../lib/prs/brzycki';
import { getPrs } from '../../../../lib/prs/recompute';

const querySchema = z.object({
  exerciseId: z.string().uuid().optional(),
});

/**
 * GET /api/progress/prs — PRs del usuario (F03).
 * `?exercise_id=<uuid>` opcional para un solo ejercicio.
 * Cada PR lleva su 1RM estimado Brzycki (null en rango 11+)
 * y, si es banca, el aviso de sin pausa controlada. Errores
 * genéricos: 400 `invalid_input`, 401 `unauthorized`,
 * 500 `server_error`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    exerciseId: url.searchParams.get('exercise_id') ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  let client;
  try {
    client = getServerSupabaseClient();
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
    const prs = await getPrs(client, user.id, parsed.data.exerciseId);
    const ids = [...new Set(prs.map((pr) => pr.exerciseId))];
    const names = new Map<string, string>();
    if (ids.length > 0) {
      const { data } = await client
        .from('exercises')
        .select('id,name')
        .in('id', ids);
      for (const row of (data ?? []) as Record<string, unknown>[]) {
        names.set(String(row.id), String(row.name));
      }
    }
    return NextResponse.json({
      prs: prs.map((pr) => {
        const exerciseName = names.get(pr.exerciseId) ?? null;
        return {
          ...pr,
          exerciseName,
          benchPressDisclaimer: exerciseName
            ? benchPressDisclaimer(exerciseName)
            : null,
        };
      }),
    });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
