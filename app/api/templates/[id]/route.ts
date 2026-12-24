import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../lib/db/server';
import {
  deleteTemplate,
  getTemplateDetail,
  updateTemplate,
} from '../../../../lib/templates/store';
import { templateCreateSchema } from '../../../../lib/validation/template';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * GET /api/templates/[id] — una plantilla propia con sus ejercicios.
 * Si no es suya, 404 genérico.
 */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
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
    const template = await getTemplateDetail(client, user.id, parsed.data.id);
    return NextResponse.json({ template });
  } catch (e) {
    if (e instanceof Error && e.message === 'template_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * PUT /api/templates/[id] — reemplazar nombre, carpeta y ejercicios.
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const parsedParams = paramsSchema.safeParse(params);
  const body: unknown = await request.json().catch(() => null);
  const parsed = templateCreateSchema.safeParse(body);
  if (!parsedParams.success || !parsed.success) {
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
    const template = await updateTemplate(
      client,
      user.id,
      parsedParams.data.id,
      parsed.data,
    );
    return NextResponse.json({ template });
  } catch (e) {
    if (e instanceof Error && e.message === 'template_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * DELETE /api/templates/[id] — borrar plantilla propia (S12).
 * La confirmación la pide la UI (TemplateCard) antes de llamar.
 * Si no es suya, 404 genérico.
 */
export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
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
    await deleteTemplate(client, user.id, parsed.data.id);
    return NextResponse.json({ deleted: true });
  } catch (e) {
    if (e instanceof Error && e.message === 'template_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
