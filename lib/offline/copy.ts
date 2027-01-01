/**
 * Lo último que contestó el servidor, para ver una pantalla sin señal. La pantalla dice que es
 * una copia (components/useWithCopy.ts).
 */
import type { PhoneStorage } from './box';
import { noteAnswer, noteQuiet, quiet } from './signal';

const PREFIX = 'h83-copia:';
const ACCOUNT = 'h83-cuenta';
const PATIENCE_MS = 4_000;
/** Si la red acaba de no contestar. */
const SHORT_MS = 500;
/** Una petición que no contesta en esto ya no va a contestar. */
const GIVE_UP_MS = 30_000;

export class SignedOut extends Error {
  constructor() {
    super('signed_out');
    this.name = 'SignedOut';
  }
}

/** El servidor contestó que no: la copia taparía el motivo. */
class Refused extends Error {}

export interface CopyOptions {
  storage?: PhoneStorage;
  fetcher?: typeof fetch;
  /** Cuánto se espera a la red antes de enseñar la copia. */
  patienceMs?: number;
}

const phone: PhoneStorage = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

export function hasCopy(path: string): boolean {
  try {
    return phone.getItem(PREFIX + path) !== null;
  } catch {
    return false;
  }
}

type Listener = (body: never) => void;
const listeners = new Map<string, Set<Listener>>();

/** Avisa cada vez que el servidor contesta esa ruta, la haya pedido quien la haya pedido. */
export function onFresh<T>(path: string, listener: (body: T) => void): () => void {
  const list = listeners.get(path) ?? new Set();
  listeners.set(path, list.add(listener));
  return () => void list.delete(listener);
}

let turn = 0;
/** La petición más nueva que ya contestó en cada ruta: una vieja que llega tarde no la pisa. */
const newest = new Map<string, number>();

/** Un cambio que el servidor ya guardó: corrige la copia, y una lectura que salió antes no la regresa. */
export function editCopy<T>(path: string, change: (body: T) => T, storage: PhoneStorage = phone): void {
  newest.set(path, ++turn);
  try {
    const text = storage.getItem(PREFIX + path);
    if (text !== null) storage.setItem(PREFIX + path, JSON.stringify(change(JSON.parse(text) as T)));
  } catch {
    // Sin copia que corregir.
  }
}

export async function getWithCopy<T>(
  path: string,
  options: CopyOptions = {},
): Promise<{ body: T; copy: boolean }> {
  const {
    storage = phone,
    fetcher = (...request: Parameters<typeof fetch>) => fetch(...request),
    patienceMs = quiet() ? SHORT_MS : PATIENCE_MS,
  } = options;
  const stored = (key: string) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const owner = stored(ACCOUNT);
  let saved: { body: T } | null = null;
  try {
    const text = stored(PREFIX + path);
    if (text !== null) saved = { body: JSON.parse(text) as T };
  } catch {
    saved = null;
  }

  const mine = ++turn;
  /** Lo que ya contestó una petición posterior. */
  const newer = (): { body: T } | null => {
    if (mine >= (newest.get(path) ?? 0)) return null;
    const text = stored(PREFIX + path);
    return text === null ? null : { body: JSON.parse(text) as T };
  };
  const live = (async () => {
    const response = await fetcher(path, { signal: AbortSignal.timeout(GIVE_UP_MS) });
    noteAnswer();
    if (response.status === 401) throw new SignedOut();
    if (!response.ok) {
      const Failure = response.status < 500 ? Refused : Error;
      throw new Failure(`http_${response.status}`);
    }
    const body = (await response.json()) as T;
    // Si salió de la cuenta mientras llegaba, no es de quien está ahora.
    if (stored(ACCOUNT) !== owner) throw new SignedOut();
    if (mine < (newest.get(path) ?? 0)) return newer()?.body ?? body;
    newest.set(path, mine);
    try {
      storage.setItem(PREFIX + path, JSON.stringify(body));
    } catch {
      // Con el teléfono lleno se queda sin copia.
    }
    listeners.get(path)?.forEach((listener) => listener(body as never));
    return body;
  })();

  if (!saved) return { body: await live, copy: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Si tarda, la petición sigue: cuando llegue, actualiza la copia.
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        noteQuiet();
        reject(new Error('slow'));
      }, patienceMs);
    });
    return { body: await Promise.race([live, slow]), copy: false };
  } catch (error) {
    if (error instanceof SignedOut || stored(ACCOUNT) !== owner) throw new SignedOut();
    // Mientras esta se cansaba de esperar, otra trajo lo de ahora.
    const now = newer();
    if (now) return { body: now.body, copy: false };
    if (error instanceof Refused) throw error;
    return { body: saved.body, copy: true };
  } finally {
    clearTimeout(timer);
  }
}
