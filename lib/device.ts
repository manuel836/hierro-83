/**
 * Lo que la app deja en este teléfono: borradores de los cuestionarios, cambios
 * del menú y ajustes chicos. No dice de quién es, así que se borra al salir y
 * cuando entra otra cuenta. Las claves de la app empiezan con `h83-` o
 * `hierro83`; solo se queda el tema, que es del teléfono.
 */
import { THEME_KEY } from './theme';

type Store = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;
const ACCOUNT_KEY = 'h83-cuenta';

export function forgetPerson(storage: Store): void {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) {
    if (key && key !== THEME_KEY && /^(h83-|hierro83)/.test(key)) storage.removeItem(key);
  }
}

/** Una huella, no el correo. */
async function markOf(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** ¿La última cuenta de este teléfono era otra? */
export async function isAnotherAccount(
  storage: Pick<Store, 'getItem'>,
  email: string,
): Promise<boolean> {
  const last = storage.getItem(ACCOUNT_KEY);
  return last !== null && last !== (await markOf(email));
}

/**
 * Al entrar: si la última cuenta de este teléfono era otra, lo suyo se borra.
 * Sin cuenta anterior se conserva: es lo que contestó antes de entrar.
 */
export async function rememberAccount(storage: Store, email: string): Promise<void> {
  if (await isAnotherAccount(storage, email)) forgetPerson(storage);
  storage.setItem(ACCOUNT_KEY, await markOf(email));
}
