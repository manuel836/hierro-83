'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { CardioLog } from '../../lib/cardio/cardio';
import { getCardioShelf } from '../../lib/cardio/shelf';
import type { ShelfState } from '../../lib/technique/shelf';

const NOTHING: CardioLog[] = [];
const subscribe = (listener: () => void) => getCardioShelf().subscribe(listener);

/** Su cardio anotado, de nuevo a viejo. `state`: null mientras se pregunta al servidor. */
export function useCardio() {
  const logs = useSyncExternalStore(
    subscribe,
    () => getCardioShelf().list(),
    () => NOTHING,
  );
  const pending = useSyncExternalStore(
    subscribe,
    () => getCardioShelf().waiting(),
    () => 0,
  );
  const [state, setState] = useState<ShelfState | null>(null);

  useEffect(() => {
    let gone = false;
    const refresh = () =>
      void getCardioShelf()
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
  const save = useCallback((log: CardioLog) => after(getCardioShelf().save(log)), [after]);
  const remove = useCallback((id: string) => after(getCardioShelf().remove(id)), [after]);
  return { logs, pending, state, save, remove };
}
