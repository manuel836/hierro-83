'use client';

import { ChevronRight } from 'lucide-react';
import { count, num } from '../../lib/format';
import { COMP_LIFTS, stepsFor, type Draft, type StepId } from '../../lib/planner/draft';
import { capital, listOf, WEEKDAY_NAMES } from '../../lib/planner/focus';
import { AREA_OPTIONS } from '../../lib/planner/labels';
import { METHODS, SPLITS } from '../../lib/planner/methods';
import { STATIONS } from '../../lib/planner/pool';
import type { PlannerAnswers } from '../../lib/planner/types';
import { LIFT_LABELS } from '../../lib/programs/catalog';
import { datePart } from '../../lib/stats/calendar';
import * as Options from './options';

const labelOf = <T,>(options: readonly { value: T; label: string }[], value: T) =>
  options.find((option) => option.value === value)?.label ?? '';
const several = <T,>(options: readonly { value: T; label: string }[], values: readonly T[]) =>
  listOf(values.map((value) => labelOf(options, value)));

const STICKING = {
  bottom: 'Al empezar a subir',
  middle: 'A la mitad',
  lockout: 'Al terminar',
} as const;

/** Pregunta → cómo se llama y qué se usó. Lo de salud no está: se pregunta siempre. */
const ROWS: Partial<
  Record<StepId, [label: string, text: (answers: PlannerAnswers, draft: Draft) => string]>
> = {
  goal: ['Objetivo', (a) => labelOf(Options.GOALS, a.goal)],
  experience: ['Experiencia', (a) => labelOf(Options.EXPERIENCE, a.experience)],
  maxes: [
    'Tus máximos',
    (a) =>
      COMP_LIFTS.map((lift) => `${LIFT_LABELS[lift]} ${num(a.powerlifting?.maxes[lift] ?? 0)} kg`).join(', '),
  ],
  'deadlift-style': [
    'Peso muerto',
    (a) => labelOf(Options.DEADLIFT_STYLES, a.powerlifting?.deadliftStyle ?? 'conventional'),
  ],
  focus: [
    'El que más quieres subir',
    (a) => (a.powerlifting?.focus ? LIFT_LABELS[a.powerlifting.focus] : 'Los tres por igual'),
  ],
  sticking: [
    'Dónde se te atora',
    (a) => (a.powerlifting?.stickingPoint ? STICKING[a.powerlifting.stickingPoint] : 'No sabes'),
  ],
  meet: [
    'Competencia',
    (a) =>
      a.powerlifting?.meetDate
        ? datePart(a.powerlifting.meetDate, { day: 'numeric', month: 'long', year: 'numeric' })
        : 'No tienes',
  ],
  priorities: [
    'Músculos primero',
    (a) => (a.priorities.length > 0 ? capital(listOf(a.priorities)) : 'Todos por igual'),
  ],
  volume: ['Series que haces hoy', (a) => labelOf(Options.VOLUMES, a.currentVolume ?? 'unknown')],
  phase: ['Tu peso', (a) => labelOf(Options.PHASES, a.phase)],
  days: ['Días por semana', (a) => count(a.daysPerWeek, 'día', 'días')],
  weekdays: [
    'Qué días',
    (a) =>
      a.weekdays.length > 0
        ? capital(listOf([...a.weekdays].sort((x, y) => x - y).map((day) => WEEKDAY_NAMES[day])))
        : 'Cambian cada semana',
  ],
  minutes: ['Tiempo por entreno', (a) => labelOf(Options.MINUTES, a.minutes)],
  equipment: ['Dónde entrenas', (a) => labelOf(Options.EQUIPMENT, a.equipment)],
  stations: [
    'Lo que falta en tu gimnasio',
    (a) => (a.missingStations.length > 0 ? several(STATIONS, a.missingStations) : 'Nada, hay de todo'),
  ],
  tools: ['Con qué entrenas', (a) => labelOf(Options.TOOLS, a.tools)],
  method: ['Forma de entrenar', (a) => (a.method === 'auto' ? 'La que mejor te va' : METHODS[a.method].name)],
  split: ['División', (a) => SPLITS[a.split].name],
  reps: ['Repeticiones', (a) => labelOf(Options.REPS, a.reps)],
  supersets: ['Superseries', (a) => (a.supersets ? 'Sí, cuando ahorren tiempo' : 'No')],
  exercises: [
    'Ejercicios que amas u odias',
    (a) => {
      const picks = a.favorites.length + a.excluded.length;
      return picks > 0 ? count(picks, 'marcado', 'marcados') : 'Ninguno';
    },
  ],
  sleep: ['Cuánto duermes', (_, d) => (d.sleep ? labelOf(Options.SLEEP, d.sleep) : 'Lo normal')],
  stress: ['Tus días', (_, d) => (d.stress ? labelOf(Options.STRESS, d.stress) : 'Normales')],
  sport: ['Otro deporte', (a) => labelOf(Options.SPORT, a.otherSport)],
  sore: [
    'Molestias',
    (a) =>
      a.soreAreas.length > 0
        ? capital(several(AREA_OPTIONS, a.soreAreas).toLowerCase())
        : 'Ninguna',
  ],
  age: ['Edad', (a) => labelOf(Options.AGES, a.age)],
};

interface AssumedProps {
  draft: Draft;
  answers: PlannerAnswers;
  /** Lo que dijo o se le preguntó: eso no se supuso. */
  known: readonly StepId[];
  onEdit: (step: StepId) => void;
  onAll: () => void;
}

/** Lo que la rutina da por hecho porque no lo contó; cada cosa se cambia con un toque. */
export default function Assumed({ draft, answers, known, onEdit, onAll }: AssumedProps) {
  const rows = stepsFor(draft).flatMap(({ id }) => {
    const row = ROWS[id];
    // Con su propio reparto, la división ya está dicha.
    if (!row || known.includes(id) || (id === 'split' && answers.dayFocus)) return [];
    return [{ id, label: row[0], text: row[1](answers, draft) }];
  });
  if (rows.length === 0) return null;
  return (
    <details className="rounded-lg border border-border bg-surface p-4">
      <summary className="min-h-11 cursor-pointer text-base font-bold text-text">
        Lo que supuse porque no me lo dijiste
        <span className="block text-sm font-normal text-muted">
          {count(rows.length, 'cosa', 'cosas')}; toca la que quieras cambiar
        </span>
      </summary>
      <ul className="mt-2 flex flex-col">
        {rows.map(({ id, label, text }) => (
          <li key={id} className="border-t border-border">
            <button
              type="button"
              onClick={() => onEdit(id)}
              className="flex min-h-14 w-full items-center gap-2 py-2 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-muted">{label}</span>
                <span className="block break-words text-base text-text">{text}</span>
              </span>
              <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onAll}
        className="mt-2 flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
      >
        Revisar todas las preguntas
      </button>
    </details>
  );
}
