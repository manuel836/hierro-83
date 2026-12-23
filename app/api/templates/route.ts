import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';
import {
  templateCreateSchema,
  templateQuerySchema,
} from '../../../lib/validation/template';
import {
  createTemplate,
  filterTemplates,
  listTemplates,
} from '../../../lib/templates/store';

/**
 * GET /api/templates — plantillas propias (S12).
 * Query: folder, q. Errores genéricos: el cliente solo ve
 * el código tipado.
 */
export async function GET(request: Request) {
  const parsed = templateQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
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
    const rows = await listTemplates(client, user.id);
    const templates = filterTemplates(rows, parsed.data);
    const folders = [...new Set(rows.map((row) => row.folder))].sort(
      (a, b) => a.localeCompare(b, 'es'),
    );
    return NextResponse.json({ templates, folders });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/**
 * POST /api/templates — crear plantilla propia (S12).
 * user_id lo pone el servidor desde la sesión, nunca del body.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = templateCreateSchema.safeParse(body);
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
    const template = await createTemplate(client, user.id, parsed.data);
    return NextResponse.json({ template }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
