/**
 * Quién contesta: Google y, si falla o se queda sin saldo, Cloudflare. Con una sola
 * clave contesta ese. Las rutas y las mediciones piden todo por aquí.
 */
import * as cloudflare from './cloudflare';
import * as google from './google';
import {
  AiError,
  type ChatInput,
  type ChatReply,
  type NumberField,
  type Provider,
  type Question,
  type RunOptions,
} from './types';

type How = Pick<RunOptions, 'timeoutMs' | 'careful' | 'plain' | 'alone'>;

/**
 * Cómo se pide cada cosa, igual en las rutas que en las mediciones. Medido el 26 dic 2026
 * con `npm run eval:ai`. Todo cabe en los 60 s que dura una función.
 */
export const HOW = {
  /** Con el modelo caro acierta lo mismo y tarda el cuádruple. */
  food: { timeoutMs: 25_000 },
  /** Pensando antes, a veces redondea un precio. */
  ticket: { timeoutMs: 50_000, plain: true },
  label: { timeoutMs: 50_000, careful: true },
  /** El barato falla 32 % en vez de 19. */
  plate: { timeoutMs: 45_000, careful: true },
  case: { timeoutMs: 20_000, careful: true },
  /** Números, listas y qué toca cada día de «Cuéntame»: copiar, no interpretar. */
  copy: { timeoutMs: 12_000 },
  /** Va antes de escribir la duda: entre los dos suman 52 s. */
  filter: { timeoutMs: 12_000 },
  ask: { timeoutMs: 40_000, careful: true },
  /** Resumir el plan: con Cloudflare no se midió. */
  explain: { timeoutMs: 40_000, careful: true, alone: true },
  /** Las imágenes del video de técnica: solo se midieron con Google. */
  disc: { timeoutMs: 25_000, careful: true, alone: true },
  set: { timeoutMs: 45_000, careful: true, alone: true },
  /** Precios buscando en internet: solo Google sabe. Tarda de 6 a 18 s. */
  prices: { timeoutMs: 50_000, careful: true, alone: true },
} as const satisfies Record<string, How>;

/** Sin respaldo: buscar en internet solo lo hace Google. */
export const searchWeb = google.searchWeb;

/** Los que tienen clave, en el orden en que contestan. */
const ready = (): Provider[] => [
  ...(google.googleKey() ? [google] : []),
  ...(cloudflare.aiKeys() ? [cloudflare] : []),
];

/** Para lo que solo contesta Google (`alone`). */
export const googleReady = (): boolean => google.googleKey() !== null;

export const aiReady = (): boolean => ready().length > 0;

/** Parte del tiempo que tiene el primero, para que al segundo le alcance. */
const FIRST_SHARE = 0.6;
/** Con menos que esto ya no vale la pena empezar otra vez. */
const ENOUGH_MS = 3000;

/** El primero, con su tiempo; y cómo seguir con el segundo si falla. */
function turns(options: RunOptions) {
  const [first, second] = options.alone ? (google.googleKey() ? [google] : []) : ready();
  if (!first) throw new AiError('ai_off');
  const end = Date.now() + options.timeoutMs;
  return {
    first,
    firstOptions: second
      ? { ...options, timeoutMs: Math.round(options.timeoutMs * FIRST_SHARE) }
      : options,
    /** Null si no hay con quién, si la persona canceló o si ya no hay tiempo. */
    backup() {
      const left = end - Date.now();
      return second && !options.signal?.aborted && left >= ENOUGH_MS
        ? { second, options: { ...options, timeoutMs: left } }
        : null;
    },
  };
}

/** Fallaron los dos: se dice lo que tenga mejor remedio. */
function bothFailed(...errors: unknown[]): AiError {
  const codes = errors.map((error) => (error instanceof AiError ? error.code : 'ai_failed'));
  return new AiError(codes.find((code) => code === 'ai_busy') ?? codes.find((code) => code === 'ai_quota') ?? 'ai_failed');
}

async function either<T>(
  options: RunOptions,
  ask: (who: Provider, options: RunOptions) => Promise<T>,
): Promise<T> {
  const turn = turns(options);
  try {
    return await ask(turn.first, turn.firstOptions);
  } catch (error) {
    const backup = turn.backup();
    if (!backup) throw error;
    return ask(backup.second, backup.options).catch((again: unknown) => {
      throw bothFailed(error, again);
    });
  }
}

export const chat: Provider['chat'] = (input: ChatInput, options) =>
  either(options, (who, limits) => who.chat(input, limits));

export const decide: Provider['decide'] = (state: string, questions: Record<string, Question>, options) =>
  either(options, (who, limits) => who.decide(state, questions, limits));

export const extractNumbers: Provider['extractNumbers'] = (
  state: string,
  fields: Record<string, NumberField>,
  options,
) => either(options, (who, limits) => who.extractNumbers(state, fields, limits));

/** Si el primero ya empezó a escribir, el segundo no vuelve a empezar: cambiaría lo que se lee. */
export async function* chatStream(
  input: ChatInput,
  options: RunOptions,
): AsyncGenerator<string, ChatReply> {
  const turn = turns(options);
  let shown = false;
  const writing = turn.first.chatStream(input, turn.firstOptions);
  try {
    for (;;) {
      const step = await writing.next();
      if (step.done) return step.value;
      shown = true;
      yield step.value;
    }
  } catch (error) {
    const backup = shown ? null : turn.backup();
    if (!backup) throw error;
    try {
      return yield* backup.second.chatStream(input, backup.options);
    } catch (again) {
      throw bothFailed(error, again);
    }
  } finally {
    // Si dejan de leer, que el modelo deje de escribir.
    await writing.return({ text: '', cut: true });
  }
}
