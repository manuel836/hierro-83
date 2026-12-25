'use client';

import { useCallback, useEffect, useState } from 'react';
import SyncBadge from './SyncBadge';
import { localSyncQueue } from '../lib/db/dexie';
import { isOnline, syncNowViaApi } from '../lib/sync/queue';
import { getShelf } from '../lib/technique/shelf';

/**
 * SyncBadgeLive — conecta el SyncBadge a la realidad (T8).
 * Lee navigator.onLine y el contador real de pendientes de
 * Dexie, escucha online/offline y el evento de cola, y al
 * recuperar la conexión intenta sincronizar vía /api/sync.
 * Si el push falla, la cola queda intacta y el contador
 * sigue mostrando los pendientes: nunca se miente al usuario.
 * Solo clases de tokens de DESIGN.md, sin valores crudos.
 */
export default function SyncBadgeLive() {
  const [online, setOnline] = useState<boolean>(true);
  const [pending, setPending] = useState<number>(0);

  const refresh = useCallback(async () => {
    setOnline(isOnline());
    try {
      setPending(await localSyncQueue.pendingCount());
    } catch {
      // Dexie aún no disponible: no romper la cabecera.
    }
  }, []);

  useEffect(() => {
    const handleOnline = async () => {
      setOnline(true);
      await refresh();
      // Los análisis por video van aparte de la cola.
      if (getShelf().waiting() > 0) void getShelf().push();
      try {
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
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(
      'hierro83:sync-queue-changed',
      handleQueueChanged,
    );
    const interval = window.setInterval(() => {
      void refresh();
    }, 5000);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(
        'hierro83:sync-queue-changed',
        handleQueueChanged,
      );
      window.clearInterval(interval);
    };
  }, [refresh]);

  return <SyncBadge online={online} pendingCount={pending} />;
}
