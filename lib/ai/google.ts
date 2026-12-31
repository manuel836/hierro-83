/**
 * Cliente de Gemini (Google AI Studio). Solo corre en el servidor: la clave nunca
 * llega al navegador. Debe ser de un proyecto con facturación: sin ella, Google usa
 * lo que se manda para mejorar sus productos. Se paga por adelantado, así que sin
 * saldo contesta con error y no cobra de más.
 */
import { z } from 'zod';
import { searchSchema } from './prices';
import {
  AiError,
  type AiErrorCode,
  type ChatInput,
  type ChatReply,
  type ChoiceQuestion,
  type NumberField,
  type Question,
  type RunOptions,
} from './types';
import { limitOf, messagesOf, replyOf, replySchema, run, stream, type Call } from './wire';

/** Un solo lugar para cambiar de modelo. Se miden con `npm run eval:ai`. */
export const GEMINI = {
  /** Contesta en un segundo y casi no cuesta. */
  quick: 'gemini-3.5-flash-lite',
  /** Acierta más con fotos, matices y texto propio. */
  careful: 'gemini-3.8-flash',
} as const;

export function googleKey(env: Record<string, string | undefined> = process.env): string | null {
  return env.GEMINI_API_KEY?.trim() || null;
}

/** La dirección que entiende el mismo formato que Cloudflare. */
const API = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
/** Lo que el modelo piensa cuenta como texto escrito: va aparte del tope de cada consulta. */
const THINKING = 1500;

const errorSchema = z.object({
  error: z.object({ status: z.string().nullish(), message: z.string().nullish() }),
});
// A veces el error llega dentro de una lista.
const failureSchema = z.union([errorSchema, z.array(errorSchema).min(1).transform(([first]) => first)]);

async function failureOf(res: Response, model: string): Promise<AiErrorCode> {
  const parsed = failureSchema.safeParse(await res.json().catch(() => null));
  const { status: reason, message } = parsed.success ? parsed.data.error : {};
  // Sin saldo prepagado, o llegó al tope de gasto que puso el dueño del proyecto. Ojo: también
  // el límite por minuto dice «check your plan and billing details», y ese se quita solo.
  const broke = res.status === 402 || (res.status === 429 && /\bspend(?:ing)? cap\b/i.test(message ?? ''));
  if (!broke && (res.status === 408 || res.status === 429 || res.status >= 500)) return 'ai_busy';
  // Sin saldo, clave mala o modelo retirado. Nunca lo que se mandó.
  console.error('Gemini rechazó la consulta', { model, status: res.status, reason });
  return broke ? 'ai_quota' : 'ai_failed';
}

interface Asked extends ChatInput {
  /** Forma exacta en que debe contestar. */
  shape?: { name: string; properties: Record<string, unknown> };
}

type Options = RunOptions & { key?: string | null };

function callOf(
  { shape, maxTokens, ...input }: Asked,
  { key = googleKey(), careful, plain }: Options,
  more: object = {},
): Call {
  if (!key) throw new AiError('ai_off');
  const model = careful ? GEMINI.careful : GEMINI.quick;
  return {
    url: API,
    token: key,
    failureOf: (res) => failureOf(res, model),
    body: {
      model,
      messages: messagesOf({ ...input, maxTokens }),
      max_tokens: maxTokens + THINKING,
      temperature: 0,
      // El que acierta más no sabe contestar sin pensar.
      reasoning_effort: plain && !careful ? 'minimal' : 'low',
      ...(shape && {
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: shape.name,
            strict: true,
            schema: {
              type: 'object',
              properties: shape.properties,
              required: Object.keys(shape.properties),
              additionalProperties: false,
            },
          },
        },
      }),
      ...more,
    },
  };
}

export async function chat(input: ChatInput, options: Options): Promise<ChatReply> {
  const reply = replyOf(await run(callOf(input, options), replySchema, options));
  // Todas las instrucciones piden al menos una palabra: callado es que no quiso contestar.
  if (!reply.text.trim()) throw new AiError('ai_failed');
  return reply;
}

export async function* chatStream(input: ChatInput, options: Options): AsyncGenerator<string, ChatReply> {
  return yield* stream(callOf(input, options, { stream: true }), options);
}

/**
 * Una pregunta que contesta buscando en Google. Va por la otra dirección: la compatible no busca. Un solo
 * intento: repetirla cobra otra vez las búsquedas.
 */
export async function searchWeb(
  { system, user }: Pick<ChatInput, 'system' | 'user'>,
  options: Options,
): Promise<z.infer<typeof searchSchema>> {
  const { key = googleKey(), fetcher = fetch } = options;
  if (!key) throw new AiError('ai_off');
  const model = GEMINI.careful;
  const res = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0, maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: 'low' } },
    }),
    signal: limitOf(options),
    cache: 'no-store',
  }).catch(() => {
    throw new AiError('ai_busy');
  });
  if (!res.ok) throw new AiError(await failureOf(res, model));
  const body: unknown = await res.json().catch(() => {
    throw new AiError('ai_busy');
  });
  const parsed = searchSchema.safeParse(body);
  if (!parsed.success) throw new AiError('ai_failed');
  return parsed.data;
}

/** Una respuesta con la forma pedida; si no la trae, no sirve. */
async function filled<T>(input: Asked, schema: z.ZodType<T>, options: Options): Promise<T> {
  const { text, cut } = await chat(input, options);
  try {
    if (!cut) return schema.parse(JSON.parse(text));
  } catch {
    // Cae al error de abajo.
  }
  throw new AiError('ai_failed');
}

const DECIDE = `Lees lo que una persona en México escribió sobre sí misma y contestas preguntas cerradas.
- Vale lo que se entiende sin duda, aunque lo diga con otras palabras: «en mi cochera tengo una barra» es que entrena en casa con barra.
- No supongas lo que no dijo. Que algo sea probable no basta: que entrene seis días no dice cuáles.
- Contesta por ella y por como está ahora: no por otra persona que mencione, ni por cómo era antes.`;

const decisionSchema = z.object({
  elige: z.record(z.string(), z.array(z.string())).default({}),
  si: z.array(z.string()).default([]),
});

/** Opciones que puede poner si duda. */
const MOST = 2;

/** No da probabilidades: si duda entre dos opciones, cada una vale la mitad. */
export async function decide(
  state: string,
  questions: Record<string, Question>,
  options: Options,
): Promise<Record<string, Record<string, number>>> {
  const all = Object.entries(questions);
  const choices = all.filter((one): one is [string, ChoiceQuestion] => one[1].type === 'choice');
  const yesNo = all.filter(([, { type }]) => type === 'noul');
  const system = [
    DECIDE,
    ...(choices.length
      ? [
          '\nELIGE (en «elige»): una opción por pregunta. Pon dos solo si de verdad podría ser cualquiera de las dos, o si toca las dos.',
          ...choices.flatMap(([id, { instructions, criteria }]) => [
            `${id}: ${instructions}`,
            ...Object.entries(criteria).map(([option, meaning]) => `  ${option} = ${meaning}`),
          ]),
        ]
      : []),
    ...(yesNo.length
      ? [
          '\nSÍ O NO (en «si», solo las claves que sí; si ninguna, vacío):',
          ...yesNo.map(([id, { instructions }]) => `${id}: ${instructions}`),
        ]
      : []),
  ].join('\n');
  const properties = {
    ...(choices.length && {
      elige: {
        type: 'object',
        properties: Object.fromEntries(
          choices.map(([id, { criteria }]) => [
            id,
            { type: 'array', minItems: 1, maxItems: MOST, items: { type: 'string', enum: Object.keys(criteria) } },
          ]),
        ),
        required: choices.map(([id]) => id),
        additionalProperties: false,
      },
    }),
    ...(yesNo.length && { si: { type: 'array', items: { type: 'string', enum: yesNo.map(([id]) => id) } } }),
  };
  const { elige, si } = await filled(
    { system, user: state, maxTokens: 1500, shape: { name: 'respuestas', properties } },
    decisionSchema,
    options,
  );
  return Object.fromEntries(
    all.map(([id, question]) => {
      if (question.type === 'noul') return [id, { si: si.includes(id) ? 1 : 0 }];
      const listed = Object.keys(question.criteria);
      const picked = listed.filter((option) => elige[id]?.includes(option));
      // Sin una respuesta de verdad no se inventa: el filtro de dudas depende de esto. Con más de
      // dos, cada una pesaría tan poco que un tema delicado no se notaría.
      if (picked.length === 0 || picked.length > MOST) throw new AiError('ai_failed');
      return [
        id,
        Object.fromEntries(listed.map((option) => [option, picked.includes(option) ? 1 / picked.length : 0])),
      ];
    }),
  );
}

const NUMBERS =
  'Saca los números que la persona dice de sí misma. Copia el número que dijo, en la unidad que se pide. Si no lo dice, o es de otra cosa, pon null: no calcules ni supongas.';

export async function extractNumbers(
  state: string,
  fields: Record<string, NumberField>,
  options: Options,
): Promise<Record<string, number | null>> {
  const properties = Object.fromEntries(
    Object.entries(fields).map(([id, { instructions, unit }]) => [
      id,
      { type: ['number', 'null'], description: `${instructions} (${unit})` },
    ]),
  );
  return filled(
    { system: NUMBERS, user: state, maxTokens: 500, shape: { name: 'numeros', properties } },
    z.record(z.string(), z.number().nullable()),
    options,
  );
}
