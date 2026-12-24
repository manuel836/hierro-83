'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import TrainingCalendar, { dayLabel } from '../../../components/TrainingCalendar';
import type { HistorySession } from '../../../lib/history/store';
import { useToday } from '../../../components/useToday';
import { shiftMonth } from '../../../lib/stats/calendar';

function monthShort(date: string): string {
  return new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** Historial de entrenos: calendario del mes, racha y lista. */
export default function HistorialPage() {
  const today = useToday();
  /** null: el mes en curso. */
  const [chosen, setMonth] = useState<string | null>(null);
  const month = chosen ?? today.slice(0, 7);
  const [selected, setSelected] = useState<string | null>(null);
  const [data, setData] = useState<{
    month: string;
    sessions: HistorySession[];
    streakWeeks: number;
  } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async (target: string, signal: AbortSignal) => {
    setError(false);
    try {
      const res = await fetch(`/api/history?month=${target}`, { signal });
      if (!res.ok) throw new Error('history_load_failed');
      const body = (await res.json()) as {
        sessions: HistorySession[];
        streakWeeks: number;
      };
      setData({ month: target, ...body });
    } catch {
      if (!signal.aborted) setError(true);
    }
  }, []);

  useEffect(() => {
    if (!month) return;
    const controller = new AbortController();
    void load(month, controller.signal);
    return () => controller.abort();
  }, [month, attempt, load]);

  const loaded = data?.month === month ? data : null;
  const sessions = loaded?.sessions ?? [];
  const visible = selected ? sessions.filter((s) => s.date === selected) : sessions;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Historial</h1>

      {/* Siempre a la vista: si aparecieran al cargar, el calendario brincaría
          bajo el dedo en cada cambio de mes. */}
      <dl className="grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-border bg-surface p-4">
          <dt className="text-sm text-muted">Entrenos del mes</dt>
          <dd className="numeric text-3xl text-text">{loaded ? sessions.length : '–'}</dd>
        </div>
        <div className="rounded-lg border border-border bg-surface p-4">
          <dt className="text-sm text-muted">Racha</dt>
          <dd className="text-sm text-muted">
            <span className="numeric text-3xl text-text">{data?.streakWeeks ?? '–'}</span>{' '}
            {data?.streakWeeks === 1 ? 'semana' : 'semanas'}
          </dd>
        </div>
      </dl>

      <TrainingCalendar
        month={month}
        trained={sessions.map((s) => s.date)}
        selected={selected}
        today={today}
        onSelect={setSelected}
        onMonth={(delta) => {
          setSelected(null);
          setMonth(shiftMonth(month, delta));
        }}
      />

      {selected && (
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="h-12 rounded-md bg-surface-muted text-sm font-semibold text-text"
        >
          Ver todo el mes
        </button>
      )}

      {error ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">No se pudo cargar el historial.</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="mt-3 h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
          >
            Reintentar
          </button>
        </div>
      ) : !loaded ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando historial…</span>
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-base text-text">
            {selected ? 'Sin entrenos ese día' : 'Sin entrenos este mes'}
          </p>
          <p className="text-sm text-muted">Aquí aparecen las sesiones que terminas.</p>
          <Link
            href="/entreno"
            className="flex h-12 w-fit items-center text-sm font-semibold text-accent"
          >
            Ir a entrenar
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface px-4">
          {visible.map((s) => (
            <li key={s.id}>
              <Link href={`/historial/${s.id}`} className="flex items-center gap-3 py-3">
                <span
                  aria-label={dayLabel(s.date)}
                  role="img"
                  className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-md bg-surface-muted"
                >
                  <span className="numeric text-lg leading-5 text-text">
                    {Number(s.date.slice(8))}
                  </span>
                  <span className="text-xs text-muted">{monthShort(s.date)}</span>
                </span>
                <span className="min-w-0 flex-1 break-words">
                  <span className="block text-base font-bold text-text">{s.name}</span>
                  <span className="block text-sm text-muted">
                    <span className="numeric text-text">{s.totalSets}</span>{' '}
                    {s.totalSets === 1 ? 'serie' : 'series'} ·{' '}
                    <span className="numeric text-text">
                      {s.volumeKg.toLocaleString('es-MX')}
                    </span>{' '}
                    kg
                    {s.durationMin !== null && (
                      <>
                        {' · '}
                        <span className="numeric text-text">{s.durationMin}</span> min
                      </>
                    )}
                    {s.prCount > 0 && ` · ${s.prCount} PR`}
                  </span>
                  {s.exercises.length > 0 && (
                    <span className="line-clamp-2 text-sm text-muted">
                      {s.exercises.join(', ')}
                    </span>
                  )}
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
