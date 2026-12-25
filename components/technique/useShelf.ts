'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { LoggedSet } from '../../lib/technique/log';
import { getShelf, type ShelfState } from '../../lib/technique/shelf';

const NOTHING: LoggedSet[] = [];
const subscribe = (listener: () => void) => getShelf().subscribe(listener);

/** Sus análisis guardados, de nuevo a viejo. `state`: null mientras se pregunta al servidor. */
export function useShelf() {
  const sets = useSyncExternalStore(
    subscribe,
    () => getShelf().list(),
    () => NOTHING,
  );
  const [state, setState] = useState<ShelfState | null>(null);

  useEffect(() => {
    let gone = false;
    const refresh = () =>
      void getShelf()
        .refresh()
        .then((next) => !gone && setState(next));
    refresh();
    window.addEventListener('online', refresh);
    return () => {
      gone = true;
      window.removeEventListener('online', refresh);
    };
  }, []);

  /** Mientras sube, `state` vuelve a null: todavía no se sabe cómo quedó. */
  const after = useCallback(async (work: Promise<ShelfState>) => {
    setState(null);
    setState(await work);
  }, []);
  const save = useCallback((set: LoggedSet) => after(getShelf().save(set)), [after]);
  const remove = useCallback((clientId: string) => after(getShelf().remove(clientId)), [after]);
  return { sets, state, save, remove };
}
