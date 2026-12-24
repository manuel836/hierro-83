'use client';

import { useEffect } from 'react';
import type { Progress } from '../../lib/technique/types';
import { workTitle } from '../../lib/technique/view';
import { SECONDARY } from './styles';

/** La pantalla no se apaga mientras trabaja, si el teléfono lo permite. */
function useAwake() {
  useEffect(() => {
    if (!('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) await next.release();
        else lock = next;
      } catch {
        // Batería baja o permiso denegado: se analiza igual.
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, []);
}

export default function WorkStep({ progress, onCancel }: { progress: Progress; onCancel: () => void }) {
  useAwake();
  // Una sola barra para las dos partes, que tardan parecido: nunca regresa.
  const done = Math.min(Math.max(progress.done, 0), 1) / 2 + (progress.stage === 'render' ? 0.5 : 0);
  const percent = Math.round(done * 100);
  return (
    <>
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-label={workTitle(progress.stage)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-muted"
        >
          <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
        </div>
        <span className="numeric w-14 shrink-0 text-right text-lg text-text">{`${percent}\u00a0%`}</span>
      </div>
      <p className="text-base text-muted">Deja la app abierta hasta que termine.</p>
      <button type="button" onClick={onCancel} className={SECONDARY}>
        Cancelar
      </button>
    </>
  );
}
