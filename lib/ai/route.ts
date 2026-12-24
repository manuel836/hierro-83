import { NextResponse } from 'next/server';
import type { z } from 'zod';
import type { getServerClient } from '../db/server';
import { NutritionError } from '../nutrition/errors';
import { invalidInput, withUser } from '../nutrition/route';
import { AiError, aiKeys, type AiErrorCode } from './cloudflare';
import { takeAiUse, type AiTask } from './store';

const STATUS: Record<AiErrorCode, number> = {
  ai_off: 503,
  ai_quota: 503,
  ai_busy: 503,
  ai_failed: 502,
};

interface Context {
  client: ReturnType<typeof getServerClient>;
  userId: string;
}

/**
 * Lo común de las rutas de IA: revisa lo que llega, la sesión, el permiso y el
 * uso del día, y convierte los errores del modelo en respuestas. El uso se cuenta
 * al empezar: si se contara al final, muchas peticiones juntas pasarían el tope.
 */
export async function aiRoute<T>(
  request: Request,
  task: AiTask,
  schema: z.ZodType<T>,
  run: (input: T, context: Context) => Promise<object>,
): Promise<NextResponse> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    if (!aiKeys()) throw new NutritionError(STATUS.ai_off, 'ai_off');
    const left = await takeAiUse(client, task);
    try {
      return NextResponse.json({ ...(await run(parsed.data, { client, userId })), left });
    } catch (error) {
      if (error instanceof AiError) throw new NutritionError(STATUS[error.code], error.code);
      throw error;
    }
  });
}
