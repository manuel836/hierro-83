'use client';

import { useRef, useState } from 'react';
import type { Athlete } from '../../lib/coach/types';
import { WEEKDAY_LABELS, WEEKDAY_NAMES } from '../../lib/planner/focus';
import { shortDate } from '../../lib/stats/calendar';
import { useToday } from '../useToday';
import Answers from './Answers';
import { send } from './api';
import { CARD } from './ui';

interface CheckInScheduleProps {
  athlete: Athlete;
  onSaved: () => Promise<void>;
  onLost: () => void;
}

/** Qué día se le pide el check-in y lo que ha contestado. Se guarda al tocar. */
export default function CheckInSchedule({ athlete, onSaved, onLost }: CheckInScheduleProps) {
  const today = useToday();
  const [day, setDay] = useState(athlete.day);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);

  async function choose(next: number | null) {
    // Dos cambios a la vez podrían llegar al revés.
    if (saving.current || next === day) return;
    saving.current = true;
    const before = day;
    setDay(next);
    setFailed(false);
    setNote('Guardando…');
    const result = await send(`/api/coach/clients/${athlete.clientId}/day`, 'PUT', { day: next });
    if (result.ok) {
      await onSaved();
      setNote('Guardado.');
    } else if (result.status === 403) {
      onLost();
    } else {
      setDay(before);
      setNote('');
      setFailed(true);
    }
    saving.current = false;
  }

  return (
    <section aria-label="Check-in" className={CARD}>
      <h2 className="text-lg font-bold text-text">Check-in</h2>
      <p className="-mt-2 text-sm text-muted">
        {day === null
          ? 'Elige el día en que quieres que te cuente cómo le fue.'
          : `Le toca cada ${WEEKDAY_NAMES[day]} y puede contestar hasta el siguiente.`}
        {athlete.weeks[0]?.state === 'open' && ' Si cambias el día, el que tiene abierto se cierra.'}
      </p>
      <div role="group" aria-label="Día del check-in" className="grid grid-cols-4 gap-2">
        {[...WEEKDAY_LABELS, null].map((label, i) => {
          const value = label === null ? null : i;
          return (
            <button
              key={i}
              type="button"
              aria-pressed={day === value}
              aria-label={label ?? undefined}
              onClick={() => void choose(value)}
              className={`min-h-12 min-w-0 rounded-md border px-1 text-sm font-semibold ${
                day === value ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-surface text-text'
              }`}
            >
              {label === null ? 'No pedir' : label.slice(0, 3)}
            </button>
          );
        })}
      </div>
      <p role="status" className="-my-1 min-h-5 text-sm text-muted">
        {note}
      </p>
      {failed && (
        <p role="alert" className="text-sm text-danger">
          No se guardó el día. Revisa tu conexión e inténtalo de nuevo.
        </p>
      )}
      {athlete.weeks.length > 0 && (
        <ul aria-label="Semanas" className="divide-y divide-border">
          {athlete.weeks.map(({ due, state, answers }) => (
            <li key={due} className="flex flex-col gap-1 py-2">
              <h3 className="text-sm font-semibold text-text">{shortDate(due, today || due)}</h3>
              {answers ? (
                <Answers answers={answers} />
              ) : (
                <p className="text-sm text-muted">{state === 'open' ? 'Le toca contestar' : 'No contestó'}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
