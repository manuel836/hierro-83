'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { CoachClientSummary } from '../../lib/coach/store';

/**
 * Panel de coach — lista de clientes (S18, F07).
 * Solo aparecen las relaciones activas: la lista la
 * impone el servidor (RLS `is_active_coach` + filtro
 * status = 'active' en el store). En v1 el coach es
 * Manuel; los clientes se dan de alta fuera de esta
 * pantalla (la invitación/vínculo queda para T11).
 */
export default function CoachPage() {
  const [clients, setClients] = useState<CoachClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const res = await fetch('/api/coach/clients');
        if (!res.ok) throw new Error('load_failed');
        const json = (await res.json()) as {
          clients: CoachClientSummary[];
        };
        if (!cancelled) setClients(json.clients);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [retry]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Coach</h1>
      <p className="text-sm text-muted">
        Tus clientes con relación activa. Solo tú ves sus datos.
      </p>
      {loading && (
        <div role="status">
          <span className="sr-only">Cargando clientes…</span>
          <div className="h-24 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      )}
      {error && (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-danger">No se pudo cargar la lista de clientes.</p>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      )}
      {!loading && !error && clients.length === 0 && (
        <p className="rounded-lg border border-border bg-surface p-4 text-sm text-muted">
          Aún no tienes clientes activos.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {clients.map((c) => (
          <li key={c.id}>
            <Link
              href={`/coach/${c.clientId}`}
              className="block rounded-lg border border-border bg-surface p-4"
            >
              <p className="text-base font-semibold text-text">
                {c.name ?? 'Cliente'}
              </p>
              {c.email && (
                <p className="text-sm text-muted">{c.email}</p>
              )}
              {c.since && (
                <p className="text-xs text-muted">
                  Cliente desde {c.since.slice(0, 10)}
                </p>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
