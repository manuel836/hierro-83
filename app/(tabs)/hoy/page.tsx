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
import { useEffect, useState } from 'react';
import ProgressRing from '../../../components/ProgressRing';
import AskBar from '../../../components/ai/AskBar';
import CardioCard from '../../../components/cardio/CardioCard';
import CoachCard, { useCoachNews } from '../../../components/coach/CoachCard';
import { legDay } from '../../../lib/cardio/cardio';
import { count, num } from '../../../lib/format';
import GoalsToday from '../../../components/goals/GoalsToday';
import MeetCard from '../../../components/meet/MeetCard';
import CopyNote from '../../../components/session/CopyNote';
import { useOpenWorkout } from '../../../components/session/useOpenWorkout';
import { useToday } from '../../../components/useToday';
import { useWithCopy } from '../../../components/useWithCopy';
import RestCard from '../../../components/today/RestCard';
import ReviewBanner from '../../../components/weekly/ReviewBanner';
import { WEEKDAY_NAMES } from '../../../lib/planner/focus';
import { facing, weekdayOf } from '../../../lib/programs/next';
import { sessionHref } from '../../../lib/sessions/link';
import { hasDay, refreshReady } from '../../../lib/sessions/ready-copy';
import { startWorkout, StartError } from '../../../lib/sessions/start';
import { isPortions, rememberPortions } from '../../../lib/nutriplan/portions';
import { addDays } from '../../../lib/stats/calendar';
import { macroState } from '../../../lib/nutrition/totals';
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

/** Hoy: qué toca, qué espera respuesta, la comida, el sueño y el agua, la semana, las metas y el peso. */
export default function HoyPage() {
  const router = useRouter();
  const { status, body, copy, load, retry } = useWithCopy<{ today: TodaySummary }>('/api/today');
  const today = body?.today;
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState('');
  const { open: openSession, finishedDay, trainedOn } = useOpenWorkout(today?.openSession);
  const localDate = useToday();
  // Se pide junto con el día, para que la tarjeta no empuje lo de abajo al llegar tarde.
  const coachNews = useCoachNews();

  // Si apenas dejó de contar, una copia todavía no lo sabe: basta con que lo recuerde el teléfono.
  const silent = copy ? today?.silent || isPortions() : (today?.silent ?? isPortions());
  useEffect(() => {
    if (!copy && typeof today?.silent === 'boolean') rememberPortions(today.silent);
  }, [copy, today?.silent]);

  // Con cada sesión en su día, la de hoy: una copia puede ser de hace días.
  const program = today?.program
    ? facing(today.program, localDate || today.date, finishedDay)
    : null;

  // Programa nuevo, lo que sigue o un día que se reabrió: se guarda para poder empezarlo sin señal.
  const ahead = today?.program?.coming?.map(({ day }) => day) ?? [today?.program?.nextDay];
  const dayIds = copy ? [] : ahead.flatMap((day) => (day ? [day.id] : []));
  const wanted = dayIds.join();
  const reopened = dayIds.some(finishedDay);
  useEffect(() => {
    if (wanted && (reopened || !wanted.split(',').every(hasDay))) void refreshReady(true);
  }, [wanted, reopened]);

  useEffect(() => {
    // Al volver a la app puede ser otro día.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  async function startProgramDay() {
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

  if (!today) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
        <h1 className="text-3xl font-extrabold text-text">Hoy</h1>
        {status === 'loading' && (
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">Cargando…</span>
            <div className="h-44 animate-pulse rounded-lg bg-surface-muted" />
            <div className="h-24 animate-pulse rounded-lg bg-surface-muted" />
            <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
          </div>
        )}
        {status === 'signed-out' && (
          <section className={`${CARD} flex flex-col gap-4`}>
            <p className="text-base text-text">
              Entra para ver qué te toca hoy y guardar tu progreso.
            </p>
            <Link href="/entrar" className={PRIMARY}>
              Entrar con mi correo
            </Link>
          </section>
        )}
        {status === 'error' && (
          <section role="alert" className={`${CARD} flex flex-col gap-4`}>
            <p className="text-base text-text">
              No se pudo cargar tu día. Tus entrenos siguen disponibles.
            </p>
            <button type="button" onClick={() => void retry()} className={PRIMARY}>
              Reintentar
            </button>
          </section>
        )}
      </main>
    );
  }

  const { nutrition, weight } = today;
  const week = today.week.map((d) => ({ ...d, trained: d.trained || trainedOn(d.date) }));
  const next = program?.nextDay ?? null;
  // Terminado aquí: esto que se ve es de antes de que el servidor lo supiera.
  const justDone = next !== null && finishedDay(next.id);
  // Una copia de otro día sirve para entrenar, pero no dice cómo va hoy.
  const outdated = copy && localDate !== '' && localDate !== today.date;
  const done = week.filter((d) => d.trained).length;
  const trainedToday = week.some((d) => d.date === today.date && d.trained);
  // Con la semana repartida, dice qué día le toca; si va por orden, solo lo que sigue.
  const day = localDate || today.date;
  const on = program?.nextOn;
  const when =
    on === day || (!on && !trainedToday)
      ? ''
      : on === addDays(day, 1)
        ? 'Mañana: '
        : on && on > day
          ? `El ${WEEKDAY_NAMES[weekdayOf(on)]}: `
          : 'Lo siguiente: ';
  // Puede entrenar hoy y todavía no empieza.
  const trains = !openSession && next !== null && !justDone && !trainedToday && when === '';
  const legs = legDay(program, day, finishedDay);
  // Para la meta de agua: no baja al terminar. Sin día fijo no se sabe si hoy toca.
  const trainsToday = openSession || trainedToday || on === day ? true : on ? false : null;
  const left = Math.round(nutrition.target.kcal - nutrition.totals.kcal);
  const macros = [
    { macro: 'protein' as const, label: 'Proteína', value: nutrition.totals.proteinG, goal: nutrition.target.proteinG },
    { macro: 'carbs' as const, label: 'Carbos', value: nutrition.totals.carbsG, goal: nutrition.target.carbsG },
    { macro: 'fat' as const, label: 'Grasa', value: nutrition.totals.fatG, goal: nutrition.target.fatG },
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
              Ya quedó guardado. Lo que sigue aparece en cuanto haya señal.
            </p>
          </div>
        ) : program && next ? (
          <>
            <div>
              <p className="text-sm font-semibold text-accent">
                {program.name} · Semana {next.week} de {program.weeks}
              </p>
              <h2 className="break-words text-2xl font-bold text-text">
                {when}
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
                {program?.slug === 'coach'
                  ? 'Si tienes coach, te puede mandar la siguiente. También puedes armar la tuya.'
                  : 'Contesta unas preguntas y arma un plan según tu objetivo, tus días y tu equipo.'}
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
              {program && program.slug !== 'coach' ? 'Crear el siguiente' : 'Crear mi rutina'}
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

      <MeetCard date={program?.config?.planner?.powerlifting?.meetDate ?? null} today={outdated ? localDate : today.date} />

      {!outdated && (
        <>
          {/* Lo que espera una respuesta. Sin nada pendiente no ocupa espacio. */}
          <div className="divide-y divide-border rounded-lg border border-accent bg-surface empty:hidden">
            <ReviewBanner review={today.weekReview} flat />
            <CoachCard news={coachNews} />
          </div>

          <section aria-label="Nutrición de hoy" className={`${CARD} flex flex-col gap-4`}>
            <Link href="/nutricion" className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-text">
                  <Utensils aria-hidden="true" className="h-4 w-4 text-accent" />
                  Nutrición
                </h2>
                <ChevronRight aria-hidden="true" className="h-5 w-5 text-muted" />
              </div>
              {silent ? (
                <p className="text-base text-muted">Sigue tus porciones del día. Aquí está tu guía.</p>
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
                            className={`h-full rounded-full ${macroState(m.macro, m.value, m.goal) === 'met' ? 'bg-success' : 'bg-accent'}`}
                            style={{ width: `${Math.min(100, (m.value / Math.max(1, m.goal)) * 100)}%` }}
                          />
                        </div>
                        {macroState(m.macro, m.value, m.goal) === 'over' && (
                          <p className="text-xs text-muted">{num(m.value - m.goal, 0)} g de más</p>
                        )}
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </Link>
            <AskBar />
          </section>

          <RestCard trains={trains} trainsToday={trainsToday} />

          <section aria-label="Tu semana" className={`${CARD} flex flex-col gap-3`}>
            <Link href="/historial" aria-label="Ver historial" className="flex flex-col gap-3">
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
            <CardioCard legs={legs} />
          </section>

          <div className="divide-y divide-border rounded-lg border border-border bg-surface">
            {/* Una copia guardada por la versión anterior no las trae. */}
            <GoalsToday goals={today.goals ?? []} today={today.date} />
            <Link href="/progreso" className="flex items-center gap-4 p-4">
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
          </div>
        </>
      )}
    </main>
  );
}
