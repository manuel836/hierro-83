import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { duplicateTemplate } from '../../../../../lib/templates/store';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * POST /api/templates/[id]/duplicate — duplicar plantilla propia (S12).
 * La copia se llama "<nombre> (copia)". Si no es suya, 404 genérico.
 */
export async function POST(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const parsed = paramsSchema.safeParse(params);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  let client;
  try {
    client = getServerClient();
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
    const template = await duplicateTemplate(
      client,
      user.id,
      parsed.data.id,
    );
    return NextResponse.json({ template }, { status: 201 });
  } catch (e) {
    if (e instanceof Error && e.message === 'template_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
