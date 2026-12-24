import { CircleCheck, CircleDashed, CirclePlay } from 'lucide-react';
import { formatSets } from '../lib/programs/format';
import type { PrescribedExercise } from '../lib/programs/types';
import type { DayStatus } from '../lib/programs/store';

interface ProgramDayProps {
  day: {
    week: number;
    day: number;
    title: string;
    prescription: PrescribedExercise[];
    status?: DayStatus;
  };
  /** Sin esto el día es solo de lectura. */
  onStart?: () => void;
  busy?: boolean;
}

const STATUS = {
  pending: { label: 'Pendiente', Icon: CircleDashed, tone: 'text-muted' },
  in_progress: { label: 'En curso', Icon: CirclePlay, tone: 'text-text' },
  done: { label: 'Hecho', Icon: CircleCheck, tone: 'text-success' },
};

/** Un día del programa con sus series y pesos. */
export default function ProgramDay({ day, onStart, busy }: ProgramDayProps) {
  const name = `Semana ${day.week} · Día ${day.day}`;
  const status = day.status ? STATUS[day.status] : null;
  return (
    <article
      aria-label={`${name} — ${day.title}`}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-base font-semibold text-text">
          Día {day.day} — {day.title}
        </h3>
        {status && (
          <span className={`flex items-center gap-1 text-sm font-semibold ${status.tone}`}>
            <status.Icon aria-hidden="true" className="h-4 w-4" />
            {status.label}
          </span>
        )}
      </div>
      {day.prescription.length === 0 ? (
        <p className="text-sm text-muted">Sin ejercicios detallados.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {day.prescription.map((exercise) => (
            <li key={exercise.slug} className="break-words">
              <p className="text-base text-text">{exercise.name}</p>
              {formatSets(exercise.sets).map((line, i) => (
                <p key={i} className="text-sm text-muted">
                  {line}
                </p>
              ))}
              {exercise.notes && (
                <p className="text-xs text-muted">{exercise.notes}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {onStart && day.status !== 'done' && day.prescription.length > 0 && (
        <button
          type="button"
          onClick={onStart}
          disabled={busy}
          aria-label={`${day.status === 'in_progress' ? 'Continuar' : 'Empezar'} ${name}`}
          className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
        >
          {day.status === 'in_progress' ? 'Continuar' : 'Empezar'}
        </button>
      )}
    </article>
  );
}
