'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { keepChoices, keepLeft, readChoices, readLeft, type Choice, type Choices } from '../../lib/sessions/today-load';

/** Un segundo toque sin querer deshacía lo que se acababa de elegir. */
const SETTLE_MS = 700;

/** Lo que eligió hoy por cómo viene, por ejercicio (lib/sessions/today-load.ts). */
export function useTodayLoad(sessionId: string | null | undefined) {
  const [choices, setChoices] = useState<Choices>({});
  const [left, setLeft] = useState<Record<string, number>>({});
  const touched = useRef(0);
  useEffect(() => {
    setChoices(sessionId ? readChoices(sessionId) : {});
    setLeft(readLeft());
  }, [sessionId]);

  /** null: deshacer. */
  const choose = useCallback(
    (exerciseId: string, choice: Choice | null) => {
      if (!sessionId || Date.now() - touched.current < SETTLE_MS) return;
      touched.current = Date.now();
      const { [exerciseId]: _, ...others } = readChoices(sessionId);
      const next = choice ? { ...others, [exerciseId]: choice } : others;
      keepChoices(sessionId, next);
      keepLeft(exerciseId, choice?.left ?? null);
      setChoices(next);
    },
    [sessionId],
  );
  return { choices, choose, left };
}
