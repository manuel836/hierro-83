import { NextResponse } from 'next/server';
import { calculatorsQuerySchema } from '../../../lib/validation/calculators';
import {
  BAR_KG,
  DEFAULT_PLATES_KG,
  platesFor,
  tdeeMifflin,
  tdeePresets,
  warmupSets,
} from '../../../lib/calculators/calculators';
import { estimateOneRepMax } from '../../../lib/prs/brzycki';

/**
 * GET /api/calculators — cálculo puro, sin sesión ni Supabase.
 * type=plates (weightKg, barKg?) | tdee (age, heightCm, weightKg,
 * sex?, activity?) | 1rm (weightKg, reps) | warmup (oneRmKg).
 * Errores genéricos: 400 `invalid_input`.
 */
export async function GET(request: Request) {
  const params = Object.fromEntries(
    new URL(request.url).searchParams.entries(),
  );
  const parsed = calculatorsQuerySchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const query = parsed.data;
  switch (query.type) {
    case 'plates':
      return NextResponse.json({
        plates: platesFor(
          query.weightKg,
          DEFAULT_PLATES_KG,
          query.barKg ?? BAR_KG,
        ),
        barKg: query.barKg ?? BAR_KG,
      });
    case 'tdee': {
      const tdee = tdeeMifflin(query);
      return NextResponse.json({ tdee, presets: tdeePresets(tdee) });
    }
    case '1rm':
      return NextResponse.json({
        oneRepMax: estimateOneRepMax(query.weightKg, query.reps),
      });
    case 'warmup':
      return NextResponse.json({ sets: warmupSets(query.oneRmKg) });
  }
}
