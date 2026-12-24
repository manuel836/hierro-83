'use client';

import { useSyncExternalStore } from 'react';
import { toLocalDate } from '../lib/stats/calendar';

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

/**
 * La fecha local (AAAA-MM-DD), y la nueva si la app vuelve al frente otro día.
 * Mientras carga es '': la página se compila un día y se abre otro, y con la
 * fecha ya escrita React encuentra un texto distinto y rehace la pantalla.
 */
export const useToday = (): string =>
  useSyncExternalStore(subscribe, () => toLocalDate(new Date()), () => '');
