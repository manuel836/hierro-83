import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getServerClient } from '../../../../../lib/db/server';
import { takeRequest } from '../../../../../lib/limits/store';
import { NutritionError } from '../../../../../lib/nutrition/errors';
import { PHOTOS_BUCKET } from '../../../../../lib/storage/s3';
import {
  PHOTO_MAX_BYTES,
  photoUploadSchema,
} from '../../../../../lib/validation/weight';

/**
 * POST /api/progress/photos/upload — permiso firmado de 15 min para
 * que el navegador suba UNA foto directo al almacenamiento. La ruta
 * la decide el servidor, dentro de la carpeta del usuario.
 */
export async function POST(request: Request) {
  const parsed = photoUploadSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const { logDate, side, contentType } = parsed.data;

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
    await takeRequest(client, 'upload');
  } catch (e) {
    if (e instanceof NutritionError) {
      return NextResponse.json({ error: e.code }, { status: e.status });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }

  const extension = contentType === 'image/png' ? 'png' : 'jpg';
  const storagePath = `${user.id}/${logDate}/${side}-${randomUUID()}.${extension}`;
  const { data, error } = await client.storage
    .from(PHOTOS_BUCKET)
    .createSignedUpload(storagePath, { contentType, maxBytes: PHOTO_MAX_BYTES });
  if (error || !data) {
    console.error('photos/upload: no se pudo firmar', error);
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
  return NextResponse.json(
    { url: data.signedUrl, fields: data.fields, storagePath },
    { status: 201 },
  );
}
