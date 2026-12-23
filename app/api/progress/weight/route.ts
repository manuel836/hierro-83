import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { weightQuerySchema } from '../../../../lib/validation/weight';
import {
  listMeasurements,
  listPhotos,
  listWeightPoints,
} from '../../../../lib/weight/store';
import {
  GOAL_WEIGHT_KG,
  START_WEIGHT_KG,
  progressToGoal,
  rollingMean7,
  weeklyMean,
} from '../../../../lib/weight/weight';

/**
 * GET /api/progress/weight — tendencia de peso (F05).
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD` opcional. Devuelve los
 * puntos, la media móvil de 7 días, la media de los últimos
 * 7 días (excluye días sin pesaje, nunca cero), la meta
 * 83 kg, el punto de partida 90 kg y el avance, más las
 * medidas y las fotos (con URLs firmadas de 15 min).
 * Errores genéricos: 400 `invalid_input`, 401 `unauthorized`,
 * 500 `server_error`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = weightQuerySchema.safeParse({
    from: url.searchParams.get('from') ?? undefined,
    to: url.searchParams.get('to') ?? undefined,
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
    const range = parsed.data;
    const points = await listWeightPoints(client, user.id, range);
    const withMean = rollingMean7(points);
    const latest = points[points.length - 1] ?? null;
    // Media de los últimos 7 días: solo los puntos dentro de
    // los 7 días previos al último pesaje; los días sin pesaje
    // no aparecen y no cuentan.
    const lastDay = latest ? new Date(`${latest.logDate}T12:00:00Z`) : null;
    const recent =
      lastDay === null
        ? []
        : points.filter((p) => {
            const d = new Date(`${p.logDate}T12:00:00Z`);
            const diffDays =
              (lastDay.getTime() - d.getTime()) / 86_400_000;
            return diffDays >= 0 && diffDays < 7;
          });
    const measurements = await listMeasurements(client, user.id, range);
    const photos = await listPhotos(client, user.id);
    return NextResponse.json({
      points: withMean,
      mean7: weeklyMean(recent.map((p) => p.weightKg)),
      daysCounted: recent.length,
      latest,
      goalKg: GOAL_WEIGHT_KG,
      startKg: START_WEIGHT_KG,
      progressPct:
        latest === null
          ? 0
          : progressToGoal(START_WEIGHT_KG, latest.weightKg, GOAL_WEIGHT_KG),
      measurements,
      photos,
    });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
