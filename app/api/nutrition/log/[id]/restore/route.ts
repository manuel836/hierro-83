import { NextResponse } from 'next/server';
import { logIdParamSchema } from '../../../../../../lib/validation/nutrition';
import { NotFoundError, setLogDeleted } from '../../../../../../lib/nutrition/store';
import { NutritionError } from '../../../../../../lib/nutrition/errors';
import { invalidInput, withUser } from '../../../../../../lib/nutrition/route';

/** POST /api/nutrition/log/[id]/restore — deshacer un borrado. */
export async function POST(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const id = logIdParamSchema.safeParse(params.id);
  if (!id.success) return invalidInput();
  return withUser(async (client, userId) => {
    try {
      await setLogDeleted(client, userId, id.data, false);
    } catch (e) {
      if (e instanceof NotFoundError) throw new NutritionError(404, 'not_found');
      throw e;
    }
    return NextResponse.json({ ok: true });
  });
}
