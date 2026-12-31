/** El cardio anotado, en el teléfono (lib/offline/list.ts). */
import type { PhoneStorage } from '../offline/box';
import { SyncedList } from '../offline/list';
import type { CardioLog } from './cardio';

export type { ShelfState } from '../offline/list';

export class CardioShelf extends SyncedList<CardioLog> {
  constructor(storage: PhoneStorage, fetcher: typeof fetch) {
    super(storage, fetcher, {
      list: 'h83-cardio-lista',
      waiting: 'h83-cardio-pendientes',
      url: '/api/cardio',
      field: 'logs',
      idOf: (log) => log.id,
      order: (a, b) => b.day.localeCompare(a.day),
    });
  }
}

let shelf: CardioShelf | null = null;
/** La de este teléfono, una para todas las pantallas. Solo en el navegador. */
export function getCardioShelf(): CardioShelf {
  shelf ??= new CardioShelf(
    {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
    (...request) => window.fetch(...request),
  );
  return shelf;
}
