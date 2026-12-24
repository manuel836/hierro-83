'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import TrainingCalendar, { dayLabel } from '../../../components/TrainingCalendar';
import type { HistorySession } from '../../../lib/history/store';
import { shiftMonth, toLocalDate } from '../../../lib/stats/calendar';

/** Historial de entrenos: calendario del mes, racha y lista. */
export default function HistorialPage() {
  const [today] = useState(() => toLocalDate(new Date()));
  const [month, setMonth] = useState(() => today.slice(0, 7));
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
    const controller = new AbortController();
    void load(month, controller.signal);
    return () => controller.abort();
  }, [month, attempt, load]);

  const loaded = data?.month === month ? data : null;
  const sessions = loaded?.sessions ?? [];
  const visible = selected ? sessions.filter((s) => s.date === selected) : sessions;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">Historial</h1>

      {loaded && (
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-border bg-surface p-4">
            <dt className="text-sm text-muted">Entrenos del mes</dt>
            <dd className="text-2xl font-bold text-text">{sessions.length}</dd>
          </div>
          <div className="rounded-lg border border-border bg-surface p-4">
            <dt className="text-sm text-muted">Racha</dt>
            <dd className="text-2xl font-bold text-text">
              {loaded.streakWeeks} {loaded.streakWeeks === 1 ? 'semana' : 'semanas'}
            </dd>
          </div>
        </dl>
      )}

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
          className="h-12 rounded-md border border-border-input text-sm font-semibold text-text"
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
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      ) : !loaded ? (
        <p className="text-base text-muted">Cargando historial…</p>
      ) : visible.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface-muted p-4">
          <p className="text-base text-text">
            {selected ? 'Sin entrenos ese día' : 'Sin entrenos este mes'}
          </p>
          <p className="text-sm text-muted">
            Aquí aparecen las sesiones que terminas.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((s) => (
            <li key={s.id}>
              <Link
                href={`/historial/${s.id}`}
                className="flex flex-col gap-1 rounded-lg border border-border bg-surface p-4"
              >
                <span className="break-words text-base font-semibold text-text">{s.name}</span>
                <span className="text-sm text-muted first-letter:uppercase">{dayLabel(s.date)}</span>
                <span className="text-sm text-text">
                  {s.totalSets} series · {s.volumeKg.toLocaleString('es-MX')} kg
                  {s.durationMin !== null && ` · ${s.durationMin} min`}
                  {s.prCount > 0 && ` · ${s.prCount} PR`}
                </span>
                {s.exercises.length > 0 && (
                  <span className="break-words text-sm text-muted">{s.exercises.join(', ')}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
