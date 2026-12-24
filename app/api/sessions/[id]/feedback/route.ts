import { NextResponse } from 'next/server';
import { z } from 'zod';
import { invalidInput, withUser } from '../../../../../lib/programs/http';
import { saveSessionFeedback } from '../../../../../lib/sessions/store';
import { sessionFeedbackSchema } from '../../../../../lib/validation/planner';

/** Cómo se sintió el entreno. Se puede corregir; no cambia las series. */
export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string }> },
) {
  const id = z.uuid().safeParse((await props.params).id);
  const body = sessionFeedbackSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await saveSessionFeedback(client, userId, id.data, body.data.feedback);
    return NextResponse.json({ ok: true });
  });
}
