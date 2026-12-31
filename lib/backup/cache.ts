/** La lista de copias de cada persona en la caché de Next: listar gasta del plan gratuito. Solo servidor. */
import { revalidateTag, unstable_cache } from 'next/cache';
import type { SavedCopy, ShelfCache } from './shelf';

const tagOf = (userId: string) => `respaldo-${userId}`;

export const nextCache: ShelfCache = {
  // Sin caducidad: solo cambia al escribir o borrar.
  read: (userId, load) =>
    unstable_cache((): Promise<SavedCopy[]> => load(), ['respaldo', userId], {
      tags: [tagOf(userId)],
      revalidate: false,
    })(),
  // `expire: 0`: con otro perfil contestaría una vez más con la lista vieja.
  expire: (userId) => revalidateTag(tagOf(userId), { expire: 0 }),
};
