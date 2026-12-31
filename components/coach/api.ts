'use client';

import { useCallback, useEffect, useState } from 'react';

export const LOST = 'Ya no están conectados.';

/** `status` 0: no hubo respuesta. */
export async function send<T>(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<{ ok: boolean; status: number; error: string; data: T | null }> {
  try {
    const res = await fetch(
      path,
      body === undefined
        ? { method }
        : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    );
    const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    return { ok: res.ok && data !== null, status: res.status, error: data?.error ?? '', data };
  } catch {
    return { ok: false, status: 0, error: '', data: null };
  }
}

export type LoadStatus = 'loading' | 'ready' | 'signed-out' | 'forbidden' | 'error';

/** Lo que contesta el servidor. Al volver a pedirlo, lo que ya se ve no parpadea. */
export function useLoad<T>(path: string) {
  const [state, setState] = useState<{ status: LoadStatus; data: T | null }>({ status: 'loading', data: null });

  const load = useCallback(async () => {
    const { ok, status, data } = await send<T>(path);
    if (ok) setState({ status: 'ready', data });
    else if (status === 401) setState({ status: 'signed-out', data: null });
    else if (status === 403) setState({ status: 'forbidden', data: null });
    else setState((now) => (now.data ? now : { status: 'error', data: null }));
  }, [path]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = useCallback(() => {
    setState({ status: 'loading', data: null });
    void load();
  }, [load]);

  const set = useCallback((data: T) => setState({ status: 'ready', data }), []);
  return { ...state, load, retry, set };
}
