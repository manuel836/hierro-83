/**
 * Lo último que contestó el servidor, para ver una pantalla sin señal. La pantalla dice que es
 * una copia.
 */
import type { PhoneStorage } from './box';

const PREFIX = 'h83-copia:';
const ACCOUNT = 'h83-cuenta';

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

export async function getWithCopy<T>(
  path: string,
  options: CopyOptions = {},
): Promise<{ body: T; copy: boolean }> {
  const {
    storage = phone,
    fetcher = (...request: Parameters<typeof fetch>) => fetch(...request),
    patienceMs = 5_000,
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

  const live = (async () => {
    const response = await fetcher(path);
    if (response.status === 401) throw new SignedOut();
    if (!response.ok) {
      const Failure = response.status < 500 ? Refused : Error;
      throw new Failure(`http_${response.status}`);
    }
    const body = (await response.json()) as T;
    // Si salió de la cuenta mientras llegaba, no es de quien está ahora.
    if (stored(ACCOUNT) !== owner) throw new SignedOut();
    try {
      storage.setItem(PREFIX + path, JSON.stringify(body));
    } catch {
      // Con el teléfono lleno se queda sin copia.
    }
    return body;
  })();

  if (!saved) return { body: await live, copy: false };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Si tarda, la petición sigue: cuando llegue, actualiza la copia.
    const slow = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('slow')), patienceMs);
    });
    return { body: await Promise.race([live, slow]), copy: false };
  } catch (error) {
    if (error instanceof SignedOut || error instanceof Refused) throw error;
    if (stored(ACCOUNT) !== owner) throw new SignedOut();
    return { body: saved.body, copy: true };
  } finally {
    clearTimeout(timer);
  }
}
