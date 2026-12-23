import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';
import { deleteTemplate } from '../../../../lib/templates/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * DELETE /api/templates/[id] — borrar plantilla propia (S12).
 * La confirmación la pide la UI (TemplateCard) antes de llamar.
 * Si no es suya, 404 genérico.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: { id: string } },
) {
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  let client;
  try {
    client = getServerSupabaseClient();
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  try {
    await deleteTemplate(client, user.id, parsed.data.id);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    if (e instanceof Error && e.message === 'template_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
