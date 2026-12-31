import { NextResponse } from 'next/server';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import { toLocalDate } from '../../../../lib/stats/calendar';
import { waterAnswersSchema } from '../../../../lib/validation/wellbeing';
import { deleteWaterProfile, readWaterGoal, setWaterProfile } from '../../../../lib/wellbeing/store';

const today = () => toLocalDate(new Date());

/** Su meta de agua y de qué sale: `{ answers, plan, weightKg, goal }`. */
export async function GET() {
  return withUser(async (client, userId) => {
    const { answers, plan, weightKg, goal } = await readWaterGoal(client, userId, today());
    return NextResponse.json({ answers, plan, weightKg, goal });
  });
}

/** Guarda lo que contestó. */
export async function PUT(request: Request) {
  const body = waterAnswersSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) => {
    const answers = await setWaterProfile(client, userId, body.data);
    const { goal } = await readWaterGoal(client, userId, today());
    return NextResponse.json({ answers, goal });
  });
}

/** Vuelve a la meta automática. */
export async function DELETE() {
  return withUser(async (client, userId) => {
    await deleteWaterProfile(client, userId);
    const { goal } = await readWaterGoal(client, userId, today());
    return NextResponse.json({ goal });
  });
}
