/**
 * Cliente de Cloudflare Workers AI. Solo corre en el servidor: la clave nunca
 * llega al navegador. El plan gratuito da 10,000 neuronas al día y al pasarse
 * contesta con error, no cobra.
 */
import { z } from 'zod';

/** Un solo lugar para cambiar de modelo. Medidos con `scripts/eval-ai.mjs`. */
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
const QUOTA = 3036;
const RETRY_AFTER_MS = 500;

export interface RunOptions {
  /** Tope para toda la consulta, reintento incluido. */
  timeoutMs: number;
  keys?: AiKeys | null;
  fetcher?: typeof fetch;
}

const failureSchema = z.object({ errors: z.array(z.object({ code: z.number() })) });

async function failureOf(res: Response): Promise<AiErrorCode> {
  const parsed = failureSchema.safeParse(await res.json().catch(() => null));
  if (parsed.success && parsed.data.errors.some((e) => e.code === QUOTA)) return 'ai_quota';
  return res.status === 408 || res.status === 429 || res.status >= 500 ? 'ai_busy' : 'ai_failed';
}

/** Llama a un modelo y comprueba la forma de lo que contesta. */
export async function runModel<T>(
  model: string,
  input: unknown,
  schema: z.ZodType<T>,
  { timeoutMs, keys = aiKeys(), fetcher = fetch }: RunOptions,
): Promise<T> {
  if (!keys) throw new AiError('ai_off');
  const signal = AbortSignal.timeout(timeoutMs);
  const once = async () => {
    let res: Response;
    try {
      res = await fetcher(`${API}/${keys.accountId}/ai/run/${model}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${keys.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal,
        cache: 'no-store',
      });
      if (!res.ok) throw new AiError(await failureOf(res));
      const parsed = z.object({ result: schema }).safeParse(await res.json());
      if (!parsed.success) throw new AiError('ai_failed');
      return parsed.data.result;
    } catch (error) {
      throw error instanceof AiError ? error : new AiError('ai_busy');
    }
  };
  try {
    return await once();
  } catch (error) {
    // Solo se insiste si está saturado y todavía queda tiempo.
    if (!(error instanceof AiError) || error.code !== 'ai_busy' || signal.aborted) throw error;
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
    return once();
  }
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

/** Una pregunta y su respuesta en texto, sin que el modelo piense en voz alta. */
export async function chat(input: ChatInput, options: RunOptions): Promise<ChatReply> {
  const { system, user, images = [], maxTokens } = input;
  const content = images.length
    ? [
        ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
        { type: 'text', text: user },
      ]
    : user;
  const reply = await runModel(
    MODELS.text,
    {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content },
      ],
      max_tokens: maxTokens,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    },
    chatSchema,
    options,
  );
  const [{ message, finish_reason: end }] = reply.choices;
  return { text: message.content ?? '', cut: end === 'length' };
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
