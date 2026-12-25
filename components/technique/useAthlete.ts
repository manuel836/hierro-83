'use client';

import { useCallback, useEffect, useState } from 'react';
import { NO_ATHLETE, readAthlete } from '../../lib/technique/athlete';
import type { Athlete } from '../../lib/technique/types';

const KEY = 'h83-tecnica-cuerpo';

/** Se guarda en el teléfono; en modo privado vive solo en memoria. */
export function useAthlete() {
  const [athlete, setAthlete] = useState(NO_ATHLETE);

  // En un efecto: la página es estática y debe hidratar igual en todos lados.
  useEffect(() => {
    try {
      setAthlete(readAthlete(window.localStorage.getItem(KEY)));
    } catch {
      // Sin almacenamiento: se empieza vacío.
    }
  }, []);

  const change = useCallback((patch: Partial<Athlete>) => {
    setAthlete((current) => {
      const next = { ...current, ...patch };
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Lleno o bloqueado: sigue en memoria.
      }
      return next;
    });
  }, []);

  return [athlete, change] as const;
}
