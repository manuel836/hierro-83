import { NextResponse } from 'next/server';
import { getDesk, sendRoutine, withdrawRoutine } from '../../../../../../lib/coach/routine-store';
import { invalidInput, withUser } from '../../../../../../lib/nutrition/route';
import { coachClientIdSchema, routineSendSchema } from '../../../../../../lib/validation/coach';

type Props = { params: Promise<{ id: string }> };

/** La rutina de una persona que entrena: armarla, mandarla y retirarla. */
export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  if (!coachClientIdSchema.safeParse(id).success) return invalidInput();
  return withUser(async (client, userId) => NextResponse.json({ desk: await getDesk(client, userId, id) }));
}

export async function POST(request: Request, props: Props) {
  const { id } = await props.params;
  const parsed = routineSendSchema.safeParse(await request.json().catch(() => null));
  if (!coachClientIdSchema.safeParse(id).success || !parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    await sendRoutine(client, userId, id, parsed.data);
    return NextResponse.json({ ok: true }, { status: 201 });
  });
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  if (!coachClientIdSchema.safeParse(id).success) return invalidInput();
  return withUser(async (client, userId) => {
    await withdrawRoutine(client, userId, id);
    return NextResponse.json({ ok: true });
  });
}
