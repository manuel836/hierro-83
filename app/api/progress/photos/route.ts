import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../lib/db/server';
import { isOwnPath } from '../../../../lib/storage/s3';
import { photoSchema } from '../../../../lib/validation/weight';
import { addPhoto, listPhotos } from '../../../../lib/weight/store';

/**
 * GET /api/progress/photos — fotos con URLs firmadas de 15 min.
 * POST /api/progress/photos — guardar los metadatos de una foto
 * ya subida (bucket `progress-photos`). El navegador la sube antes
 * con el permiso de /api/progress/photos/upload; esta ruta solo
 * registra la fila. Extra fuera de la lista del plan T7
 * (que solo lista la página y las dos rutas de peso): la página
 * de progreso necesita una ruta para las fotos.
 * Errores genéricos: 400 `invalid_input`, 401 `unauthorized`,
 * 500 `server_error`.
 */
export async function GET() {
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
    const photos = await listPhotos(client, user.id);
    return NextResponse.json({ photos });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const parsed = photoSchema.safeParse(body);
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

  if (!isOwnPath(user.id, parsed.data.storagePath)) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }

  try {
    const photo = await addPhoto(client, user.id, parsed.data);
    return NextResponse.json({ photo }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
