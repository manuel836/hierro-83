'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { keepMeet, readMeet } from '../../lib/meet/phone';
import type { Meet } from '../../lib/meet/types';

/** Un segundo toque sin querer contestaría la pregunta que acaba de aparecer ahí mismo. */
const SETTLE_MS = 500;

/** La competencia guardada en el teléfono. `meet`: undefined mientras se lee. */
export function useMeet() {
  const [meet, setMeet] = useState<Meet | null | undefined>(undefined);
  const [unsafe, setUnsafe] = useState(false);
  const touched = useRef(0);
  useEffect(() => setMeet(readMeet()), []);

  const change = useCallback((next: Meet | null) => {
    setUnsafe(!keepMeet(next));
    setMeet(next);
  }, []);
  /** Lo mismo, para los botones que cambian la pantalla bajo el dedo. */
  const tap = useCallback(
    (next: Meet | null) => {
      if (Date.now() - touched.current < SETTLE_MS) return;
      touched.current = Date.now();
      change(next);
    },
    [change],
  );
  return { meet, unsafe, change, tap };
}
