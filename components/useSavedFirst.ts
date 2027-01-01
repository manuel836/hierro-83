'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { keepView, readView, Refused, SLOW_MS, viewOwner } from '../lib/offline/view';

interface View<T> {
  /** `saved`: lo de la última vez, mientras llega lo de ahora. `old`: lo de ahora no llegó. */
  status: 'loading' | 'saved' | 'old' | 'fresh' | 'error';
  body: T | null;
}

/** Con señal débil el teléfono nunca dejó de estar «en línea»: `online` no avisa que volvió. */
const RETRY_MS = 20_000;

// Fuera del gancho: una función nueva en cada pintado volvería a pedir sin parar.
const whole = (body: unknown) => body;

/**
 * Enseña al instante lo último que se vio y lo corrige cuando contesta el servidor.
 * `keep` quita lo que no debe quedarse en el teléfono. `ask` y `keep` van fuera del componente.
 */
export function useSavedFirst<T>(
  name: string,
  ask: () => Promise<T>,
  keep: (body: T) => unknown = whole,
) {
  const [view, setView] = useState<View<T>>({ status: 'loading', body: null });
  const turn = useRef(0);
  /** La petición más nueva que ya contestó: una vieja que llega tarde no la pisa. */
  const newest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++turn.current;
    const owner = viewOwner();
    setView((now) => (now.body ? now : { status: 'loading', body: null }));
    const slow = setTimeout(
      () => setView((now) => (now.status === 'saved' ? { ...now, status: 'old' } : now)),
      SLOW_MS,
    );
    try {
      const body = await ask();
      if (mine < newest.current) return;
      newest.current = mine;
      keepView(name, keep(body), owner);
      setView({ status: 'fresh', body });
    } catch (error) {
      if (mine < newest.current) return;
      setView((now) =>
        now.body && !(error instanceof Refused)
          ? { ...now, status: 'old' }
          : { status: 'error', body: null },
      );
    } finally {
      clearTimeout(slow);
    }
  }, [name, ask, keep]);

  // Antes de pintar: así no parpadea el esqueleto.
  useLayoutEffect(() => {
    void load();
    const body = readView<T>(name);
    if (body) setView((now) => (now.body ? now : { status: 'saved', body }));
  }, [name, load]);

  const old = view.status === 'old';
  useEffect(() => {
    if (!old) return;
    const again = () => void load();
    const id = setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible') again();
    }, RETRY_MS);
    window.addEventListener('online', again);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', again);
    };
  }, [old, load]);

  /** Lo que contestó un cambio: ya es lo de ahora. `owner`, de antes de enviarlo (`viewOwner`). */
  const show = useCallback(
    (body: T, owner: string | null) => {
      newest.current = ++turn.current;
      keepView(name, keep(body), owner);
      setView({ status: 'fresh', body });
    },
    [name, keep],
  );

  return { ...view, load, show };
}
