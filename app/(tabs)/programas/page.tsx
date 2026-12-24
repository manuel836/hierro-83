'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ProgramCard from '../../../components/ProgramCard';
import { requestDayStart } from '../../../lib/programs/client';
import type {
  ActiveProgram,
  CatalogEntry,
  ProgramInfo,
} from '../../../lib/programs/store';

interface Overview {
  active: ActiveProgram | null;
  catalog: CatalogEntry[];
  past: ProgramInfo[];
}

/** Programas de fuerza: el activo, el catálogo y los anteriores. */
export default function ProgramasPage() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  const [startError, setStartError] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    setData(null);
    try {
      const res = await fetch('/api/programs');
      if (!res.ok) throw new Error('programs_load_failed');
      setData((await res.json()) as Overview);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function start(program: ActiveProgram) {
    const day = program.nextDay;
    if (!day) return;
    if (day.status === 'in_progress' && day.sessionId) {
      router.push(`/entreno/${day.sessionId}`);
      return;
    }
    setBusy(true);
    setStartError(false);
    try {
      const { sessionId } = await requestDayStart(program.id, day.id);
      router.push(`/entreno/${sessionId}`);
    } catch {
      setStartError(true);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">Programas</h1>
      <Link href="/entreno" className="flex h-12 w-fit items-center text-sm font-semibold text-accent">
        Volver a Entreno
      </Link>

      {startError && (
        <p role="alert" className="rounded-lg border border-border bg-surface p-4 text-base text-danger">
          No se pudo empezar el entreno. Inténtalo de nuevo.
        </p>
      )}

      {error ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">No se pudieron cargar los programas.</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      ) : !data ? (
        <p className="text-base text-muted">Cargando programas…</p>
      ) : (
        <>
          {data.active ? (
            <ProgramCard
              program={data.active}
              busy={busy}
              onStart={() => void start(data.active!)}
            />
          ) : (
            <p className="rounded-lg border border-border bg-surface-muted p-4 text-base text-text">
              No tienes un programa activo. Elige uno del catálogo.
            </p>
          )}

          <h2 className="text-lg font-semibold text-text">Catálogo</h2>
          <ul className="flex flex-col gap-3">
            {data.catalog.map((entry) => (
              <li key={entry.slug} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
                <h3 className="text-lg font-semibold text-text">{entry.name}</h3>
                <p className="text-sm text-muted">
                  {entry.daysPerWeek} días por semana · {entry.weeks} semanas
                </p>
                <p className="text-base text-text">{entry.summary}</p>
                <p className="text-sm text-muted">Para quién: {entry.audience}</p>
                <Link
                  href={`/programas/${entry.slug}`}
                  aria-label={`Ver ${entry.name}`}
                  className="flex h-12 items-center justify-center rounded-md border border-border bg-surface px-5 text-sm font-semibold text-text"
                >
                  Ver programa
                </Link>
              </li>
            ))}
          </ul>

          {data.past.length > 0 && (
            <>
              <h2 className="text-lg font-semibold text-text">Otros programas</h2>
              <ul className="flex flex-col gap-2">
                {data.past.map((program) => (
                  <li key={program.id}>
                    <Link
                      href={`/programas/${program.id}`}
                      className="flex min-h-12 flex-col justify-center rounded-lg border border-border bg-surface p-4"
                    >
                      <span className="text-base text-text">{program.name}</span>
                      <span className="text-sm text-muted">
                        {program.status === 'active'
                          ? 'De tu coach · activo'
                          : program.status === 'completed'
                            ? 'Terminado'
                            : 'Archivado'}
                        {program.config ? ` · ciclo ${program.config.cycle}` : ''}
                        {program.startedOn ? ` · desde ${program.startedOn}` : ''}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="text-sm text-muted">
            Los programas son una guía general, no un consejo médico. Si hay
            dolor, ajusta o detente.
          </p>
        </>
      )}
    </main>
  );
}
