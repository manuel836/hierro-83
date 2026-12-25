'use client';

import {
  Check,
  ChevronRight,
  Flame,
  Play,
  Scale,
  Sparkles,
  Utensils,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { NutriReviewBanner } from '../../../components/nutriplan/PlanCard';
import ReviewBanner from '../../../components/planner/ReviewBanner';
import ProgressRing from '../../../components/ProgressRing';
import { count, num } from '../../../lib/format';
import CopyNote from '../../../components/session/CopyNote';
import { useOpenWorkout } from '../../../components/session/useOpenWorkout';
import { useToday } from '../../../components/useToday';
import { getWithCopy, SignedOut } from '../../../lib/offline/copy';
import { sessionHref } from '../../../lib/sessions/link';
import { hasDay, refreshReady } from '../../../lib/sessions/ready-copy';
import { startWorkout, StartError } from '../../../lib/sessions/start';
import type { TodaySummary } from '../../../lib/today/store';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const CARD = 'rounded-lg border border-border bg-surface p-4';
const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';

function longDate(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

function greeting(name: string): string {
  const hour = new Date().getHours();
  const hello =
    hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const first = name.trim().split(/\s+/)[0];
  return first ? `${hello}, ${first}` : hello;
}

/** Hoy: qué toca, cómo va la semana, qué falta de comer y el peso. */
export default function HoyPage() {
  const router = useRouter();
  const [today, setToday] = useState<TodaySummary | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'signed-out' | 'error'>(
    'loading',
  );
  const [copy, setCopy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState('');
  const { open: openSession, waitsUpload, trainedOn } = useOpenWorkout(today?.openSession ?? null);
  const localDate = useToday();

  const load = useCallback(async () => {
    try {
      const { body, copy } = await getWithCopy<{ today: TodaySummary }>('/api/today');
      setToday(body.today);
      setCopy(copy);
      setState('ready');
      const next = body.today.program?.nextDay;
      // Programa nuevo o día siguiente: se guarda para poder empezarlo sin señal.
      if (!copy && next && !hasDay(next.id)) void refreshReady(true);
    } catch (error) {
      if (error instanceof SignedOut) setState('signed-out');
      else setState((prev) => (prev === 'ready' ? prev : 'error'));
    }
  }, []);

  useEffect(() => {
    void load();
    // Al volver a la app puede ser otro día.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  async function startProgramDay() {
    const program = today?.program;
    if (!program?.nextDay) return;
    setStartError('');
    setBusy(true);
    try {
      const { sessionId } = await startWorkout({ programId: program.id, dayId: program.nextDay.id });
      router.push(sessionHref(sessionId));
    } catch (error) {
      setStartError(
        error instanceof StartError
          ? error.message
          : 'No se pudo empezar el entreno. Inténtalo de nuevo.',
      );
      setBusy(false);
    }
  }

  if (state !== 'ready' || !today) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
        <h1 className="text-3xl font-extrabold text-text">Hoy</h1>
        {state === 'loading' && (
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">Cargando…</span>
            <div className="h-44 animate-pulse rounded-lg bg-surface-muted" />
            <div className="h-24 animate-pulse rounded-lg bg-surface-muted" />
            <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
          </div>
        )}
        {state === 'signed-out' && (
          <section className={`${CARD} flex flex-col gap-4`}>
            <p className="text-base text-text">
              Entra para ver qué te toca hoy y guardar tu progreso.
            </p>
            <Link href="/entrar" className={PRIMARY}>
              Entrar con mi correo
            </Link>
          </section>
        )}
        {state === 'error' && (
          <section role="alert" className={`${CARD} flex flex-col gap-4`}>
            <p className="text-base text-text">
              No se pudo cargar tu día. Tus entrenos siguen disponibles.
            </p>
            <button
              type="button"
              onClick={() => {
                setState('loading');
                void load();
              }}
              className={PRIMARY}
            >
              Reintentar
            </button>
          </section>
        )}
      </main>
    );
  }

  const { program, nutrition, weight } = today;
  const week = today.week.map((d) => ({ ...d, trained: d.trained || trainedOn(d.date) }));
  const next = program?.nextDay ?? null;
  // Recién terminado y sin subir: el servidor todavía no sabe cuál sigue.
  const justDone = next !== null && waitsUpload(next.id);
  // Una copia de otro día sirve para entrenar, pero no dice cómo va hoy.
  const outdated = copy && localDate !== '' && localDate !== today.date;
  const done = week.filter((d) => d.trained).length;
  const trainedToday = week.some((d) => d.date === today.date && d.trained);
  const left = Math.round(nutrition.target.kcal - nutrition.totals.kcal);
  const macros = [
    { label: 'Proteína', value: nutrition.totals.proteinG, goal: nutrition.target.proteinG },
    { label: 'Carbos', value: nutrition.totals.carbsG, goal: nutrition.target.carbsG },
    { label: 'Grasa', value: nutrition.totals.fatG, goal: nutrition.target.fatG },
  ];

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div>
        <p className="text-sm text-muted first-letter:uppercase">
          {longDate(outdated ? localDate : today.date)}
        </p>
        <h1 className="text-3xl font-extrabold text-text">{greeting(today.name)}</h1>
      </div>
      {copy && <CopyNote />}

      <section
        aria-label="Entreno de hoy"
        className="flex flex-col gap-4 rounded-lg bg-accent-soft p-5"
      >
        {openSession ? (
          <>
            <div>
              <p className="text-sm font-semibold text-accent">
                {openSession.paused ? 'En pausa' : 'En curso'}
              </p>
              <h2 className="text-2xl font-bold text-text">Tienes un entreno abierto</h2>
            </div>
            <Link href={sessionHref(openSession.id)} className={PRIMARY}>
              <Play aria-hidden="true" className="h-5 w-5" />
              Continuar entreno
            </Link>
          </>
        ) : justDone ? (
          <div>
            <h2 className="text-2xl font-bold text-text">Terminaste {next.title}</h2>
            <p className="mt-1 text-base text-muted">
              Está guardado en tu teléfono. Se sube cuando vuelva la señal, y ahí verás lo que sigue.
            </p>
          </div>
        ) : program && next ? (
          <>
            <div>
              <p className="text-sm font-semibold text-accent">
                {program.name} · Semana {next.week} de {program.weeks}
              </p>
              <h2 className="break-words text-2xl font-bold text-text">
                {trainedToday ? 'Lo siguiente: ' : ''}
                {next.title}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {next.prescription
                  .slice(0, 3)
                  .map((e) => e.name)
                  .join(' · ')}
                {next.prescription.length > 3
                  ? ` y ${next.prescription.length - 3} más`
                  : ''}
              </p>
            </div>
            {next.prescription.length > 0 && (
              <button
                type="button"
                onClick={() => void startProgramDay()}
                disabled={busy}
                className={PRIMARY}
              >
                <Play aria-hidden="true" className="h-5 w-5" />
                Empezar entreno
              </button>
            )}
            <Link
              href={`/programas/${program.id}`}
              className="flex h-12 items-center justify-center text-sm font-semibold text-accent"
            >
              Ver el programa completo
            </Link>
          </>
        ) : (
          <>
            <div>
              <h2 className="text-2xl font-bold text-text">
                {program ? 'Terminaste tu programa' : 'Crea tu rutina a la medida'}
              </h2>
              <p className="mt-1 text-base text-muted">
                Contesta unas preguntas y arma un plan según tu objetivo, tus días y
                tu equipo.
              </p>
            </div>
            <Link
              href={
                program?.config?.planner
                  ? `/programas/personal?desde=${program.id}`
                  : '/programas/personal'
              }
              className={PRIMARY}
            >
              <Sparkles aria-hidden="true" className="h-5 w-5" />
              {program ? 'Crear el siguiente' : 'Crear mi rutina'}
            </Link>
            <Link
              href="/entreno"
              className="flex h-12 items-center justify-center text-sm font-semibold text-accent"
            >
              Usar una rutina que ya tengo
            </Link>
          </>
        )}
        {startError && (
          <p role="alert" className="text-sm text-danger">
            {startError}
          </p>
        )}
      </section>

      {!outdated && (
        <>
          {/* Dos avisos van juntos y pegados; sin ninguno no ocupan espacio. */}
          <div className="flex flex-col gap-2 empty:hidden">
            {program && <ReviewBanner programId={program.id} review={today.review} />}
            <NutriReviewBanner review={today.nutritionReview} />
          </div>

          <Link href="/historial" aria-label="Ver historial" className={`${CARD} flex flex-col gap-3`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-text">
                {count(done, 'entreno', 'entrenos')} esta semana
              </h2>
              {today.streakWeeks > 1 && (
                <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-accent">
                  <Flame aria-hidden="true" className="h-4 w-4" />
                  {today.streakWeeks} semanas
                </span>
              )}
            </div>
            <ul className="grid grid-cols-7 gap-1">
              {week.map((day, i) => {
                const isToday = day.date === today.date;
                return (
                  <li key={day.date} className="flex flex-col items-center gap-1">
                    <span className={`text-xs ${isToday ? 'font-bold text-accent' : 'text-muted'}`}>
                      {WEEKDAYS[i]}
                    </span>
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold ${
                        day.trained
                          ? 'bg-accent text-on-accent'
                          : isToday
                            ? 'border-2 border-accent text-text'
                            : 'bg-surface-muted text-muted'
                      }`}
                    >
                      {day.trained ? (
                        <Check role="img" aria-label={`Día ${Number(day.date.slice(8))}: entrenaste`} className="h-4 w-4" />
                      ) : (
                        Number(day.date.slice(8))
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Link>

          <Link href="/nutricion" className={`${CARD} flex flex-col gap-4`}>
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-text">
                <Utensils aria-hidden="true" className="h-4 w-4 text-accent" />
                Nutrición
              </h2>
              <ChevronRight aria-hidden="true" className="h-5 w-5 text-muted" />
            </div>
            {today.nutritionReview?.tracking === 'portions' ? (
              <p className="text-base text-muted">Sigue tus porciones del día. Aquí está tu guía y tu menú.</p>
            ) : nutrition.status === 'empty' ? (
              <p className="text-base text-muted">
                Sin registros hoy. Tu objetivo es {num(nutrition.target.kcal, 0)} kcal y{' '}
                {num(nutrition.target.proteinG, 0)} g de proteína.
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-4">
                <ProgressRing
                  value={nutrition.totals.kcal / nutrition.target.kcal}
                  label={`${num(nutrition.totals.kcal, 0)} de ${num(nutrition.target.kcal, 0)} kcal`}
                >
                  <span className="numeric text-xl leading-none">{num(Math.abs(left), 0)}</span>
                  <span className="text-xs text-muted">
                    {left >= 0 ? 'kcal faltan' : 'kcal de más'}
                  </span>
                </ProgressRing>
                <dl className="flex min-w-[7.5rem] flex-1 flex-col gap-2">
                  {macros.map((m) => (
                    <div key={m.label} className="flex flex-col gap-1">
                      <div className="flex min-w-0 flex-wrap justify-between gap-x-2 text-sm">
                        <dt className="min-w-0 text-muted">{m.label}</dt>
                        <dd className="whitespace-nowrap font-semibold tabular-nums text-text">
                          {num(m.value, 0)} / {num(m.goal, 0)} g
                        </dd>
                      </div>
                      <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.min(100, (m.value / Math.max(1, m.goal)) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </Link>

          <Link href="/progreso" className={`${CARD} flex items-center gap-4`}>
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-muted text-accent">
              <Scale aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-text">Peso corporal</h2>
              <p className="text-sm text-muted">
                {weight === null
                  ? 'Aún sin registros recientes'
                  : weight.change === null
                    ? 'Registra otra vez para ver el cambio'
                    : weight.change.kg === 0
                      ? `Igual que el ${shortDate(weight.change.since)}`
                      : `${weight.change.kg > 0 ? '+' : '−'}${Math.abs(weight.change.kg)} kg desde el ${shortDate(weight.change.since)}`}
              </p>
            </div>
            {weight && <span className="numeric shrink-0 text-xl text-text">{weight.kg} kg</span>}
          </Link>
        </>
      )}
    </main>
  );
}
