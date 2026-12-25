'use client';

import { useEffect, useSyncExternalStore } from 'react';
import SessionScreen from '../../../../components/session/SessionScreen';
import { sessionHref, sessionIdFrom } from '../../../../lib/sessions/link';
import { getWorkbook } from '../../../../lib/sessions/workbook';

function subscribe(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}
const fromPhone = () =>
  sessionIdFrom(window.location.hash) ?? getWorkbook().open()?.session.id ?? null;

/**
 * El entreno en curso. Su número va después de `#` para que la pantalla sea la misma siempre:
 * así el teléfono la guarda por adelantado y abre sin señal.
 */
export default function CurrentSessionPage() {
  // Al compilar no se sabe cuál es: undefined deja la pantalla en «Cargando…».
  const id = useSyncExternalStore(subscribe, fromPhone, () => undefined);
  // Si se dedujo de la libreta, se anota: al terminarlo deja de estar en curso y se perdería el resumen.
  useEffect(() => {
    if (id && !sessionIdFrom(window.location.hash)) {
      window.history.replaceState(null, '', sessionHref(id));
    }
  }, [id]);
  return <SessionScreen key={id} sessionId={id} />;
}
