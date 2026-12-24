import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { dateParamSchema } from '../../../../lib/validation/nutrition';
import { listDayLogs, suggestDayType } from '../../../../lib/nutrition/store';
import { dayStatus, sumDayTotals } from '../../../../lib/nutrition/totals';
import { getTargets } from '../../../../lib/foods/store';

/**
 * GET /api/nutrition/[date] — diario de un día (S14, F02).
 * Devuelve los registros con el nombre del alimento, los
 * totales del día, el objetivo del tipo de día que toca (dayType) y
 * el estado (under / on-target / over / empty). Un día sin registros es empty, nunca 0 kcal
 * como estado: los totales sí son cero, el estado dice que no
 * hay registros. Errores genéricos: el cliente solo ve el
 * código tipado.
 */
export async function GET(_request: Request, props: { params: Promise<{ date: string }> }) {
  const params = await props.params;
  const parsed = dateParamSchema.safeParse(params.date);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const date = parsed.data;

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
    const logs = await listDayLogs(client, user.id, date);
    const totals = sumDayTotals(logs);
    const [targets, dayType] = await Promise.all([
      getTargets(client, user.id),
      suggestDayType(client, user.id, date),
    ]);
    const target = targets[dayType];
    const status = dayStatus(totals, target);
    return NextResponse.json({ date, logs, totals, target, status, dayType });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
