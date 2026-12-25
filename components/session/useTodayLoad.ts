'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { keepChoices, readChoices, type Choices } from '../../lib/sessions/today-load';

/** Un segundo toque sin querer deshacía lo que se acababa de elegir. */
const SETTLE_MS = 700;

/** Lo que eligió hoy por cómo viene, por ejercicio (lib/sessions/today-load.ts). */
export function useTodayLoad(sessionId: string | null | undefined) {
  const [choices, setChoices] = useState<Choices>({});
  const touched = useRef(0);
  useEffect(() => setChoices(sessionId ? readChoices(sessionId) : {}), [sessionId]);

  /** null: deshacer. */
  const choose = useCallback(
    (exerciseId: string, choice: { analysisId: string; change: number } | null) => {
      if (!sessionId || Date.now() - touched.current < SETTLE_MS) return;
      touched.current = Date.now();
      const { [exerciseId]: _, ...others } = readChoices(sessionId);
      const next = choice ? { ...others, [exerciseId]: { ...choice, at: new Date().toISOString() } } : others;
      keepChoices(sessionId, next);
      setChoices(next);
    },
    [sessionId],
  );
  return { choices, choose };
}
