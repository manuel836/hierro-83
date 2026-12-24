/**
 * Cliente de Cloudflare Workers AI. Solo corre en el servidor: la clave nunca
 * llega al navegador. El plan gratuito da 10,000 neuronas al día y al pasarse
 * contesta con error, no cobra.
 */
import { z } from 'zod';

/** Un solo lugar para cambiar de modelo. Se miden con `npm run eval:ai`. */
export const MODELS = {
  /** Escribe texto y ve imágenes: comida, tickets y dudas. */
  text: '@cf/google/gemma-4-26b-a4b-it',
  /** Elige entre opciones dadas, con la probabilidad de cada una. */
  choice: '@cf/cloudflare/clef-2',
  /** Saca números sueltos de un texto. */
  values: '@cf/cloudflare/clairic',
} as const;

/**
 * `ai_off`: faltan las claves. `ai_quota`: se acabó el cupo del día.
 * `ai_busy`: no contestó a tiempo o está saturado. `ai_failed`: lo demás.
 */
export type AiErrorCode = 'ai_off' | 'ai_quota' | 'ai_busy' | 'ai_failed';

export class AiError extends Error {
  constructor(readonly code: AiErrorCode) {
    super(code);
    this.name = 'AiError';
  }
}

export interface AiKeys {
  accountId: string;
  token: string;
}

export function aiKeys(env: Record<string, string | undefined> = process.env): AiKeys | null {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = env.CLOUDFLARE_AI_TOKEN?.trim();
  return accountId && token ? { accountId, token } : null;
}

const API = 'https://api.cloudflare.com/client/v4/accounts';
/** Cupo del día agotado: el que da (4006, visto el 24 dic 2026) y el de su documentación. */
const QUOTA = [4006, 3036];
const RETRY_AFTER_MS = 500;

export interface RunOptions {
  /** Tope para toda la consulta, reintento incluido. */
  timeoutMs: number;
  /** Para dejar de esperar si la persona cancela. */
  signal?: AbortSignal;
  keys?: AiKeys | null;
  fetcher?: typeof fetch;
}

const limitOf = ({ timeoutMs, signal }: RunOptions, ...more: AbortSignal[]) =>
  AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : []), ...more]);

const failureSchema = z.object({ errors: z.array(z.object({ code: z.number() })) });

async function failureOf(res: Response, model: string): Promise<AiErrorCode> {
  const parsed = failureSchema.safeParse(await res.json().catch(() => null));
  const codes = parsed.success ? parsed.data.errors.map((e) => e.code) : [];
  if (codes.some((code) => QUOTA.includes(code))) return 'ai_quota';
  if (res.status === 408 || res.status === 429 || res.status >= 500) return 'ai_busy';
  // Clave mala (10000), modelo retirado (5028) o de pago (5035). Nunca lo que se mandó.
  console.error('Workers AI rechazó la consulta', { model, status: res.status, codes });
  return 'ai_failed';
}

/** Manda la consulta. Si está saturado insiste una vez, mientras quede tiempo. */
async function post(
  model: string,
  input: unknown,
  { keys = aiKeys(), fetcher = fetch }: RunOptions,
  signal: AbortSignal,
): Promise<Response> {
  if (!keys) throw new AiError('ai_off');
  const once = async () => {
    const res = await fetcher(`${API}/${keys.accountId}/ai/run/${model}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${keys.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
      cache: 'no-store',
    }).catch(() => {
      throw new AiError('ai_busy');
    });
    if (!res.ok) throw new AiError(await failureOf(res, model));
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

/** Llama a un modelo y comprueba la forma de lo que contesta. */
export async function runModel<T>(
  model: string,
  input: unknown,
  schema: z.ZodType<T>,
  options: RunOptions,
): Promise<T> {
  const res = await post(model, input, options, limitOf(options));
  const body: unknown = await res.json().catch(() => {
    // Se cortó a la mitad.
    throw new AiError('ai_busy');
  });
  const parsed = z.object({ result: schema }).safeParse(body);
  if (!parsed.success) throw new AiError('ai_failed');
  return parsed.data.result;
}

const chatSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().nullish() }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
});

export interface ChatInput {
  system: string;
  user: string;
  /** Imágenes como `data:image/jpeg;base64,…`. */
  images?: string[];
  maxTokens: number;
}

export interface ChatReply {
  text: string;
  /** Se quedó sin espacio: al final le falta algo. */
  cut: boolean;
}

function chatBody({ system, user, images = [], maxTokens }: ChatInput) {
  return {
    messages: [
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
    ],
    max_tokens: maxTokens,
    temperature: 0,
    // Que no piense en voz alta: gasta cupo y tarda más.
    chat_template_kwargs: { enable_thinking: false },
  };
}

/** Una pregunta y su respuesta en texto. */
export async function chat(input: ChatInput, options: RunOptions): Promise<ChatReply> {
  const reply = await runModel(MODELS.text, chatBody(input), chatSchema, options);
  const [{ message, finish_reason: end }] = reply.choices;
  return { text: message.content ?? '', cut: end === 'length' };
}

const chunkSchema = z.object({
  choices: z.array(
    z.object({
      delta: z.object({ content: z.string().nullish() }),
      finish_reason: z.string().nullish(),
    }),
  ),
});

/** Lo mismo, conforme se escribe: cada paso trae todo el texto que lleva. */
export async function* chatStream(
  input: ChatInput,
  options: RunOptions,
): AsyncGenerator<string, ChatReply> {
  const control = new AbortController();
  const reply: ChatReply = { text: '', cut: false };
  let finished = false;
  try {
    const body = { ...chatBody(input), stream: true };
    const res = await post(MODELS.text, body, options, limitOf(options, control.signal));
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
        if (choice?.finish_reason) finished = true;
        if (choice?.finish_reason === 'length') reply.cut = true;
      }
      if (reply.text !== before) yield reply.text;
    }
    // Se cortó la conexión o falló a medias: lo que llegó no es una respuesta.
    if (!finished) throw new AiError('ai_busy');
    return reply;
  } catch (error) {
    throw error instanceof AiError ? error : new AiError('ai_busy');
  } finally {
    // Si dejan de leer, que el modelo deje de escribir.
    control.abort();
  }
}

export interface ChoiceQuestion {
  type: 'choice';
  instructions: string;
  /** Opción → qué significa. */
  criteria: Record<string, string>;
}
/** Pregunta de sí o no. */
export interface YesNoQuestion {
  type: 'noul';
  instructions: string;
}
export type Question = ChoiceQuestion | YesNoQuestion;

const decisionSchema = z.object({
  answers: z.record(
    z.string(),
    z.union([
      z.object({
        type: z.literal('choice'),
        choice: z.string(),
        probabilities: z.record(z.string(), z.number()),
      }),
      z.object({ type: z.literal('noul'), noul: z.number() }),
    ]),
  ),
});

/**
 * Contesta preguntas cerradas sobre un texto: la probabilidad de cada opción, o
 * de que sí. No puede salirse de las opciones.
 */
export async function decide(
  state: string,
  questions: Record<string, Question>,
  options: RunOptions,
): Promise<Record<string, Record<string, number>>> {
  const { answers } = await runModel(
    MODELS.choice,
    { model: 'clef-2', state, questions },
    decisionSchema,
    options,
  );
  return Object.fromEntries(
    Object.entries(answers).map(([id, answer]) => [
      id,
      answer.type === 'choice' ? answer.probabilities : { si: answer.noul },
    ]),
  );
}

export interface NumberField {
  type: 'number';
  instructions: string;
  unit: string;
  integer?: boolean;
  decimals?: number;
}

/** Medido: los números inventados venían con 0.3 o menos. */
const SURE_NUMBER = 0.6;

const valuesSchema = z.object({
  answers: z.record(
    z.string(),
    z.object({ value: z.number().nullable(), confidence: z.number().nullish() }),
  ),
});

/** Saca números de un texto; null si no los dice o si el modelo duda. */
export async function extractNumbers(
  state: string,
  fields: Record<string, NumberField>,
  options: RunOptions,
): Promise<Record<string, number | null>> {
  const { answers } = await runModel(
    MODELS.values,
    { model: 'clairic', state, fields },
    valuesSchema,
    options,
  );
  return Object.fromEntries(
    Object.entries(answers).map(([id, { value, confidence }]) => [
      id,
      (confidence ?? 0) >= SURE_NUMBER ? value : null,
    ]),
  );
}
