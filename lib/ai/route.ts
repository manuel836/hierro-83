import { NextResponse } from 'next/server';
import type { z } from 'zod';
import type { getServerClient } from '../db/server';
import { NutritionError } from '../nutrition/errors';
import { invalidInput, withUser } from '../nutrition/route';
import { aiReady } from './models';
import { getAiAccess, takeAiUse, type AiTask } from './store';
import { AiError, type AiErrorCode } from './types';

const STATUS: Record<AiErrorCode, number> = {
  ai_off: 503,
  ai_quota: 503,
  ai_busy: 503,
  ai_failed: 502,
};

interface Context {
  client: ReturnType<typeof getServerClient>;
  userId: string;
  /** Se corta si la persona cancela: el modelo deja de gastar cupo. */
  signal: AbortSignal;
}

type Steps = AsyncGenerator<object, void>;

/** Un renglón JSON por paso; el último dice cuántos usos quedan o qué falló. */
function streamed(steps: Steps, left: number, stop: () => void): Response {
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
        // Antes que `return`, que esperaría al trozo pendiente.
        stop();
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
 * `ready` va antes de contar el uso: no se cobra lo que nadie puede contestar.
 */
export async function aiRoute<T>(
  request: Request,
  task: AiTask,
  schema: z.ZodType<T>,
  run: (input: T, context: Context) => Promise<object | Steps>,
  ready: () => boolean = aiReady,
): Promise<Response> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalidInput();
  return withUser(async (client, userId) => {
    if (!ready()) throw new NutritionError(STATUS.ai_off, 'ai_off');
    const { allowed, minor } = await getAiAccess(client, userId);
    if (minor) throw new NutritionError(403, 'ai_minor');
    if (!allowed) throw new NutritionError(403, 'ai_not_allowed');
    const left = await takeAiUse(client, task);
    const control = new AbortController();
    const stop = () => control.abort();
    request.signal.addEventListener('abort', stop, { once: true });
    // Si canceló mientras se consultaba la base, ese aviso ya pasó.
    if (request.signal.aborted) stop();
    try {
      const result = await run(parsed.data, { client, userId, signal: control.signal });
      return Symbol.asyncIterator in result
        ? streamed(result as Steps, left, stop)
        : NextResponse.json({ ...result, left });
    } catch (error) {
      if (error instanceof AiError) throw new NutritionError(STATUS[error.code], error.code);
      throw error;
    }
  });
}
