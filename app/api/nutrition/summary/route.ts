import { NextResponse } from 'next/server';
import { summaryQuerySchema } from '../../../../lib/validation/nutrition';
import { weekSummary } from '../../../../lib/nutrition/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';

/** GET /api/nutrition/summary?date= — media de los últimos 7 días con registro. */
export async function GET(request: Request) {
  const query = summaryQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  if (!query.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(await weekSummary(client, userId, query.data.date)),
  );
}
