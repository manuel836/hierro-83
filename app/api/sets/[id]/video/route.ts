import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import { takeRequest } from '../../../../../lib/limits/store';
import { NutritionError } from '../../../../../lib/nutrition/errors';
import {
  requestSetVideoUpload,
  videoUploadSchema,
} from '../../../../../lib/video/video';

/**
 * POST /api/sets/[id]/video — pide la subida de un vídeo para
 * una serie propia: valida MP4 ≤ 100 MB, genera la URL firmada
 * de subida (15 min) y registra la ruta en `sets.video_url`.
 * Errores genéricos: 400 `invalid_input`, 401 `unauthorized`,
 * 404 `not_found` (serie ajena o inexistente), 500 `server_error`.
 */
const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (!paramsSchema.safeParse(params).success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const parsed = videoUploadSchema.safeParse(body);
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
    await takeRequest(client, 'upload');
    const result = await requestSetVideoUpload(
      client,
      user.id,
      params.id,
      parsed.data,
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof NutritionError) {
      return NextResponse.json({ error: err.code }, { status: err.status });
    }
    if (err instanceof Error && err.message === 'set_not_found') {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    if (err instanceof Error && err.message === 'invalid_video') {
      return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
