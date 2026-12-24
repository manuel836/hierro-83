import { NextResponse } from 'next/server';
import { savedMealCreateSchema } from '../../../lib/validation/meal';
import { createSavedMeal, listSavedMeals } from '../../../lib/nutrition/meals';
import { invalidInput, withUser } from '../../../lib/nutrition/route';

export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json({ meals: await listSavedMeals(client, userId) }),
  );
}

export async function POST(request: Request) {
  const body = savedMealCreateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { meal: await createSavedMeal(client, userId, body.data) },
      { status: 201 },
    ),
  );
}
