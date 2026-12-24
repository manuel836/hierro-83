import { NextResponse } from 'next/server';
import { logMenuMeal } from '../../../../../lib/nutriplan/store';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';
import { nutriMealLogSchema } from '../../../../../lib/validation/nutriplan';

/** Registra en el diario una comida del menú. */
export async function POST(request: Request) {
  const body = nutriMealLogSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { logged: await logMenuMeal(client, userId, body.data) },
      { status: 201 },
    ),
  );
}
