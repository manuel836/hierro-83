'use client';

import { useCallback, useEffect, useState } from 'react';
import { getWithCopy, onFresh, SignedOut } from '../lib/offline/copy';

interface State<T> {
  status: 'loading' | 'ready' | 'signed-out' | 'error';
  body: T | null;
  /** Lo que se ve es una copia: el servidor no contestó. */
  copy: boolean;
}

const LOADING = { status: 'loading', body: null, copy: false } as const;

/**
 * Lo que contesta el servidor o, si no contesta a tiempo, lo último que se guardó. Si algo más
 * nuevo llega después, lo haya pedido quien lo haya pedido, se ve solo.
 */
export function useWithCopy<T>(path: string) {
  const [state, setState] = useState<State<T>>(LOADING);

  const load = useCallback(async () => {
    try {
      const { body, copy } = await getWithCopy<T>(path);
      setState({ status: 'ready', body, copy });
    } catch (error) {
      const status = error instanceof SignedOut ? 'signed-out' : 'error';
      // Si falla al actualizar, se queda lo que ya se veía.
      setState((now) => (status === 'error' && now.body ? now : { status, body: null, copy: false }));
    }
  }, [path]);

  useEffect(() => {
    const stop = onFresh<T>(path, (body) => setState({ status: 'ready', body, copy: false }));
    void load();
    return stop;
  }, [path, load]);

  const retry = useCallback(() => {
    setState(LOADING);
    return load();
  }, [load]);

  return { ...state, load, retry };
}
