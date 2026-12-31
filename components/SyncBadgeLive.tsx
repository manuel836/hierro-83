'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import SyncBadge from './SyncBadge';
import { getCardioShelf } from '../lib/cardio/shelf';
import { localSyncQueue } from '../lib/db/dexie';
import { isOnline, syncNowViaApi } from '../lib/sync/queue';
import { quiet } from '../lib/offline/signal';
import { prepareOffline, renewOffline } from '../lib/sessions/ready-copy';
import { getWorkbook } from '../lib/sessions/workbook';
import { getShelf } from '../lib/technique/shelf';

/**
 * SyncBadgeLive — conecta el SyncBadge a la realidad (T8).
 * Lee navigator.onLine, si la red contesta y lo que falta por subir: el entreno del
 * teléfono (lib/sessions/workbook.ts) y la cola de Dexie, que solo
 * vacía lo que dejaron versiones anteriores. Al abrir la app, al
 * volver a ella y al recuperar la señal, sube lo pendiente y deja
 * listo lo necesario para entrenar sin conexión.
 * Si algo no sube, se queda y el contador lo sigue mostrando.
 * Solo clases de tokens de DESIGN.md, sin valores crudos.
 */
export default function SyncBadgeLive() {
  const [online, setOnline] = useState<boolean>(true);
  const [pending, setPending] = useState<number>(0);

  /** Desde cuándo hay algo del entreno sin subir. */
  const since = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    setOnline(isOnline() && !quiet());
    let workout = getWorkbook().waiting();
    since.current = workout === 0 ? null : (since.current ?? Date.now());
    // Con señal cada serie tarda un momento en subir: decirlo haría parpadear la cabecera.
    if (since.current !== null && isOnline() && Date.now() - since.current < 4000) workout = 0;
    try {
      setPending(workout + (await localSyncQueue.pendingCount()));
    } catch {
      // Dexie aún no disponible: no romper la cabecera.
      setPending(workout);
    }
  }, []);

  useEffect(() => {
    const handleOnline = async () => {
      await refresh();
      // Los análisis por video y el cardio van aparte de la cola.
      if (getShelf().waiting() > 0) void getShelf().push();
      if (getCardioShelf().waiting() > 0) void getCardioShelf().push();
      try {
        await getWorkbook().push();
        void prepareOffline();
        await syncNowViaApi();
      } catch {
        // Sin conexión real o sin servidor: la cola queda
        // intacta y el contador la seguirá mostrando.
      } finally {
        await refresh();
      }
    };
    // Al abrir la app con conexión también se sube lo pendiente.
    void (isOnline() ? handleOnline() : refresh());
    const handleOffline = () => {
      setOnline(false);
      void refresh();
    };
    const handleQueueChanged = () => {
      void refresh();
    };
    // iOS congela la app al bloquear: al volver puede haber señal que antes no.
    const handleVisible = () => {
      if (document.visibilityState === 'visible' && isOnline()) void handleOnline();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisible);
    const stopListening = getWorkbook().subscribe(handleQueueChanged);
    const stopUploads = getWorkbook().onUploaded(() => void renewOffline());
    window.addEventListener(
      'hierro83:sync-queue-changed',
      handleQueueChanged,
    );
    // Con señal que va y viene, `online` no siempre avisa: se reintenta cada 20 s.
    let ticks = 0;
    const interval = window.setInterval(() => {
      ticks += 1;
      if (ticks % 4 === 0 && isOnline() && getWorkbook().waiting() > 0) void getWorkbook().push();
      void refresh();
    }, 5000);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisible);
      stopListening();
      stopUploads();
      window.removeEventListener(
        'hierro83:sync-queue-changed',
        handleQueueChanged,
      );
      window.clearInterval(interval);
    };
  }, [refresh]);

  // Al abrir la app, si vuelve la señal y al estrenar versión, el teléfono guarda las pantallas del
  // entreno (public/sw.js).
  useEffect(() => {
    const { serviceWorker } = navigator;
    if (!serviceWorker) return;
    const keep = () =>
      void serviceWorker.ready.then(({ active }) => active?.postMessage('guarda-pantallas'));
    keep();
    window.addEventListener('online', keep);
    serviceWorker.addEventListener('controllerchange', keep);
    return () => {
      window.removeEventListener('online', keep);
      serviceWorker.removeEventListener('controllerchange', keep);
    };
  }, []);

  return <SyncBadge online={online} pendingCount={pending} />;
}
