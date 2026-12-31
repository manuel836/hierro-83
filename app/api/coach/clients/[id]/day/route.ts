import { NextResponse } from 'next/server';
import { setCheckInDay } from '../../../../../../lib/coach/store';
import { invalidInput, withUser } from '../../../../../../lib/nutrition/route';
import { checkInDaySchema, coachClientIdSchema } from '../../../../../../lib/validation/coach';

/** El día en que el coach pide el check-in. */
export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const parsed = checkInDaySchema.safeParse(await request.json().catch(() => null));
  if (!coachClientIdSchema.safeParse(id).success || !parsed.success) return invalidInput();
  return withUser(async (client) => {
    await setCheckInDay(client, id, parsed.data.day);
    return NextResponse.json({ ok: true });
  });
}
