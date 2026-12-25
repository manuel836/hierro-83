'use client';

import { useSyncExternalStore } from 'react';
import { getWorkbook, type PhoneWorkout } from '../../lib/sessions/workbook';
import { toLocalDate } from '../../lib/stats/calendar';

interface OpenWorkout {
  id: string;
  startedAt: string;
  paused: boolean;
}

const NONE: PhoneWorkout[] = [];
const subscribe = (listener: () => void) => getWorkbook().subscribe(listener);

/**
 * El entreno en curso: manda el del teléfono, que puede ir adelante del servidor. De los que ya
 * terminó y faltan por subir: `waitsUpload(dayId)`, si es ese día del programa, y `trainedOn(fecha)`.
 */
export function useOpenWorkout(server: OpenWorkout | null) {
  const mine = useSyncExternalStore(subscribe, () => getWorkbook().all(), () => NONE).map(
    ({ session }) => session,
  );
  const local = mine.find(({ status }) => status === 'active' || status === 'paused');
  const done = mine.filter(({ status }) => status === 'completed');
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
    waitsUpload: (dayId: string) => done.some(({ program_day_id }) => program_day_id === dayId),
    trainedOn: (date: string) =>
      done.some(({ started_at }) => toLocalDate(new Date(started_at)) === date),
  };
}
