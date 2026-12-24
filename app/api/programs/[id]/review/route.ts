import { NextResponse } from 'next/server';
import { decideReview, getReview, submitReview } from '../../../../../lib/planner/store';
import { invalidInput, withUser } from '../../../../../lib/programs/http';
import { reviewDecideSchema, reviewSubmitSchema } from '../../../../../lib/validation/planner';
import { programIdSchema } from '../../../../../lib/validation/program';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Context) {
  const ids = programIdSchema.safeParse(await props.params);
  if (!ids.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ review: await getReview(client, userId, ids.data.id) }),
  );
}

/** Responde la revisión de una semana y recibe sugerencias. */
export async function POST(request: Request, props: Context) {
  const ids = programIdSchema.safeParse(await props.params);
  const body = reviewSubmitSchema.safeParse(await request.json().catch(() => null));
  if (!ids.success || !body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { review: await submitReview(client, userId, ids.data.id, body.data) },
      { status: 201 },
    ),
  );
}

/** Aplica solo lo aceptado; una lista vacía deja el plan igual. */
export async function PATCH(request: Request, props: Context) {
  const ids = programIdSchema.safeParse(await props.params);
  const body = reviewDecideSchema.safeParse(await request.json().catch(() => null));
  if (!ids.success || !body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({
      review: await decideReview(client, userId, ids.data.id, body.data),
    }),
  );
}
