'use client';

import { useEffect, useRef, useState } from 'react';
import { waterOn, type Rest } from '../../lib/wellbeing/rest';
import { useWithCopy } from '../useWithCopy';
import { dropWater, flushWater, setWater, useWater } from './waterQueue';

const BUTTON = 'flex min-h-12 items-center justify-center rounded-md px-3 text-sm font-semibold disabled:opacity-50';
export const PLAIN = `${BUTTON} bg-surface-muted text-text`;
export const SOFT = `${BUTTON} bg-accent-soft text-accent`;
export const NOT_SAVED = 'No se guardó. Revisa tu conexión.';
const MOST_ML = 10_000;

/** El sueño y el agua. Lo que falta por guardar sale al esconderse la app o al volver la señal. */
export function useRest() {
  const rest = useWithCopy<{ rest: Rest }>('/api/rest');
  const { load } = rest;
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
      void flushWater();
    };
    const send = () => void flushWater();
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', send);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', send);
      window.removeEventListener('online', send);
      void flushWater();
    };
  }, [load]);
  return rest;
}

/** `copy`: lo que se ve es de antes; sumarle encima borraría lo que se anotó después. */
export function useDayWater(water: Rest['water'], copy: boolean, today: string, reload: () => Promise<void>) {
  const queued = useWater();
  const pending = queued?.date === today ? queued : null;
  const ml = pending?.ml ?? waterOn(water, today);

  // Recién guardado, se vuelve a leer; lo tocado se queda hasta que llegue una lectura posterior y en vivo.
  const confirmed = pending !== null && !pending.dirty;
  const latest = useRef(water);
  const before = useRef<Rest['water'] | null>(null);
  const [reread, setReread] = useState(false);
  useEffect(() => {
    latest.current = water;
  }, [water]);
  useEffect(() => {
    if (!confirmed) return;
    let current = true;
    before.current = latest.current;
    void reload().then(() => current && setReread(true));
    return () => {
      current = false;
      setReread(false);
    };
  }, [confirmed, reload]);
  useEffect(() => {
    if (confirmed && reread && !copy && water !== before.current) dropWater();
  }, [confirmed, reread, copy, water]);

  return {
    ml,
    locked: copy && !pending,
    failed: pending?.failed ?? false,
    add: (by: number) => setWater(today, Math.min(MOST_ML, Math.max(0, ml + by))),
  };
}

/** Sumar agua y, con `undo`, también quitarla. */
export function WaterButtons({ day: { ml, locked, failed, add }, undo = false }: { day: ReturnType<typeof useDayWater>; undo?: boolean }) {
  return (
    <>
      <div className={`grid gap-2 whitespace-nowrap [&>button]:px-1 ${undo ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {undo && (
          <button type="button" aria-label="Quitar 250 ml" disabled={locked || ml <= 0} onClick={() => add(-250)} className={PLAIN}>
            −250 ml
          </button>
        )}
        <button type="button" disabled={locked || ml >= MOST_ML} onClick={() => add(250)} className={SOFT}>
          +250 ml
        </button>
        <button type="button" disabled={locked || ml >= MOST_ML} onClick={() => add(500)} className={SOFT}>
          +500 ml
        </button>
      </div>
      {locked && <p className="text-sm text-muted">Sin conexión. Podrás sumar agua cuando vuelva.</p>}
      {failed && (
        <div className="flex items-center justify-between gap-3">
          <p role="alert" className="min-w-0 text-sm text-danger">
            {NOT_SAVED}
          </p>
          <button type="button" onClick={() => void flushWater()} className={`${PLAIN} shrink-0`}>
            Reintentar
          </button>
        </div>
      )}
    </>
  );
}
