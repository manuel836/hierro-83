/** Lo que comparten los proveedores de IA: qué se pide, qué contestan y cómo fallan. */

/**
 * `ai_off`: faltan las claves. `ai_quota`: se acabó el saldo o el cupo del día.
 * `ai_busy`: no contestó a tiempo o está saturado. `ai_failed`: lo demás.
 */
export type AiErrorCode = 'ai_off' | 'ai_quota' | 'ai_busy' | 'ai_failed';

export class AiError extends Error {
  constructor(readonly code: AiErrorCode) {
    super(code);
    this.name = 'AiError';
  }
}

export interface RunOptions {
  /** Tope para toda la consulta, reintentos incluidos. */
  timeoutMs: number;
  /** Para dejar de esperar si la persona cancela. */
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  /** Con Google, el modelo que acierta más y cuesta unas cinco veces más. */
  careful?: boolean;
  /** Con Google, contestar sin pensar antes: para copiar tal cual sale mejor. */
  plain?: boolean;
  /** Solo Google, sin respaldo: con Cloudflare no se midió. */
  alone?: boolean;
}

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

export interface NumberField {
  type: 'number';
  instructions: string;
  unit: string;
  integer?: boolean;
  decimals?: number;
}

/** Lo que sabe hacer cada proveedor. */
export interface Provider {
  /** Una pregunta y su respuesta en texto. */
  chat(input: ChatInput, options: RunOptions): Promise<ChatReply>;
  /** Lo mismo, conforme se escribe: cada paso trae todo el texto que lleva. */
  chatStream(input: ChatInput, options: RunOptions): AsyncGenerator<string, ChatReply>;
  /**
   * Contesta preguntas cerradas sobre un texto: la probabilidad de cada opción, o
   * de que sí. No puede salirse de las opciones.
   */
  decide(
    state: string,
    questions: Record<string, Question>,
    options: RunOptions,
  ): Promise<Record<string, Record<string, number>>>;
  /** Saca números de un texto; null si no los dice o si el modelo duda. */
  extractNumbers(
    state: string,
    fields: Record<string, NumberField>,
    options: RunOptions,
  ): Promise<Record<string, number | null>>;
}
