import { NextResponse } from 'next/server';
import { listLinkMessages, sendMessage } from '../../../../../../lib/coach/messages';
import { athleteLink } from '../../../../../../lib/coach/store';
import { invalidInput, withUser } from '../../../../../../lib/nutrition/route';
import { coachClientIdSchema, messageBodySchema } from '../../../../../../lib/validation/coach';

type Props = { params: Promise<{ id: string }> };

/** El coach con quien entrena. Sin vínculo activo, 403. */
export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  if (!coachClientIdSchema.safeParse(id).success) return invalidInput();
  return withUser(async (client, userId) => {
    const link = await athleteLink(client, userId, id);
    return NextResponse.json({ messages: await listLinkMessages(client, userId, link.id) });
  });
}

export async function POST(request: Request, props: Props) {
  const { id } = await props.params;
  const parsed = messageBodySchema.safeParse(await request.json().catch(() => null));
  if (!coachClientIdSchema.safeParse(id).success || !parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    const link = await athleteLink(client, userId, id);
    const message = await sendMessage(client, userId, link.id, parsed.data);
    return NextResponse.json({ message }, { status: 201 });
  });
}
