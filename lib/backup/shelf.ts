/**
 * Las copias en el almacén privado de Vercel (Blob). Solo servidor.
 *
 * La credencial abre las de todos y no hay RLS que la limite: el permiso lo
 * da este módulo. Cada quien solo toca su carpeta (`<userId>/<día>.json.gz`).
 */
import { BlobNotFoundError, del, get, head, list, put } from '@vercel/blob';
import { dateParam } from '../stats/calendar';
import { nextCache } from './cache';

export interface SavedCopy {
  day: string;
  url: string;
}

/** Dónde se recuerda la lista de cada persona. */
export interface ShelfCache {
  read(userId: string, load: () => Promise<SavedCopy[]>): Promise<SavedCopy[]>;
  /** La próxima lectura vuelve a listar. */
  expire(userId: string): void;
}

export interface Shelf {
  /** De la más nueva a la más vieja. */
  days(): Promise<string[]>;
  read(day: string): Promise<Uint8Array | null>;
  /** false: ya había una de ese día y se queda la que está. */
  write(day: string, bytes: Uint8Array): Promise<boolean>;
  drop(days: string[]): Promise<void>;
  /** Borra todas (al borrar la cuenta). */
  removeAll(): Promise<void>;
}

/** El cliente reintenta durante minutos; la función solo dura uno. */
const TIMEOUT_MS = 20_000;
const DROP_BATCH = 100;
const EXTENSION = '.json.gz';

/** En Vercel se identifica solo con el almacén conectado; fuera, con el token. */
export const backupReady = (): boolean =>
  Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

const limit = () => ({ abortSignal: AbortSignal.timeout(TIMEOUT_MS) });

/** Listas en camino: quien llega mientras tanto espera la misma. */
const listing = new Map<string, Promise<SavedCopy[]>>();

export function userShelf(userId: string, cache: ShelfCache = nextCache): Shelf {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('forbidden_path');
  const folder = `${userId}/`;
  const pathOf = (day: string) => {
    // Un día inventado podría salirse de la carpeta.
    if (dateParam(day) === null) throw new Error('forbidden_path');
    return `${folder}${day}${EXTENSION}`;
  };
  const files = async () => {
    const found: { pathname: string; url: string }[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: folder, cursor, ...limit() });
      found.push(...page.blobs.map(({ pathname, url }) => ({ pathname, url })));
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return found;
  };
  const load = async (): Promise<SavedCopy[]> =>
    (await files())
      .filter(({ pathname }) => pathname.endsWith(EXTENSION))
      .map(({ pathname, url }) => ({ day: pathname.slice(folder.length, -EXTENSION.length), url }))
      .filter(({ day }) => dateParam(day) !== null)
      .sort((a, b) => b.day.localeCompare(a.day));
  const saved = (): Promise<SavedCopy[]> => {
    const waiting = listing.get(userId);
    if (waiting) return waiting;
    const started = cache.read(userId, load).finally(() => {
      if (listing.get(userId) === started) listing.delete(userId);
    });
    listing.set(userId, started);
    return started;
  };
  const expire = async () => {
    // Una lista pedida antes del cambio se guardaría después de expirar: se espera.
    const waiting = listing.get(userId);
    listing.delete(userId);
    await waiting?.catch(() => null);
    cache.expire(userId);
  };
  const remove = async (paths: string[]) => {
    try {
      for (let i = 0; i < paths.length; i += DROP_BATCH) {
        await del(paths.slice(i, i + DROP_BATCH), limit());
      }
    } finally {
      await expire();
    }
  };
  const exists = async (path: string): Promise<boolean> => {
    try {
      await head(path, limit());
      return true;
    } catch (error) {
      if (error instanceof BlobNotFoundError) return false;
      throw error;
    }
  };
  return {
    days: async () => (await saved()).map(({ day }) => day),
    async read(day) {
      pathOf(day);
      const found = (await saved()).find((copy) => copy.day === day);
      if (!found) return null;
      const file = await get(found.url, { access: 'private', ...limit() });
      if (file?.statusCode !== 200) {
        // La lista decía otra cosa: la quitaron por otro lado.
        await expire();
        return null;
      }
      return new Uint8Array(await new Response(file.stream).arrayBuffer());
    },
    async write(day, bytes) {
      const path = pathOf(day);
      try {
        await put(path, Buffer.from(bytes), {
          access: 'private',
          addRandomSuffix: false,
          contentType: 'application/gzip',
          ...limit(),
        });
        return true;
      } catch (error) {
        // Otro teléfono la hizo primero. Lo que se informa es la falla original.
        if (!(await exists(path).catch(() => false))) throw error;
        return false;
      } finally {
        await expire();
      }
    },
    drop: (days) => remove(days.map(pathOf)),
    // Sin la caché: aquí una lista vieja dejaría copias.
    removeAll: async () => remove((await files()).map(({ pathname }) => pathname)),
  };
}
