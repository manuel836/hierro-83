import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerClient } from '../../../../../lib/db/server';
import {
  logIdParamSchema,
  logPatchSchema,
} from '../../../../../lib/validation/nutrition';
import {
  NotFoundError,
  patchLog,
  setLogDeleted,
} from '../../../../../lib/nutrition/store';
import { NutritionError } from '../../../../../lib/nutrition/errors';
import { invalidInput, withUser } from '../../../../../lib/nutrition/route';

const paramsSchema = z.object({ id: logIdParamSchema });

/**
 * PATCH /api/nutrition/log/[id] — corregir un registro (F02).
 * Si cambia la porción, los macros se recalculan desde los
 * valores del alimento; si solo cambia la comida, los macros
 * quedan como estaban. Solo el propio registro: si no es suyo
 * o no existe, 404 genérico.
 */
export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const parsedParams = paramsSchema.safeParse(params);
  if (!parsedParams.success) {
    return NextResponse.json({ error: 'invalid_input' }, { status: 400 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = logPatchSchema.safeParse(body);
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
    const log = await patchLog(
      client,
      user.id,
      parsedParams.data.id,
      parsed.data,
    );
    return NextResponse.json({ log });
  } catch (e) {
    if (e instanceof NotFoundError) {
      return NextResponse.json({ error: 'not_found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

/** DELETE /api/nutrition/log/[id] — borrado suave (se puede deshacer). */
export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const parsedParams = paramsSchema.safeParse(params);
  if (!parsedParams.success) return invalidInput();
  return withUser(async (client, userId) => {
    try {
      await setLogDeleted(client, userId, parsedParams.data.id, true);
    } catch (e) {
      if (e instanceof NotFoundError) throw new NutritionError(404, 'not_found');
      throw e;
    }
    return NextResponse.json({ ok: true });
  });
}
