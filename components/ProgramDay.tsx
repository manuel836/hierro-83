import { ChevronDown, CircleCheck, CircleDashed, CirclePlay, Play } from 'lucide-react';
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
  /** «Domingo», si cada sesión tiene su día de la semana; si no, va por número. */
  weekday?: string;
  /** Sin esto el día es solo de lectura. */
  onStart?: () => void;
  busy?: boolean;
  defaultOpen?: boolean;
}

const STATUS = {
  pending: { label: 'Pendiente', Icon: CircleDashed, tone: 'text-muted' },
  in_progress: { label: 'En curso', Icon: CirclePlay, tone: 'text-accent' },
  done: { label: 'Hecho', Icon: CircleCheck, tone: 'text-success' },
};

/** Un día del programa: plegado, con sus series y pesos al abrirlo. */
export default function ProgramDay({ day, weekday, onStart, busy, defaultOpen }: ProgramDayProps) {
  const label = weekday ?? `Día ${day.day}`;
  const name = `Semana ${day.week} · ${label}`;
  const status = day.status ? STATUS[day.status] : null;
  const count = day.prescription.length;
  return (
    <article
      aria-label={`${name} — ${day.title}`}
      className="rounded-lg border border-border bg-surface px-4"
    >
      <details open={defaultOpen} className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1">
            <h3 className="break-words text-base font-bold text-text">
              {label} — {day.title}
            </h3>
            <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
              {status && (
                <span className={`flex items-center gap-1 font-semibold ${status.tone}`}>
                  <status.Icon aria-hidden="true" className="h-4 w-4" />
                  {status.label}
                </span>
              )}
              <span>{count === 1 ? '1 ejercicio' : `${count} ejercicios`}</span>
            </span>
          </div>
          <ChevronDown
            aria-hidden="true"
            className="h-5 w-5 shrink-0 text-muted group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-3 border-t border-border py-3">
          {count === 0 ? (
            <p className="text-sm text-muted">Sin ejercicios detallados.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {day.prescription.map((exercise) => (
                <li key={exercise.slug} className="break-words">
                  <p className="text-base text-text">{exercise.name}</p>
                  {formatSets(exercise.sets).map((line, i) => (
                    <p key={i} className="text-sm tabular-nums text-muted">
                      {line}
                    </p>
                  ))}
                  {exercise.notes && <p className="text-xs text-muted">{exercise.notes}</p>}
                </li>
              ))}
            </ul>
          )}
          {onStart && day.status !== 'done' && count > 0 && (
            <button
              type="button"
              onClick={onStart}
              disabled={busy}
              aria-label={`${day.status === 'in_progress' ? 'Continuar' : 'Empezar'} ${name}`}
              className="flex h-12 items-center justify-center gap-2 rounded-md bg-accent-soft px-5 text-sm font-semibold text-accent disabled:opacity-50"
            >
              <Play aria-hidden="true" className="h-4 w-4" />
              {day.status === 'in_progress' ? 'Continuar' : 'Empezar'}
            </button>
          )}
        </div>
      </details>
    </article>
  );
}
