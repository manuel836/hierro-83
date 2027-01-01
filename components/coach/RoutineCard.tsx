'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { RoutineDesk } from '../../lib/coach/types';
import { send, useLoad } from './api';
import { CARD, DANGER, PRIMARY, SECONDARY } from './ui';

/** En la página de su atleta: cómo va lo que le mandó. */
export default function RoutineCard({ clientId, onLost }: { clientId: string; onLost: () => void }) {
  const path = `/api/coach/clients/${clientId}/routine`;
  const { status, data, load, retry } = useLoad<{ desk: RoutineDesk }>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const desk = data?.desk;

  async function withdraw() {
    if (!window.confirm('¿Retirar la rutina que le mandaste? Ya no la verá.')) return;
    setError('');
    setBusy(true);
    const result = await send(path, 'DELETE');
    if (result.status === 403) onLost();
    else if (!result.ok) setError('No se pudo retirar. Revisa tu conexión e inténtalo de nuevo.');
    await load();
    setBusy(false);
  }

  return (
    <section aria-label="Su rutina" className={CARD}>
      <h2 className="text-lg font-bold text-text">Su rutina</h2>
      {status === 'error' ? (
        <>
          <p role="alert" className="text-sm text-text">
            No se pudo cargar. Revisa tu conexión.
          </p>
          <button type="button" onClick={retry} className={SECONDARY}>
            Reintentar
          </button>
        </>
      ) : !desk ? (
        <div role="status" className="h-24 animate-pulse rounded-md bg-surface-muted">
          <span className="sr-only">Cargando su rutina…</span>
        </div>
      ) : (
        <>
          {desk.current && (
            <div className="flex flex-col gap-2">
              <p className="break-words text-base text-text">
                <span className="block font-semibold">{desk.current.name}</span>
                <span className="text-sm text-muted">
                  Lleva {desk.current.doneDays} de {desk.current.totalDays} entrenos
                </span>
              </p>
              {desk.current.fromWeek !== null && (
                <Link href={`/coach/${clientId}/rutina?cambiar=1`} className={SECONDARY}>
                  Cambiar lo que falta
                </Link>
              )}
            </div>
          )}
          {desk.sent ? (
            <div className="flex flex-col gap-2">
              <p className="break-words text-base text-text">
                Le mandaste {desk.sent.update ? 'cambios a ' : ''}
                {desk.sent.name}. Todavía no contesta.
              </p>
              <button type="button" disabled={busy} onClick={() => void withdraw()} className={DANGER}>
                Retirarla
              </button>
            </div>
          ) : (
            desk.last?.status === 'declined' && (
              <p className="break-words text-sm text-muted">No empezó {desk.last.name}.</p>
            )
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Link href={`/coach/${clientId}/rutina`} className={PRIMARY}>
            Mandarle una rutina
          </Link>
        </>
      )}
    </section>
  );
}
