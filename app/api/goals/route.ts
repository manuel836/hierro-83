import { NextResponse } from 'next/server';
import { deleteGoal, getGoals, saveGoal } from '../../../lib/goals/store';
import { invalidInput, withUser } from '../../../lib/nutrition/route';
import { goalSchema, liftSchema } from '../../../lib/validation/goals';

/** Las metas con cómo van. */
export async function GET() {
  return withUser(async (client, userId) => NextResponse.json(await getGoals(client, userId)));
}

/** Pone o cambia la de un levantamiento. */
export async function PUT(request: Request) {
  const body = goalSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await saveGoal(client, userId, body.data);
    return NextResponse.json(await getGoals(client, userId));
  });
}

export async function DELETE(request: Request) {
  const lift = liftSchema.safeParse(new URL(request.url).searchParams.get('lift'));
  if (!lift.success) return invalidInput();
  return withUser(async (client, userId) => {
    await deleteGoal(client, userId, lift.data);
    return NextResponse.json(await getGoals(client, userId));
  });
}
