import { NextResponse } from 'next/server';
import { endAthlete, getAthlete } from '../../../../../lib/coach/store';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';
import { coachClientIdSchema } from '../../../../../lib/validation/coach';

type Props = { params: Promise<{ id: string }> };

/** Una persona que entrena: verla y terminar. Sin vínculo activo, 403. */
export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  if (!coachClientIdSchema.safeParse(id).success) return invalidInput();
  return withUser(async (client, userId) => NextResponse.json({ athlete: await getAthlete(client, userId, id) }));
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  if (!coachClientIdSchema.safeParse(id).success) return invalidInput();
  return withUser(async (client, userId) => {
    await endAthlete(client, userId, id);
    return NextResponse.json({ ok: true });
  });
}
