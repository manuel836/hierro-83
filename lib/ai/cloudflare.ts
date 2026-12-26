/**
 * Cliente de Cloudflare Workers AI. Solo corre en el servidor: la clave nunca
 * llega al navegador. El plan gratuito da 10,000 neuronas al día y al pasarse
 * contesta con error, no cobra. Es el respaldo de Google (`models.ts`).
 */
import { z } from 'zod';
import {
  AiError,
  type AiErrorCode,
  type ChatInput,
  type ChatReply,
  type NumberField,
  type Question,
  type RunOptions,
} from './types';
import { messagesOf, replyOf, replySchema, run, stream, type Call } from './wire';

/** Un solo lugar para cambiar de modelo. Se miden con `npm run eval:ai`. */
export const MODELS = {
  /** Escribe texto y ve imágenes: comida, tickets y dudas. */
  text: '@cf/google/gemma-4-26b-a4b-it',
  /** Elige entre opciones dadas, con la probabilidad de cada una. */
  choice: '@cf/cloudflare/clef-2',
  /** Saca números sueltos de un texto. */
  values: '@cf/cloudflare/clairic',
} as const;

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

type Options = RunOptions & { keys?: AiKeys | null };

function callOf(model: string, body: unknown, { keys = aiKeys() }: Options): Call {
  if (!keys) throw new AiError('ai_off');
  return {
    url: `${API}/${keys.accountId}/ai/run/${model}`,
    token: keys.token,
    body,
    failureOf: (res) => failureOf(res, model),
  };
}

/** Llama a un modelo y comprueba la forma de lo que contesta. */
const runModel = async <T>(model: string, body: unknown, schema: z.ZodType<T>, options: Options): Promise<T> =>
  (await run(callOf(model, body, options), z.object({ result: schema }), options)).result as T;

const chatBody = (input: ChatInput) => ({
  messages: messagesOf(input),
  max_tokens: input.maxTokens,
  temperature: 0,
  // Que no piense en voz alta: gasta cupo y tarda más.
  chat_template_kwargs: { enable_thinking: false },
});

export const chat = async (input: ChatInput, options: Options): Promise<ChatReply> =>
  replyOf(await runModel(MODELS.text, chatBody(input), replySchema, options));

export async function* chatStream(input: ChatInput, options: Options): AsyncGenerator<string, ChatReply> {
  return yield* stream(callOf(MODELS.text, { ...chatBody(input), stream: true }, options), options);
}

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

export async function decide(
  state: string,
  questions: Record<string, Question>,
  options: Options,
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

/** Medido: los números inventados venían con 0.3 o menos. */
const SURE_NUMBER = 0.6;

const valuesSchema = z.object({
  answers: z.record(
    z.string(),
    z.object({ value: z.number().nullable(), confidence: z.number().nullish() }),
  ),
});

export async function extractNumbers(
  state: string,
  fields: Record<string, NumberField>,
  options: Options,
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
