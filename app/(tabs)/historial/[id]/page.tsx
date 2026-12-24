'use client';

import { useCallback, useEffect, useState, use } from 'react';
import ExerciseThumb from '../../../../components/ExerciseThumb';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { dayLabel } from '../../../../components/TrainingCalendar';
import type { HistoryDetail, HistorySet } from '../../../../lib/history/store';
import { loadText } from '../../../../lib/sessions/load';

const SIDE_LABELS = { both: '', left: 'izquierda', right: 'derecha' };
const TYPE_LABELS = { normal: '', drop: 'descendente', failure: 'al fallo' };

function setText(s: HistorySet): string {
  return [
    `${loadText(s.weightKg)} × ${s.reps}`,
    s.rir !== null ? `RIR ${s.rir}` : '',
    SIDE_LABELS[s.side],
    s.isWarmup ? 'calentamiento' : TYPE_LABELS[s.setType],
    s.isPr ? 'PR' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Un entreno terminado, con opción de repetirlo. */
export default function HistorialDetallePage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const router = useRouter();
  const [session, setSession] = useState<HistoryDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await fetch(`/api/history/${params.id}`);
      if (res.status === 404 || res.status === 400) {
        setStatus('missing');
        return;
      }
      if (!res.ok) throw new Error('history_load_failed');
      setSession(((await res.json()) as { session: HistoryDetail }).session);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function repeat(templateId: string) {
    setStarting(true);
    setStartError(false);
    setActiveSessionId(null);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, clientId: crypto.randomUUID() }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        session?: { id?: string };
        sessionId?: string;
      };
      if (res.ok && body.session?.id) {
        router.push(`/entreno/${body.session.id}`);
        return;
      }
      if (res.status === 409 && body.sessionId) setActiveSessionId(body.sessionId);
      else setStartError(true);
    } catch {
      setStartError(true);
    }
    setStarting(false);
  }

  const templateId = session?.templateId;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <Link href="/historial" className="flex h-12 items-center gap-1 text-base text-text">
        <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        Historial
      </Link>

      {status === 'loading' ? (
        <p className="text-base text-muted">Cargando entreno…</p>
      ) : status === 'missing' ? (
        <p className="text-base text-text">Ese entreno no existe o aún no está terminado.</p>
      ) : status === 'error' || !session ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">No se pudo cargar el entreno.</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <h1 className="break-words text-2xl font-bold text-text">{session.name}</h1>
            <p className="text-sm text-muted first-letter:uppercase">{dayLabel(session.date)}</p>
            <p className="text-base text-text">
              {session.totalSets} series · {session.volumeKg.toLocaleString('es-MX')} kg
              {session.durationMin !== null && ` · ${session.durationMin} min`}
              {session.prCount > 0 && ` · ${session.prCount} PR`}
            </p>
            {session.notes && (
              <p className="break-words text-sm text-muted">{session.notes}</p>
            )}
          </header>

          {templateId && (
            <button
              type="button"
              onClick={() => void repeat(templateId)}
              disabled={starting}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              {starting ? 'Empezando…' : 'Repetir entreno'}
            </button>
          )}
          {startError && (
            <p role="alert" className="text-sm text-danger">
              No se pudo empezar el entreno. Reintenta.
            </p>
          )}
          {activeSessionId && (
            <div role="alert" className="rounded-lg border border-border bg-surface p-4">
              <p className="text-base text-text">Ya tienes una sesión en curso.</p>
              <button
                type="button"
                onClick={() => router.push(`/entreno/${activeSessionId}`)}
                className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
              >
                Continuar sesión
              </button>
            </div>
          )}

          {session.exercises.length === 0 && (
            <p className="text-base text-muted">Este entreno no tiene series.</p>
          )}
          {session.exercises.map((exercise) => (
            <section
              key={exercise.id}
              aria-label={exercise.name}
              className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
            >
              <Link href={`/ejercicios/${exercise.id}`} className="flex min-h-12 items-center gap-3">
                <ExerciseThumb src={exercise.imageUrl} />
                <h2 className="min-w-0 break-words text-base font-semibold text-text underline">
                  {exercise.name}
                </h2>
              </Link>
              <ol className="flex flex-col gap-1">
                {exercise.sets.map((s, i) => (
                  <li key={s.id} className="text-base text-text">
                    <span className="text-muted">{i + 1}. </span>
                    {setText(s)}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
