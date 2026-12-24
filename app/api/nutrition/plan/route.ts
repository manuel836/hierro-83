import { NextResponse } from 'next/server';
import {
  createNutriPlan,
  getNutriPlan,
  markNutriFood,
  stopNutriPlan,
} from '../../../../lib/nutriplan/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import {
  nutriCreateSchema,
  nutriMarkSchema,
  nutriStopSchema,
} from '../../../../lib/validation/nutriplan';

/** El plan activo y lo que el cuestionario puede traer contestado. */
export async function GET() {
  return withUser(async (client, userId) =>
    NextResponse.json(await getNutriPlan(client, userId)),
  );
}

/** Crea el plan con las respuestas; las metas se calculan en el servidor. */
export async function POST(request: Request) {
  const body = nutriCreateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { plan: await createNutriPlan(client, userId, body.data) },
      { status: 201 },
    ),
  );
}

/** Deja el plan activo; las metas del diario se quedan como están. */
export async function DELETE(request: Request) {
  const body = nutriStopSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await stopNutriPlan(client, userId, body.data.planId);
    return NextResponse.json({ plan: null });
  });
}

/** Marca un alimento como no disponible, excluido o favorito. */
export async function PATCH(request: Request) {
  const body = nutriMarkSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json({ plan: await markNutriFood(client, userId, body.data) }),
  );
}
