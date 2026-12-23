import { NextResponse } from 'next/server';
import { getServerClient } from '../../../lib/db/server';
import { ApiError } from '../../../lib/sessions/store';
import { signOut } from '../../../lib/auth/session';
import {
  deleteMe,
  getProfile,
  updateProfile,
} from '../../../lib/import/strong';
import {
  deleteConfirmSchema,
  profilePatchSchema,
} from '../../../lib/validation/import';

/**
 * /api/me — perfil propio y borrado de cuenta (S21).
 * GET: perfil (nombre, unidades, idioma). PATCH: actualizar
 * unidades/idioma/nombre. DELETE { confirm: true }: borra
 * todos los datos propios y anonimiza el texto de las
 * revisiones escritas como coach. También borra sus fotos y
 * vídeos. El usuario de Neon Auth NO se elimina aquí (requiere
 * permisos de administrador): si vuelve a entrar, empieza de cero.
 */

async function authedClient() {
  let client;
  try {
    client = getServerClient();
  } catch {
    return null;
  }
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  return { client, userId: user.id };
}

function apiErrorResponse(e: unknown) {
  if (e instanceof ApiError) {
    return NextResponse.json(
      { error: e.code, ...(e.details ? e.details : {}) },
      { status: e.status },
    );
  }
  return NextResponse.json({ error: 'server_error' }, { status: 500 });
}

export async function GET() {
  const authed = await authedClient();
  if (!authed) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    const profile = await getProfile(authed.client, authed.userId);
    return NextResponse.json({ profile });
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function PATCH(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = profilePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const authed = await authedClient();
  if (!authed) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    const profile = await updateProfile(
      authed.client,
      authed.userId,
      parsed.data,
    );
    return NextResponse.json({ profile });
  } catch (e) {
    return apiErrorResponse(e);
  }
}

export async function DELETE(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = deleteConfirmSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const authed = await authedClient();
  if (!authed) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  try {
    // Primero los archivos: si falla, los datos siguen y se puede reintentar.
    await authed.client.storage.removeAll();
    const result = await deleteMe(authed.client, authed.userId);
    // Sin perfil, una sesión abierta ya no puede guardar nada.
    await signOut('all');
    return NextResponse.json({
      deleted: result.deleted,
      anonymizedReviews: result.anonymizedReviews,
      note: 'Datos borrados. La cuenta de autenticación se elimina por separado con permisos de administrador.',
    });
  } catch (e) {
    return apiErrorResponse(e);
  }
}
