/**
 * Lo común de lo que se guarda en el teléfono y se sube después (lib/technique/shelf.ts y
 * lib/sessions/workbook.ts): escribir aunque el almacenamiento esté lleno, subir de a uno y no
 * confundir una cuenta con otra. Las claves empiezan con `h83-` (lib/device.ts).
 */
import { noteAnswer, noteQuiet } from './signal';

/** La huella de la cuenta (lib/device.ts): si cambia, lo que venía en camino ya no es de aquí. */
const ACCOUNT = 'h83-cuenta';
/** Con una red que no contesta, se deja para después. */
const PATIENCE_MS = 15_000;

export type PhoneStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class PhoneBox {
  /** Lo que no cupo en el almacenamiento, y de qué cuenta es. */
  private readonly memory = new Map<string, { text: string; owner: string }>();
  private readonly listeners = new Set<() => void>();
  private turn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly storage: PhoneStorage,
    private readonly fetcher: typeof fetch,
    private readonly lock: string,
  ) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    // `storage` solo avisa de lo que cambió otra pestaña.
    const tabs = typeof window === 'undefined' ? undefined : window;
    tabs?.addEventListener('storage', listener);
    return () => {
      this.listeners.delete(listener);
      tabs?.removeEventListener('storage', listener);
    };
  };

  protected raw(key: string): string {
    const kept = this.memory.get(key);
    // Lo de otra cuenta no se lee, aunque siga en memoria.
    if (kept && (!kept.owner || kept.owner === this.owner())) return kept.text;
    if (kept) this.memory.delete(key);
    try {
      return this.storage.getItem(key) ?? '';
    } catch {
      return '';
    }
  }

  protected write(key: string, value: unknown): void {
    const text = JSON.stringify(value);
    try {
      this.storage.setItem(key, text);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, { text, owner: this.owner() });
    }
    this.listeners.forEach((listener) => listener());
  }

  /** Se perdería al cerrar la app. */
  protected onlyInMemory(key: string): boolean {
    return this.memory.has(key);
  }

  protected owner(): string {
    try {
      return this.storage.getItem(ACCOUNT) ?? '';
    } catch {
      return '';
    }
  }

  /**
   * De a uno, también entre pestañas: nada se sube dos veces, y algo pedido antes no pisa
   * lo guardado después.
   */
  protected inTurn<T>(work: () => Promise<T>, late: () => T): Promise<T> {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    const next = this.turn.then(async (): Promise<T> => {
      if (!locks) return work();
      // Si otra pestaña no suelta el turno, lo pendiente ya está anotado: se deja para después.
      const signal = AbortSignal.timeout(PATIENCE_MS);
      return locks.request(this.lock, { signal }, work).then((result) => result as T, late);
    });
    this.turn = next.catch(() => {});
    return next;
  }

  protected async request(url: string, init: RequestInit = {}): Promise<Response> {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    try {
      const response = await this.fetcher(url, { ...init, signal });
      noteAnswer();
      return response;
    } catch (error) {
      if (signal.aborted) noteQuiet();
      throw error;
    }
  }
}
