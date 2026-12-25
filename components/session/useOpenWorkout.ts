'use client';

import { useSyncExternalStore } from 'react';
import { getWorkbook, type ClosedWorkout, type PhoneWorkout } from '../../lib/sessions/workbook';
import { toLocalDate } from '../../lib/stats/calendar';

interface OpenWorkout {
  id: string;
  startedAt: string;
  paused: boolean;
}

const subscribe = (listener: () => void) => getWorkbook().subscribe(listener);
const NONE: PhoneWorkout[] = [];
const NONE_CLOSED: ClosedWorkout[] = [];

/**
 * Lo que este teléfono sabe y el servidor, o su copia, quizá todavía no: cuál es el entreno en
 * curso, si ese día del programa ya se terminó y en qué fechas se entrenó.
 */
export function useOpenWorkout(server: OpenWorkout | null = null) {
  const mine = useSyncExternalStore(subscribe, () => getWorkbook().all(), () => NONE);
  const closed = useSyncExternalStore(subscribe, () => getWorkbook().closed(), () => NONE_CLOSED);
  const local = mine
    .map(({ session }) => session)
    .find(({ status }) => status === 'active' || status === 'paused');
  const finished = closed.filter((one) => one.finished);
  return {
    open: local
      ? {
          id: local.id ?? local.client_id,
          startedAt: local.started_at,
          paused: local.status === 'paused',
        }
      : // El servidor aún lo cree abierto, pero aquí ya se cerró.
        closed.some(({ id }) => id === server?.id)
        ? null
        : server,
    finishedDay: (dayId: string) => finished.some((one) => one.dayId === dayId),
    trainedOn: (date: string) =>
      finished.some(({ startedAt }) => toLocalDate(new Date(startedAt)) === date),
  };
}
