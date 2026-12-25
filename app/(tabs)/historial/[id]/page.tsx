'use client';

import { useCallback, useEffect, useState, use } from 'react';
import ExerciseThumb from '../../../../components/ExerciseThumb';
import { TechniqueLink } from '../../../../components/SetList';
import { useShelf } from '../../../../components/technique/useShelf';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { dayLabel } from '../../../../components/TrainingCalendar';
import type { HistoryDetail, HistorySet } from '../../../../lib/history/store';
import { loadText } from '../../../../lib/sessions/load';
import { analysisHref } from '../../../../lib/technique/link';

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
  const { sets: analyses } = useShelf();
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
      <Link href="/historial" className="flex h-12 w-fit items-center gap-1 text-sm font-semibold text-accent">
        <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        Historial
      </Link>

      {status === 'loading' ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando entreno…</span>
          <div className="h-28 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />
        </div>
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
          <header className="flex flex-col gap-2">
            <div>
              <h1 className="break-words text-3xl font-extrabold text-text">{session.name}</h1>
              <p className="text-sm text-muted first-letter:uppercase">
                {dayLabel(session.date)}
              </p>
            </div>
            <dl className="flex flex-wrap gap-x-6 gap-y-2">
              {[
                [session.totalSets === 1 ? 'Serie' : 'Series', session.totalSets],
                ['Volumen (kg)', session.volumeKg.toLocaleString('es-MX')],
                ['Minutos', session.durationMin],
                ['PR', session.prCount || null],
              ]
                .filter(([, value]) => value !== null)
                .map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="text-sm text-muted">{label}</dt>
                    <dd className="numeric text-2xl text-text">{value}</dd>
                  </div>
                ))}
            </dl>
            {session.notes && (
              <p className="break-words text-sm text-muted">{session.notes}</p>
            )}
          </header>

          {templateId && (
            <button
              type="button"
              onClick={() => void repeat(templateId)}
              disabled={starting}
              className="h-14 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50"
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
                <h2 className="min-w-0 flex-1 break-words text-base font-bold text-text">
                  {exercise.name}
                </h2>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
              </Link>
              <ol className="flex flex-col gap-1">
                {exercise.sets.map((s, i) => {
                  const analysis = analyses.find((a) => a.setClientId === s.clientId);
                  return (
                    <li
                      key={s.id}
                      className={`text-base tabular-nums text-text ${analysis ? 'flex items-center gap-1' : ''}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="text-muted">{i + 1}. </span>
                        {setText(s)}
                      </span>
                      {analysis && (
                        <TechniqueLink
                          href={analysisHref(analysis.clientId)}
                          done
                          name={`serie ${i + 1} de ${exercise.name}`}
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </>
      )}
    </main>
  );
}
