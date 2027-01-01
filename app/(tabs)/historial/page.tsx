'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, HeartPulse } from 'lucide-react';
import { TitleBar } from '../../../components/BackButton';
import CardioSheet from '../../../components/cardio/CardioSheet';
import CardioState from '../../../components/cardio/CardioState';
import { useCardio } from '../../../components/cardio/useCardio';
import TrainingCalendar, { dayLabel } from '../../../components/TrainingCalendar';
import { detailOf, KIND_NAMES, type CardioLog } from '../../../lib/cardio/cardio';
import type { HistorySession } from '../../../lib/history/store';
import { useToday } from '../../../components/useToday';
import { shiftMonth } from '../../../lib/stats/calendar';

function monthShort(date: string): string {
  return new Intl.DateTimeFormat('es-MX', { month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

function DayBadge({ date }: { date: string }) {
  return (
    <span
      aria-label={dayLabel(date)}
      role="img"
      className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-md bg-surface-muted"
    >
      <span className="numeric text-lg leading-5 text-text">{Number(date.slice(8))}</span>
      <span className="text-xs text-muted">{monthShort(date)}</span>
    </span>
  );
}

/** Historial de entrenos y cardio: calendario del mes, racha y lista. */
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
  const cardio = useCardio();
  const [editing, setEditing] = useState<CardioLog | null>(null);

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
  const logs = month ? cardio.logs.filter(({ day }) => day.startsWith(month)) : [];
  // El orden es estable: en un mismo día, los entrenos van primero.
  const visible = [
    ...sessions.map((session) => ({ date: session.date, session, log: null })),
    ...logs.map((log) => ({ date: log.day, session: null, log })),
  ]
    .filter(({ date }) => !selected || date === selected)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <TitleBar href="/entreno" label="Volver a Entreno">
        Historial
      </TitleBar>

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
        cardio={logs.map((l) => l.day)}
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

      <CardioState state={cardio.state} pending={cardio.pending} />

      {error && (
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
      )}
      {/* Sin red, el cardio sigue: está en el teléfono. */}
      {!error && !loaded ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando historial…</span>
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : visible.length === 0 ? (
        !error && (
          <div className="rounded-lg bg-surface-muted p-4">
            <p className="text-base text-text">
              {selected ? 'Sin entrenos ese día' : 'Sin entrenos este mes'}
            </p>
            <p className="text-sm text-muted">Aquí aparecen las sesiones que terminas y el cardio que anotas.</p>
            <Link
              href="/entreno"
              className="flex h-12 w-fit items-center text-sm font-semibold text-accent"
            >
              Ir a entrenar
            </Link>
          </div>
        )
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface px-4">
          {visible.map(({ session: s, log }) =>
            s ? (
              <li key={s.id}>
                <Link href={`/historial/${s.id}`} className="flex items-center gap-3 py-3">
                  <DayBadge date={s.date} />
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
            ) : (
              <li key={log.id}>
                <button type="button" onClick={() => setEditing(log)} className="flex w-full items-center gap-3 py-3 text-left">
                  <DayBadge date={log.day} />
                  <span className="min-w-0 flex-1 break-words">
                    <span className="flex items-center gap-2 text-base font-bold text-text">
                      <HeartPulse aria-hidden="true" className="h-4 w-4 shrink-0 text-accent" />
                      {KIND_NAMES[log.kind]}
                    </span>
                    <span className="block text-sm text-muted">{detailOf(log)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
                </button>
              </li>
            ),
          )}
        </ul>
      )}

      <CardioSheet
        open={editing !== null}
        log={editing}
        logs={cardio.logs}
        today={today}
        onSave={(log) => void cardio.save(log)}
        onRemove={(id) => void cardio.remove(id)}
        onClose={() => setEditing(null)}
      />
    </main>
  );
}
