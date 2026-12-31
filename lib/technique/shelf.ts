/** Los análisis guardados, en el teléfono (lib/offline/list.ts). */
import type { PhoneStorage } from '../offline/box';
import { SyncedList } from '../offline/list';
import type { LoggedSet } from './log';

export type { ShelfState } from '../offline/list';

export class Shelf extends SyncedList<LoggedSet> {
  constructor(storage: PhoneStorage, fetcher: typeof fetch) {
    super(storage, fetcher, {
      list: 'h83-tecnica-lista',
      waiting: 'h83-tecnica-pendientes',
      url: '/api/technique',
      field: 'sets',
      idOf: (set) => set.clientId,
      order: (a, b) => b.day.localeCompare(a.day),
    });
  }
}

let shelf: Shelf | null = null;
/** La de este teléfono, una para todas las pantallas. Solo en el navegador. */
export function getShelf(): Shelf {
  shelf ??= new Shelf(
    {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
    (...request) => window.fetch(...request),
  );
  return shelf;
}
