import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../lib/programs/http';
import { activeOf, listRows } from '../../../lib/programs/store';
import { weekDecideSchema, weekSubmitSchema } from '../../../lib/validation/weekly';
import { briefWeek, decideWeek, getWeek, submitWeek } from '../../../lib/weekly/store';

/** La revisión de la semana, entreno y comida juntos. `?brief`: solo en qué va, para el aviso. */
export async function GET(request: Request) {
  const brief = new URL(request.url).searchParams.has('brief');
  return withUser(async (client, userId) => {
    if (!brief) return NextResponse.json({ review: await getWeek(client, userId) });
    const program = activeOf(await listRows(client, userId));
    return NextResponse.json({ review: (await briefWeek(client, userId, program)).review });
  });
}

/** Contesta el cuestionario y recibe las propuestas. */
export async function POST(request: Request) {
  const body = weekSubmitSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ review: await submitWeek(client, userId, body.data) }, { status: 201 }),
  );
}

/** Aplica solo lo aceptado; una lista vacía deja esa parte igual. */
export async function PATCH(request: Request) {
  const body = weekDecideSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ review: await decideWeek(client, userId, body.data) }),
  );
}
