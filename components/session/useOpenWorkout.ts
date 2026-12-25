'use client';

import { useSyncExternalStore } from 'react';
import { getWorkbook, type PhoneWorkout } from '../../lib/sessions/workbook';

interface OpenWorkout {
  id: string;
  startedAt: string;
  paused: boolean;
}

const NONE: PhoneWorkout[] = [];
const subscribe = (listener: () => void) => getWorkbook().subscribe(listener);

/**
 * El entreno en curso: manda el del teléfono, que puede ir adelante del servidor.
 * `waitsUpload(dayId)`: ese día del programa ya se terminó aquí y falta subirlo.
 */
export function useOpenWorkout(server: OpenWorkout | null) {
  const mine = useSyncExternalStore(subscribe, () => getWorkbook().all(), () => NONE).map(
    ({ session }) => session,
  );
  const local = mine.find(({ status }) => status === 'active' || status === 'paused');
  return {
    open: local
      ? {
          id: local.id ?? local.client_id,
          startedAt: local.started_at,
          paused: local.status === 'paused',
        }
      : // El servidor aún lo cree abierto, pero aquí ya se terminó.
        mine.some(({ id }) => id === server?.id)
        ? null
        : server,
    waitsUpload: (dayId: string) =>
      mine.some(({ status, program_day_id }) => status === 'completed' && program_day_id === dayId),
  };
}
