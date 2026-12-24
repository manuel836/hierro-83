import { NextResponse } from 'next/server';
import {
  decideNutriReview,
  getNutriReview,
  submitNutriReview,
} from '../../../../../../lib/nutriplan/store';
import { invalidInput, withUser } from '../../../../../../lib/nutrition/route';
import {
  nutriPlanIdSchema,
  nutriReviewDecideSchema,
  nutriReviewSubmitSchema,
} from '../../../../../../lib/validation/nutriplan';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Context) {
  const ids = nutriPlanIdSchema.safeParse(await props.params);
  if (!ids.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ review: await getNutriReview(client, userId, ids.data.id) }),
  );
}

/** Responde la revisión de una semana y recibe sugerencias. */
export async function POST(request: Request, props: Context) {
  const ids = nutriPlanIdSchema.safeParse(await props.params);
  const body = nutriReviewSubmitSchema.safeParse(await request.json().catch(() => null));
  if (!ids.success || !body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { review: await submitNutriReview(client, userId, ids.data.id, body.data) },
      { status: 201 },
    ),
  );
}

/** Aplica solo lo aceptado; una lista vacía deja el plan igual. */
export async function PATCH(request: Request, props: Context) {
  const ids = nutriPlanIdSchema.safeParse(await props.params);
  const body = nutriReviewDecideSchema.safeParse(await request.json().catch(() => null));
  if (!ids.success || !body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({
      review: await decideNutriReview(client, userId, ids.data.id, body.data),
    }),
  );
}
