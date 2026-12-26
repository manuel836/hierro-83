'use client';

import { Shuffle } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { count } from '../../lib/format';
import { listOf, WEEKDAY_NAMES } from '../../lib/planner/focus';
import { TIER_LABELS } from '../../lib/planner/labels';
import { buildPlan } from '../../lib/planner/plan';
import { alternativesFor } from '../../lib/planner/pool';
import type { Draft } from '../../lib/planner/draft';
import type { MuscleGroup } from '../../lib/exercises/muscles';
import type { PlannerAnswers } from '../../lib/planner/types';
import { LIFT_LABELS } from '../../lib/programs/catalog';
import { formatSets } from '../../lib/programs/format';
import DayFocusSheet from './DayFocusSheet';
import { WEEKDAYS } from './options';
import ReasonList from './ReasonList';

const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';
const CARD = 'rounded-lg border border-border bg-surface p-4';

const EXPERIENCE = {
  new: 'Principiante',
  early: 'Principiante avanzado',
  intermediate: 'Intermedio',
  advanced: 'Avanzado',
} as const;

interface ProposalProps {
  answers: PlannerAnswers;
  today: string;
  heading: (text: string, help?: string) => React.ReactNode;
  onChange: (patch: Draft) => void;
  onDone: (programId: string) => void;
  /** Lo que se supuso, bajo la semana. */
  assumed?: React.ReactNode;
}

const START_ERRORS: Record<string, string> = {
  meet_too_soon: 'La competencia está muy cerca. Cambia la fecha para continuar.',
  no_barbell: 'Para powerlifting necesitas barra. Cambia el equipo para continuar.',
  unauthorized: 'Entra con tu correo para guardar la rutina. Tus respuestas se conservan.',
};

/** Perfil, rutina propuesta y sus porqués. */
export default function Proposal({
  answers,
  today,
  heading,
  onChange,
  onDone,
  assumed,
}: ProposalProps) {
  const [saving, setSaving] = useState(false);
  /** El mismo id al reintentar: si la primera sí se guardó, no crea otra. */
  const requestId = useRef(crypto.randomUUID());
  const [error, setError] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [swapping, setSwapping] = useState<string | null>(null);
  /** Sesión a la que se le cambia qué toca. */
  const [asking, setAsking] = useState<number | null>(null);

  const key = JSON.stringify(answers);
  const plan = useMemo(() => {
    try {
      return buildPlan(JSON.parse(key) as PlannerAnswers, { startDate: today, roundTo: 2.5 });
    } catch (e) {
      return e instanceof Error ? e.message : 'server_error';
    }
  }, [key, today]);

  useEffect(() => {
    // Otras respuestas son otra rutina.
    requestId.current = crypto.randomUUID();
  }, [key]);

  if (typeof plan === 'string') {
    return (
      <>
        {heading('No pude armar tu rutina')}
        <p role="alert" className="text-base text-text">
          {START_ERRORS[plan] ?? 'Regresa y revisa tus respuestas.'}
        </p>
      </>
    );
  }
  const { summary, days } = plan;
  // La semana 1 es más ligera; la 2 muestra el plan normal.
  const shown = days.filter((d) => d.week === Math.min(2, summary.weeks));
  const top = Math.max(1, ...summary.muscles.map((m) => m.sets));

  const { weekdays, dayFocus } = answers;
  const focus = weekdays.length > 0 ? summary.focus : undefined;
  /** Cambia un día; `null` se lo deja a la app. */
  const setDay = (position: number, groups: MuscleGroup[] | null) => {
    const day = weekdays[position];
    // Si la semana la repartió la app, los otros días se quedan como se ven.
    const week = dayFocus ?? weekdays.map((other, i) => ({ day: other, groups: focus![i] }));
    const rest = week.filter((f) => f.day !== day);
    onChange({ dayFocus: groups ? [...rest, { day, groups }] : rest });
    setAsking(null);
  };

  async function start(replace: boolean) {
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/planner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: requestId.current, answers, startedOn: today, replace }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        program?: { id: string };
        error?: string;
      };
      if (res.ok && body.program) {
        onDone(body.program.id);
        return;
      }
      if (body.error === 'active_program_exists') setReplacing(true);
      else setError(START_ERRORS[body.error ?? ''] ?? 'No se pudo guardar. Inténtalo de nuevo.');
    } catch {
      setError('Sin conexión. Tus respuestas siguen aquí; inténtalo de nuevo.');
    }
    setSaving(false);
  }

  return (
    <>
      {heading('Tu rutina está lista')}
      <section aria-label="Resumen" className="flex flex-col gap-4 rounded-lg bg-accent-soft p-5">
        <div>
          <p className="text-sm font-semibold text-accent">
            Tu perfil: {EXPERIENCE[answers.experience].toLowerCase()},{' '}
            {answers.goal === 'powerlifting' ? 'powerlifting' : 'hipertrofia'}
            {answers.priorities.length > 0 && `, con prioridad en ${listOf(answers.priorities)}`}
          </p>
          <h2 className="text-xl font-bold text-text">{summary.name}</h2>
          <p className="text-sm text-muted">
            {summary.method} · {summary.split}
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-2">
          {[
            [summary.weeks, 'semanas'],
            [summary.daysPerWeek, 'días por semana'],
            [`~${summary.longestSessionMin}`, 'min como máximo'],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse justify-end">
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="numeric text-2xl text-text">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {summary.warnings.length > 0 && (
        <ul role="note" className={`${CARD} flex flex-col gap-2 text-sm text-text`}>
          {summary.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-text">Una semana normal</h2>
        {shown.map((day) => (
          <details key={day.day} open={day.day === 1} className={CARD}>
            <summary className="min-h-11 cursor-pointer text-base font-bold text-text">
              {weekdays[day.day - 1] === undefined
                ? `Día ${day.day}`
                : WEEKDAYS[weekdays[day.day - 1]]}{' '}
              · {day.title}
              <span className="block text-sm font-normal text-muted">
                {count(day.exercises.length, 'ejercicio', 'ejercicios')}
                {dayFocus && focus && !dayFocus.some((f) => f.day === weekdays[day.day - 1]) &&
                  ' · lo elegí yo'}
              </span>
            </summary>
            <ul className="mt-2 flex flex-col">
              {day.exercises.map((exercise) => {
                const id = `${day.day}:${exercise.slug}`;
                return (
                  <li key={exercise.slug} className="border-t border-border py-3">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-semibold text-text">{exercise.name}</p>
                        <p className="text-sm text-muted">
                          {formatSets(exercise.sets).join(', ')}
                        </p>
                        {exercise.notes && (
                          <p className="text-sm text-muted">{exercise.notes}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Cambiar ${exercise.name}`}
                        aria-expanded={swapping === id}
                        onClick={() => setSwapping(swapping === id ? null : id)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text"
                      >
                        <Shuffle aria-hidden="true" className="h-4 w-4" />
                      </button>
                    </div>
                    {swapping === id && (
                      <SwapOptions
                        slug={exercise.slug}
                        answers={answers}
                        inUse={day.exercises.map((e) => e.slug)}
                        onPick={(reason, toSlug) => {
                          setSwapping(null);
                          onChange({
                            ...(reason === 'unavailable'
                              ? { unavailable: [...answers.unavailable, exercise.slug] }
                              : { excluded: [...answers.excluded, exercise.slug] }),
                            favorites: [
                              ...answers.favorites.filter((f) => f !== exercise.slug),
                              ...(toSlug ? [toSlug] : []),
                            ],
                          });
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            {focus && (
              <button
                type="button"
                onClick={() => setAsking(day.day - 1)}
                className="mt-1 flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
              >
                Cambiar qué toca el {WEEKDAY_NAMES[weekdays[day.day - 1]]}
              </button>
            )}
          </details>
        ))}
        {focus && asking !== null && (
          <DayFocusSheet
            day={weekdays[asking]}
            groups={focus[asking]}
            onSave={(groups) => setDay(asking, groups)}
            onAuto={
              dayFocus?.some((f) => f.day === weekdays[asking])
                ? () => setDay(asking, null)
                : undefined
            }
            onClose={() => setAsking(null)}
          />
        )}
        {answers.excluded.length + answers.unavailable.length > 0 && (
          <button
            type="button"
            onClick={() => onChange({ excluded: [], unavailable: [] })}
            className="h-12 text-sm font-semibold text-accent"
          >
            Recuperar los ejercicios que quité
          </button>
        )}
      </section>

      {assumed}

      {summary.lifts.length > 0 && (
        <section className={`${CARD} flex flex-col gap-3`}>
          <h2 className="text-lg font-bold text-text">Tus levantamientos</h2>
          <ul className="flex flex-col gap-2">
            {summary.lifts.map((l) => (
              <li key={l.lift} className="flex items-center justify-between gap-3">
                <span className="text-base text-text">{LIFT_LABELS[l.lift]}</span>
                <span className="text-sm text-muted">
                  {count(l.sets, 'serie pesada', 'series pesadas')} en{' '}
                  {count(l.sessions, 'sesión', 'sesiones')}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={`${CARD} flex flex-col gap-3`}>
        <div>
          <h2 className="text-lg font-bold text-text">Series por músculo a la semana</h2>
          <p className="text-sm text-muted">
            Cuenta 1 la del músculo principal y media la del que ayuda.
          </p>
        </div>
        <ul className="flex flex-col gap-2">
          {summary.muscles.map((m) => (
            <li key={m.group} className="flex flex-col gap-1">
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-semibold text-text first-letter:uppercase">
                  {m.group}
                  {m.priority ? ' · prioridad' : ''}
                </span>
                <span className="text-muted">
                  <span className="font-semibold tabular-nums text-text">{m.sets}</span> ·{' '}
                  {TIER_LABELS[m.tier]}
                </span>
              </div>
              <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{ width: `${(m.sets / top) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-text">¿Cómo lo ves?</p>
          <div role="group" aria-label="Ajustar volumen" className="grid grid-cols-3 gap-2">
            {(
              [
                ['less', 'Menos'],
                ['normal', 'Está bien'],
                ['more', 'Más'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={answers.volumePreference === value}
                onClick={() => onChange({ volumePreference: value })}
                className={`h-12 rounded-md text-sm font-semibold ${
                  answers.volumePreference === value
                    ? 'bg-accent-soft text-accent'
                    : 'bg-surface-muted text-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className={CARD}>
        <h2 className="text-lg font-bold text-text">Por qué está hecha así</h2>
        <ReasonList reasons={summary.reasons} />
      </section>

      <p className="text-sm text-muted">
        Cada semana te haré unas preguntas para ajustar cargas, series o ejercicios. Tú
        decides qué cambia.
      </p>

      {replacing ? (
        <div role="alert" className={`${CARD} flex flex-col gap-3`}>
          <p className="text-base text-text">
            Ya tienes un programa activo. Si empiezas este, el otro se archiva con todo tu
            historial.
          </p>
          <button
            type="button"
            onClick={() => void start(true)}
            disabled={saving}
            className={PRIMARY}
          >
            Archivar el otro y empezar
          </button>
          <button type="button" onClick={() => setReplacing(false)} className={SECONDARY}>
            Seguir con el que tengo
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void start(false)}
          disabled={saving}
          className={PRIMARY}
        >
          {saving ? 'Guardando…' : 'Empezar esta rutina'}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">
        Guía general de entrenamiento, no consejo médico. Si algo te duele, detente.
      </p>
    </>
  );
}

interface SwapOptionsProps {
  slug: string;
  answers: PlannerAnswers;
  inUse: string[];
  onPick: (reason: 'unavailable' | 'dislike', toSlug: string | null) => void;
}

/** Por qué se cambia un ejercicio y cuál lo sustituye. */
function SwapOptions({ slug, answers, inUse, onPick }: SwapOptionsProps) {
  const [reason, setReason] = useState<'unavailable' | 'dislike' | null>(null);
  const options = alternativesFor(slug, answers).filter((a) => !inUse.includes(a.slug));
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-md bg-surface-muted p-3">
      {reason === null ? (
        <>
          <button
            type="button"
            onClick={() => setReason('unavailable')}
            className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-text"
          >
            No está en mi gym
          </button>
          <button
            type="button"
            onClick={() => setReason('dislike')}
            className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-text"
          >
            No me gusta o me incomoda
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-text">
            {options.length > 0
              ? 'Elige con cuál lo cambio en toda la rutina:'
              : 'No encontré otro parecido con tu equipo.'}
          </p>
          {options.map((option) => (
            <button
              key={option.slug}
              type="button"
              onClick={() => onPick(reason, option.slug)}
              className="min-h-12 rounded-md bg-surface px-4 py-2 text-left text-sm font-semibold text-text"
            >
              {option.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => onPick(reason, null)}
            className="h-11 text-sm font-semibold text-accent"
          >
            {options.length > 0 ? 'Elige tú por mí' : 'Quitarlo'}
          </button>
        </>
      )}
    </div>
  );
}
