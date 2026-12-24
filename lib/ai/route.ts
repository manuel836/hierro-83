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

type Steps = AsyncGenerator<object, void>;

/** Un renglón JSON por paso; el último dice cuántos usos quedan o qué falló. */
function streamed(steps: Steps, left: number): Response {
  const encoder = new TextEncoder();
  const line = (step: object) => encoder.encode(`${JSON.stringify(step)}\n`);
  return new Response(
    new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { value, done } = await steps.next();
          if (!done) {
            controller.enqueue(line(value));
            return;
          }
          controller.enqueue(line({ left }));
        } catch (error) {
          controller.enqueue(line({ error: error instanceof AiError ? error.code : 'server_error' }));
        }
        controller.close();
      },
      async cancel() {
        await steps.return();
      },
    }),
    {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    },
  );
}

/**
 * Lo común de las rutas de IA: revisa lo que llega, la sesión, el permiso y el
 * uso del día, y convierte los errores del modelo en respuestas. El uso se cuenta
 * al empezar: si se contara al final, muchas peticiones juntas pasarían el tope.
 * `run` devuelve la respuesta completa o, para verla conforme se escribe, sus pasos.
 */
export async function aiRoute<T>(
  request: Request,
  task: AiTask,
  schema: z.ZodType<T>,
  run: (input: T, context: Context) => Promise<object | Steps>,
): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    if (!aiKeys()) throw new NutritionError(STATUS.ai_off, 'ai_off');
    const left = await takeAiUse(client, task);
    try {
      const result = await run(parsed.data, { client, userId });
      return Symbol.asyncIterator in result
        ? streamed(result as Steps, left)
        : NextResponse.json({ ...result, left });
    } catch (error) {
      if (error instanceof AiError) throw new NutritionError(STATUS[error.code], error.code);
      throw error;
    }
  });
}
