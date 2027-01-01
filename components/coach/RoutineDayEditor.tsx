'use client';

import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MAX_DAY_EXERCISES } from '../../lib/coach/routine';
import type { RoutineDesk } from '../../lib/coach/types';
import { count } from '../../lib/format';
import { WEEKDAY_LABELS } from '../../lib/planner/focus';
import ActionMenu from '../ActionMenu';
import BottomSheet from '../BottomSheet';
import ExerciseSheet from '../ExerciseSheet';
import ExercisePlan from './ExercisePlan';
import {
  fromSource,
  heavyWarning,
  newExercise,
  summary,
  type BuilderDay,
  type BuilderExercise,
} from './routineDraft';
import { CARD, SECONDARY } from './ui';

interface RoutineDayEditorProps {
  day: BuilderDay;
  weeks: number;
  from: number;
  desk: RoutineDesk;
  error?: string;
  onChange: (day: BuilderDay) => void;
}

/** Un día de la semana: su título y sus ejercicios. */
export default function RoutineDayEditor({ day, weeks, from, desk, error, onChange }: RoutineDayEditorProps) {
  const [sheet, setSheet] = useState<'sources' | 'library' | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const name = WEEKDAY_LABELS[day.weekday];
  const open = day.exercises.find((e) => e.exerciseId === openId);
  const set = (exercises: BuilderExercise[]) => onChange({ ...day, exercises });

  function move(index: number, to: number) {
    const list = [...day.exercises];
    list.splice(to, 0, ...list.splice(index, 1));
    set(list);
  }

  return (
    <section aria-label={name} className={CARD}>
      <h2 className="text-lg font-bold text-text">{name}</h2>
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        Título (opcional)
        <input
          value={day.title}
          maxLength={80}
          placeholder="Por ejemplo, Pierna"
          onChange={(e) => onChange({ ...day, title: e.target.value })}
          className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base font-normal text-text"
        />
      </label>

      {day.exercises.length > 0 && (
        <ol aria-label="Ejercicios" className="divide-y divide-border">
          {day.exercises.map((exercise, i) => {
            const warning = heavyWarning(exercise, from, desk.lifts[exercise.exerciseId]?.maxKg ?? null);
            return (
              <li key={exercise.exerciseId} className="flex items-center gap-1 py-1">
                <button
                  type="button"
                  onClick={() => setOpenId(exercise.exerciseId)}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-2 py-1 text-left"
                >
                  <span className="min-w-0 flex-1 break-words">
                    <span className="block text-base font-semibold text-text">{exercise.name}</span>
                    <span className="block text-sm tabular-nums text-muted">{summary(exercise, from)}</span>
                    {warning && <span className="block text-sm font-semibold text-warning">{warning}</span>}
                  </span>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
                </button>
                <ActionMenu
                  title={exercise.name}
                  actions={[
                    { label: 'Subir', Icon: ArrowUp, disabled: i === 0, onSelect: () => move(i, i - 1) },
                    { label: 'Bajar', Icon: ArrowDown, disabled: i === day.exercises.length - 1, onSelect: () => move(i, i + 1) },
                    { label: 'Quitar', Icon: Trash2, danger: true, onSelect: () => set(day.exercises.filter((_, j) => j !== i)) },
                  ]}
                />
              </li>
            );
          })}
        </ol>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="button" onClick={() => setSheet('sources')} className={SECONDARY}>
        Usar una de mis rutinas
      </button>
      {day.exercises.length < MAX_DAY_EXERCISES && (
        <button type="button" onClick={() => setSheet('library')} className={`${SECONDARY} gap-2`}>
          <Plus aria-hidden="true" className="h-5 w-5" />
          Agregar ejercicio
        </button>
      )}

      <BottomSheet open={sheet === 'sources'} title="Mis rutinas" onClose={() => setSheet(null)}>
        {desk.sources.length === 0 ? (
          <p className="pt-3 text-base text-muted">Todavía no tienes rutinas. Créalas en Entreno o agrega ejercicios.</p>
        ) : (
          <ul className="divide-y divide-border">
            {desk.sources.map((source) => (
              <li key={source.id}>
                <button
                  type="button"
                  disabled={source.exercises.length === 0}
                  onClick={() => {
                    if (day.exercises.length > 0 && !window.confirm(`¿Cambiar los ejercicios del ${name.toLowerCase()} por los de «${source.name}»?`)) return;
                    onChange({ ...day, title: day.title || source.name, exercises: fromSource(source, weeks) });
                    setSheet(null);
                  }}
                  className="flex min-h-14 w-full flex-col justify-center break-words py-2 text-left disabled:opacity-50"
                >
                  <span className="text-base font-semibold text-text">{source.name}</span>
                  <span className="text-sm text-muted">{count(source.exercises.length, 'ejercicio', 'ejercicios')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </BottomSheet>

      <ExerciseSheet
        open={sheet === 'library'}
        title="Agregar ejercicio"
        excludeIds={day.exercises.map((e) => e.exerciseId)}
        onClose={() => setSheet(null)}
        onSelect={(exercise) => {
          if (!exercise.id) return;
          set([...day.exercises, newExercise({ exerciseId: exercise.id, name: exercise.name }, weeks)]);
          setSheet(null);
        }}
      />

      <BottomSheet open={open !== undefined} title={open?.name ?? ''} onClose={() => setOpenId(null)} tall>
        {open && (
          <ExercisePlan
            exercise={open}
            lift={desk.lifts[open.exerciseId]}
            from={from}
            onChange={(next) => set(day.exercises.map((e) => (e.exerciseId === next.exerciseId ? next : e)))}
            onDone={() => setOpenId(null)}
          />
        )}
      </BottomSheet>
    </section>
  );
}
