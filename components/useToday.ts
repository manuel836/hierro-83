'use client';

import { useSyncExternalStore } from 'react';
import { toLocalDate } from '../lib/stats/calendar';

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  // Abierta al pasar la medianoche nadie avisa: se vuelve a ver cada minuto.
  const id = setInterval(onChange, 60_000);
  return () => {
    document.removeEventListener('visibilitychange', onChange);
    clearInterval(id);
  };
}

/**
 * La fecha local (AAAA-MM-DD), y la nueva si cambia el día o la app vuelve al frente otro día.
 * Mientras carga es '': la página se compila un día y se abre otro, y con la
 * fecha ya escrita React encuentra un texto distinto y rehace la pantalla.
 */
export const useToday = (): string =>
  useSyncExternalStore(subscribe, () => toLocalDate(new Date()), () => '');
