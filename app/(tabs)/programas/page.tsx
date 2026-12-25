'use client';

import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import ProgramCard from '../../../components/ProgramCard';
import { sessionHref } from '../../../lib/sessions/link';
import { startWorkout } from '../../../lib/sessions/start';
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
      router.push(sessionHref(day.sessionId));
      return;
    }
    setBusy(true);
    setStartError(false);
    try {
      const { sessionId } = await startWorkout({ programId: program.id, dayId: day.id });
      router.push(sessionHref(sessionId));
    } catch {
      setStartError(true);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <Link
        href="/entreno"
        className="flex h-12 w-fit items-center gap-1 text-sm font-semibold text-accent"
      >
        <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        Volver a Entreno
      </Link>
      <h1 className="text-3xl font-extrabold text-text">Programas</h1>

      <Link
        href="/programas/personal"
        className="flex items-center gap-3 rounded-lg bg-accent-soft p-5"
      >
        <Sparkles aria-hidden="true" className="h-6 w-6 shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold text-text">Hazlo a tu medida</span>
          <span className="block text-sm text-muted">
            Según tu objetivo, días, tiempo y equipo
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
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
            className="mt-3 h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
          >
            Reintentar
          </button>
        </div>
      ) : !data ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando programas…</span>
          <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : (
        <>
          {data.active && (
            <ProgramCard
              program={data.active}
              busy={busy}
              plain
              onStart={() => void start(data.active!)}
            />
          )}

          <h2 className="text-lg font-bold text-text">Catálogo</h2>
          <ul className="divide-y divide-border rounded-lg border border-border bg-surface px-4">
            {data.catalog.map((entry) => (
              <li key={entry.slug}>
                <Link
                  href={`/programas/${entry.slug}`}
                  aria-label={`Ver ${entry.name}`}
                  className="flex items-center gap-3 py-3"
                >
                  <span className="min-w-0 flex-1 break-words">
                    <span className="block text-base font-bold text-text">{entry.name}</span>
                    <span className="block text-sm font-semibold text-text">
                      {entry.daysPerWeek} {entry.daysPerWeek === 1 ? 'día' : 'días'} por
                      semana · {entry.weeks} {entry.weeks === 1 ? 'semana' : 'semanas'}
                    </span>
                    <span className="line-clamp-2 text-sm text-muted">{entry.audience}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>

          {data.past.length > 0 && (
            <>
              <h2 className="text-lg font-bold text-text">Otros programas</h2>
              <ul className="divide-y divide-border rounded-lg border border-border bg-surface px-4">
                {data.past.map((program) => (
                  <li key={program.id}>
                    <Link href={`/programas/${program.id}`} className="flex items-center gap-3 py-3">
                      <span className="min-w-0 flex-1 break-words">
                        <span className="block text-base font-semibold text-text">
                          {program.name}
                        </span>
                        <span className="block text-sm text-muted">
                          {program.status === 'active'
                            ? 'De tu coach · activo'
                            : program.status === 'completed'
                              ? 'Terminado'
                              : 'Archivado'}
                          {program.config ? ` · ciclo ${program.config.cycle}` : ''}
                          {program.startedOn ? ` · desde ${program.startedOn}` : ''}
                        </span>
                      </span>
                      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <p className="text-xs text-muted">
            Los programas son una guía general, no un consejo médico. Si hay
            dolor, ajusta o detente.
          </p>
        </>
      )}
    </main>
  );
}
