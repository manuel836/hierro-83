'use client';

import { useState } from 'react';
import { sessionFeedbackHint } from '../lib/planner/review';
import type { SessionFeedback, SoreArea } from '../lib/planner/types';

const EFFORT: Array<[SessionFeedback['effort'], string]> = [
  ['easy', 'Fácil'],
  ['right', 'En su punto'],
  ['hard', 'Muy duro'],
];
const ENERGY: Array<[SessionFeedback['energy'], string]> = [
  ['good', 'Buena'],
  ['fair', 'Regular'],
  ['poor', 'Mala'],
];
const AREAS: Array<[SoreArea, string]> = [
  ['shoulder', 'Hombro'],
  ['elbow', 'Codo'],
  ['wrist', 'Muñeca'],
  ['lower-back', 'Espalda baja'],
  ['hip', 'Cadera'],
  ['knee', 'Rodilla'],
];
const LEVELS: Array<[number, string]> = Array.from({ length: 11 }, (_, n) => [
  n,
  String(n),
]);

function Choices<T extends string | number | boolean>({
  legend,
  options,
  value,
  onChange,
  columns = 'grid-cols-3',
}: {
  legend: string;
  options: Array<[T, string]>;
  value: T | null;
  onChange: (value: T) => void;
  columns?: string;
}) {
  return (
    <fieldset>
      <legend className="pb-2 text-sm font-semibold text-text">{legend}</legend>
      <div className={`grid gap-2 ${columns}`}>
        {options.map(([option, label]) => (
          <button
            key={String(option)}
            type="button"
            onClick={() => onChange(option)}
            aria-pressed={value === option}
            className={`min-h-12 rounded-md border px-1 text-sm font-semibold ${
              value === option
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-transparent bg-surface-muted text-text'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Tres preguntas opcionales al terminar un entreno. */
export default function SessionFeedbackCard({
  sessionId,
}: {
  sessionId: string;
}) {
  const [effort, setEffort] = useState<SessionFeedback['effort'] | null>(null);
  const [energy, setEnergy] = useState<SessionFeedback['energy'] | null>(null);
  const [hurts, setHurts] = useState<boolean | null>(null);
  const [area, setArea] = useState<SoreArea | null>(null);
  const [level, setLevel] = useState<number | null>(null);
  const [state, setState] = useState<
    'editing' | 'saving' | 'saved' | 'error' | 'skipped'
  >('editing');

  const pain =
    hurts && area && level !== null ? { area, level } : null;
  const feedback: SessionFeedback | null =
    effort && energy && (hurts === false || pain)
      ? { effort, energy, pain }
      : null;
  const hint = feedback && sessionFeedbackHint(feedback);

  async function save() {
    if (!feedback) return;
    setState('saving');
    try {
      const res = await fetch(`/api/sessions/${sessionId}/feedback`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ feedback }),
      });
      setState(res.ok ? 'saved' : 'error');
    } catch {
      setState('error');
    }
  }

  if (state === 'skipped') return null;
  const card =
    'flex flex-col gap-4 rounded-lg border border-border bg-surface p-4';

  if (state === 'saved') {
    return (
      <section role="status" className={card}>
        <p className="text-base font-semibold text-success">
          Respuestas guardadas
        </p>
        {hint && <p className="text-base text-text">{hint}</p>}
      </section>
    );
  }

  return (
    <section aria-label="Cómo te fue" className={card}>
      <div>
        <h2 className="text-lg font-bold text-text">¿Cómo te fue?</h2>
        <p className="text-sm text-muted">Opcional.</p>
      </div>
      <Choices
        legend="Esfuerzo"
        options={EFFORT}
        value={effort}
        onChange={setEffort}
      />
      <Choices
        legend="Energía"
        options={ENERGY}
        value={energy}
        onChange={setEnergy}
      />
      <Choices
        legend="¿Alguna molestia?"
        options={[
          [false, 'No'],
          [true, 'Sí'],
        ]}
        value={hurts}
        onChange={setHurts}
        columns="grid-cols-2"
      />
      {hurts && (
        <>
          <Choices
            legend="¿Dónde?"
            options={AREAS}
            value={area}
            onChange={setArea}
            columns="grid-cols-2"
          />
          <Choices
            legend="Intensidad, de 0 a 10"
            options={LEVELS}
            value={level}
            onChange={setLevel}
            columns="grid-cols-4"
          />
        </>
      )}
      {state === 'error' && (
        <p role="alert" className="text-sm text-danger">
          No se pudieron guardar tus respuestas. Siguen aquí: inténtalo de
          nuevo.
          {hint && pain && pain.level >= 7 ? ` ${hint}` : ''}
        </p>
      )}
      <button
        type="button"
        onClick={() => void save()}
        disabled={!feedback || state === 'saving'}
        className="h-14 rounded-md bg-accent text-base font-semibold text-on-accent disabled:opacity-50"
      >
        {state === 'saving'
          ? 'Guardando…'
          : state === 'error'
            ? 'Reintentar'
            : 'Guardar respuestas'}
      </button>
      <button
        type="button"
        onClick={() => setState('skipped')}
        className="h-12 text-sm font-semibold text-accent"
      >
        Saltar
      </button>
    </section>
  );
}
