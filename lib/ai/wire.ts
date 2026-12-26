/** Cómo se le habla a un modelo por chat: lo que Google y Cloudflare tienen igual. */
import { z } from 'zod';
import { AiError, type AiErrorCode, type ChatInput, type ChatReply, type RunOptions } from './types';

const RETRY_AFTER_MS = 500;

export const limitOf = ({ timeoutMs, signal }: RunOptions, ...more: AbortSignal[]) =>
  AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : []), ...more]);

export interface Call {
  url: string;
  token: string;
  body: unknown;
  /** Qué significa que lo haya rechazado. */
  failureOf: (res: Response) => Promise<AiErrorCode>;
}

/** Manda la consulta. Si está saturado insiste una vez, mientras quede tiempo. */
export async function post(
  { url, token, body, failureOf }: Call,
  { fetcher = fetch }: RunOptions,
  signal: AbortSignal,
): Promise<Response> {
  const once = async () => {
    const res = await fetcher(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
      cache: 'no-store',
    }).catch(() => {
      throw new AiError('ai_busy');
    });
    if (!res.ok) throw new AiError(await failureOf(res));
    return res;
  };
  try {
    return await once();
  } catch (error) {
    if (!(error instanceof AiError) || error.code !== 'ai_busy' || signal.aborted) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    return once();
  }
}

/** Manda la consulta y comprueba la forma de lo que contesta. */
export async function run<T>(call: Call, schema: z.ZodType<T>, options: RunOptions): Promise<T> {
  const res = await post(call, options, limitOf(options));
  const body: unknown = await res.json().catch(() => {
    // Se cortó a la mitad.
    throw new AiError('ai_busy');
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new AiError('ai_failed');
  return parsed.data;
}

export const messagesOf = ({ system, user, images = [] }: ChatInput) => [
  { role: 'system', content: system },
  {
    role: 'user',
    content: images.length
      ? [
          ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
          { type: 'text', text: user },
        ]
      : user,
  },
];

export const replySchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
});

/** ¿Se quedó sin espacio? Si paró por otra cosa, como un filtro, lo que lleva no es una respuesta. */
function cutBy(end: string): boolean {
  if (end !== 'stop' && end !== 'length') throw new AiError('ai_failed');
  return end === 'length';
}

export function replyOf({ choices: [{ message, finish_reason: end }] }: z.infer<typeof replySchema>): ChatReply {
  return { text: message.content ?? '', cut: end ? cutBy(end) : false };
}

const chunkSchema = z.object({
  choices: z.array(
    z.object({
      delta: z.object({ content: z.string().nullish() }),
      finish_reason: z.string().nullish(),
    }),
  ),
});

/** La respuesta conforme se escribe: cada paso trae todo el texto que lleva. */
export async function* stream(call: Call, options: RunOptions): AsyncGenerator<string, ChatReply> {
  const control = new AbortController();
  const reply: ChatReply = { text: '', cut: false };
  let finished = false;
  try {
    const res = await post(call, options, limitOf(options, control.signal));
    if (!res.body) throw new AiError('ai_failed');
    const decoder = new TextDecoder();
    let pending = '';
    for await (const bytes of res.body as unknown as AsyncIterable<Uint8Array>) {
      const lines = (pending + decoder.decode(bytes, { stream: true })).split('\n');
      pending = lines.pop() ?? '';
      const before = reply.text;
      for (const line of lines) {
        if (!line.startsWith('data: {')) continue;
        const chunk = chunkSchema.safeParse(JSON.parse(line.slice(6)));
        // Al final llegan renglones de consumo, sin texto.
        const choice = chunk.success ? chunk.data.choices[0] : undefined;
        reply.text += choice?.delta.content ?? '';
        if (choice?.finish_reason) {
          finished = true;
          reply.cut = cutBy(choice.finish_reason);
        }
      }
      if (reply.text !== before) yield reply.text;
    }
    // Se cortó la conexión o falló a medias: lo que llegó no es una respuesta.
    if (!finished) throw new AiError('ai_busy');
    if (!reply.text.trim()) throw new AiError('ai_failed');
    return reply;
  } catch (error) {
    throw error instanceof AiError ? error : new AiError('ai_busy');
  } finally {
    // Si dejan de leer, que el modelo deje de escribir.
    control.abort();
  }
}
