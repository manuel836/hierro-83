import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { dateParamSchema } from '../../../../lib/validation/nutrition';
import { listDayLogs } from '../../../../lib/nutrition/store';
import { dayStatus, sumDayTotals } from '../../../../lib/nutrition/totals';
import { getTarget } from '../../../../lib/foods/store';

/**
 * GET /api/nutrition/[date] — diario de un día (S14, F02).
 * Devuelve los registros con el nombre del alimento, los
 * totales del día, el objetivo y el estado (under / on-target /
 * over / empty). Un día sin registros es empty, nunca 0 kcal
 * como estado: los totales sí son cero, el estado dice que no
 * hay registros. Errores genéricos: el cliente solo ve el
 * código tipado.
 */
export async function GET(
  _request: Request,
  { params }: { params: { date: string } },
) {
  const parsed = dateParamSchema.safeParse(params.date);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const date = parsed.data;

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
    const logs = await listDayLogs(client, user.id, date);
    const totals = sumDayTotals(logs);
    const target = await getTarget(client, user.id, 'default');
    const status = dayStatus(totals, target);
    return NextResponse.json({ date, logs, totals, target, status });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
