'use client';

import { useEffect } from 'react';

/** La pantalla no se apaga mientras haga falta, si el teléfono lo permite. */
export function useAwake(on = true) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) await next.release();
        else lock = next;
      } catch {
        // Batería baja o permiso denegado: se sigue igual.
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
