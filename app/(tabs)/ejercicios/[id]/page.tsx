'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, use } from 'react';
import { ArrowLeft, Trophy } from 'lucide-react';
import ShortList from '../../../../components/ShortList';
import { MUSCLES } from '../../../../lib/exercises/muscles';
import { benchPressDisclaimer } from '../../../../lib/prs/brzycki';
import type {
  ExerciseDetail,
  ExerciseHistory,
} from '../../../../lib/exercises/search';
import { loadText } from '../../../../lib/sessions/load';

const DIFFICULTY = {
  beginner: 'Principiante',
  intermediate: 'Intermedio',
  advanced: 'Avanzado',
} as const;

const SET_TYPE = { normal: '', drop: 'Descendente', failure: 'Al fallo' } as const;

const CARD = 'rounded-lg border border-border bg-surface p-4';

function shortDate(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

function muscleNames(ids: string[] | undefined): string[] {
  return (ids ?? []).map((id) => MUSCLES[id]?.label ?? id);
}

/** Ficha de un ejercicio con el historial propio. */
export default function EjercicioPage(props: { params: Promise<{ id: string }> }) {
  const params = use(props.params);
  const [data, setData] = useState<{
    exercise: ExerciseDetail;
    history: ExerciseHistory;
  } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>(
    'loading',
  );

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await fetch(`/api/exercises/${params.id}`);
      if (res.status === 404) {
        setStatus('missing');
        return;
      }
      if (!res.ok) throw new Error('exercise_failed');
      setData(await res.json());
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <Link
        href="/ejercicios"
        className="flex h-12 w-fit items-center gap-2 text-sm font-semibold text-accent"
      >
        <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        Ejercicios
      </Link>
      {status === 'loading' && (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando ejercicio…</span>
          <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      )}
      {status === 'missing' && (
        <p className="text-base text-text">Ese ejercicio no existe.</p>
      )}
      {status === 'error' && (
        <div role="alert" className={CARD}>
          <p className="text-base text-danger">No se pudo cargar el ejercicio.</p>
          <button
            type="button"
            onClick={load}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      )}
      {status === 'ready' && data && <Detail {...data} />}
    </main>
  );
}

function Detail({
  exercise,
  history,
}: {
  exercise: ExerciseDetail;
  history: ExerciseHistory;
}) {
  const images = [
    { url: exercise.imageStartUrl, label: 'Inicio' },
    { url: exercise.imageEndUrl, label: 'Final' },
  ].filter((image) => image.url);
  const primary = muscleNames(exercise.primary_muscles);
  const facts: Array<[string, string[]]> = [
    ['Músculos principales', primary.length > 0 ? primary : exercise.muscle_groups],
    ['Músculos secundarios', muscleNames(exercise.secondary_muscles)],
    ['Equipo', exercise.equipment],
    ['Dificultad', exercise.difficulty ? [DIFFICULTY[exercise.difficulty]] : []],
  ];
  const disclaimer = benchPressDisclaimer(exercise.name);

  return (
    <>
      <h1 className="break-words text-3xl font-extrabold text-text">{exercise.name}</h1>
      {images.length > 0 && (
        <div className={`grid gap-2 ${images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {images.map((image) => (
            <figure key={image.label} className="flex flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url!}
                alt=""
                loading="lazy"
                className="aspect-square w-full rounded-lg bg-surface-muted object-contain"
              />
              <figcaption className="text-center text-sm text-muted">
                {image.label}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      <dl className="flex flex-col gap-3">
        {facts
          .filter(([, values]) => values.length > 0)
          .map(([term, values]) => (
            <div key={term} className="flex flex-col gap-1">
              <dt className="text-sm text-muted">{term}</dt>
              <dd className="flex flex-wrap gap-2">
                {values.map((value) => (
                  <span
                    key={value}
                    className="rounded-full bg-surface-muted px-3 py-1 text-sm font-semibold text-text first-letter:uppercase"
                  >
                    {value}
                  </span>
                ))}
              </dd>
            </div>
          ))}
      </dl>
      {exercise.description && (
        <p className="text-base text-text">{exercise.description}</p>
      )}
      <NumberedList title="Pasos" items={exercise.instructions} />
      <NumberedList title="Consejos" items={exercise.tips} />
      <section className={CARD}>
        <h2 className="text-lg font-bold text-text">Tu historial</h2>
        {!history.best ? (
          <p className="mt-2 text-base text-muted">Aún no lo has entrenado.</p>
        ) : (
          <>
            {history.best.e1rmKg !== null ? (
              <p className="mt-2 text-base text-text">
                Mejor 1RM estimado:{' '}
                <strong className="numeric text-2xl">
                  {history.best.e1rmKg.toFixed(1)} kg
                </strong>
              </p>
            ) : (
              <p className="mt-2 text-base text-muted">
                Sin 1RM estimado: solo se calcula con series de 1 a 10 reps.
              </p>
            )}
            {disclaimer && <p className="text-sm text-muted">{disclaimer}</p>}
            <p className="text-sm text-muted">
              Peso máximo: {history.best.weightKg} kg · Mayor volumen en una sesión:{' '}
              {Math.round(history.best.volumeKg)} kg
            </p>
            {history.e1rm.length >= 2 && <E1rmChart points={history.e1rm} />}
            <ShortList
              items={history.sessions}
              keyOf={(session) => session.sessionId}
              className="mt-3 flex flex-col gap-3"
              itemClassName="border-t border-border pt-2"
            >
              {(session) => (
                <>
                  <p className="text-sm font-semibold text-text">
                    {shortDate(session.date)}
                  </p>
                  <ol className="text-base text-text">
                    {session.sets.map((set, i) => (
                      <li key={i} className="flex flex-wrap items-center gap-x-2">
                        <span>
                          {loadText(set.weightKg)} × {set.reps}
                          {set.rir !== null ? ` · RIR ${set.rir}` : ''}
                        </span>
                        {SET_TYPE[set.setType] && (
                          <span className="text-sm text-muted">{SET_TYPE[set.setType]}</span>
                        )}
                        {set.isPr && (
                          <span className="flex items-center gap-1 text-sm font-semibold text-success">
                            <Trophy aria-hidden="true" className="h-4 w-4" />
                            Récord
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </ShortList>
          </>
        )}
      </section>
    </>
  );
}

function NumberedList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section className={CARD}>
      <h2 className="text-lg font-bold text-text">{title}</h2>
      <ol className="mt-3 flex flex-col gap-3">
        {items.map((item, i) => (
          <li key={i} className="flex gap-3 text-base text-text">
            <span className="numeric flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-sm">
              {i + 1}
            </span>
            <span className="min-w-0 break-words">{item}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Línea del 1RM estimado. El eje no empieza en cero: va del mínimo al máximo. */
function E1rmChart({ points }: { points: ExerciseHistory['e1rm'] }) {
  const values = points.map((p) => p.kg);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (i: number) => 4 + (i * 312) / (points.length - 1);
  const y = (kg: number) => (max === min ? 50 : 92 - ((kg - min) / (max - min)) * 84);
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <figure className="mt-3 flex flex-col gap-1">
      <svg
        viewBox="0 0 320 100"
        role="img"
        aria-label={`1RM estimado: de ${first.kg} kg el ${shortDate(first.date)} a ${last.kg} kg el ${shortDate(last.date)}`}
        className="w-full"
      >
        <polyline
          points={points.map((p, i) => `${x(i)},${y(p.kg)}`).join(' ')}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2"
        />
        {points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.kg)} r="3" fill="var(--color-accent)" />
        ))}
      </svg>
      <figcaption className="text-sm text-muted">
        1RM estimado, {shortDate(first.date)} a {shortDate(last.date)} (entre {min} y {max} kg)
      </figcaption>
    </figure>
  );
}
