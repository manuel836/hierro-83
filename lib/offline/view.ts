/**
 * Lo último que enseñó una pantalla, para pintarla al abrir mientras llega lo de ahora
 * (components/useSavedFirst.ts). A diferencia de lib/offline/copy.ts, no espera a que la red
 * falle: se ve primero y se corrige después.
 */
import type { PhoneStorage } from './box';

/** Si cambia la forma de lo que se guarda, sube el número: lo viejo tiraría la pantalla. */
const PREFIX = 'h83-vista:1:';
/** La de Nutrición: también la quita el menú al anotar una comida. */
export const NUTRITION_VIEW = 'nutricion';
const ACCOUNT = 'h83-cuenta';
/** Con esto sin contestar, la pantalla dice que lo que se ve es de antes. */
export const SLOW_MS = 4_000;

/** El servidor contestó que no: lo guardado taparía el motivo. */
export class Refused extends Error {}

const phone: PhoneStorage = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

/** De quién es lo que hay en el teléfono. Se lee antes de pedir, para `keepView`. */
export function viewOwner(storage: PhoneStorage = phone): string | null {
  try {
    return storage.getItem(ACCOUNT);
  } catch {
    return null;
  }
}

export function readView<T>(name: string, storage: PhoneStorage = phone): T | null {
  try {
    return JSON.parse(storage.getItem(PREFIX + name) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

/** Si salió de la cuenta mientras llegaba, no es de quien está ahora: no se guarda. */
export function keepView(
  name: string,
  body: unknown,
  owner: string | null,
  storage: PhoneStorage = phone,
): void {
  if (viewOwner(storage) !== owner) return;
  try {
    storage.setItem(PREFIX + name, JSON.stringify(body));
  } catch {
    // Con el teléfono lleno, la próxima vez espera al servidor.
  }
}

/** Un cambio ya se guardó en el servidor: lo de antes no se vuelve a enseñar. */
export function dropView(name: string): void {
  try {
    localStorage.removeItem(PREFIX + name);
  } catch {
    // Sin almacenamiento tampoco había copia.
  }
}

export async function askFor<T>(path: string): Promise<T> {
  const response = await fetch(path, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    const Failure = response.status < 500 ? Refused : Error;
    throw new Failure(`http_${response.status}`);
  }
  return (await response.json()) as T;
}
