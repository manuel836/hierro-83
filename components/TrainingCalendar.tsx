import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthGrid } from '../lib/stats/calendar';

const WEEKDAYS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

interface TrainingCalendarProps {
  month: string;
  /** Fechas con al menos un entreno; una por entreno. */
  trained: string[];
  selected: string | null;
  today: string;
  onSelect: (date: string | null) => void;
  onMonth: (delta: number) => void;
}

/** Calendario mensual, semana de lunes a domingo. */
export default function TrainingCalendar({
  month,
  trained,
  selected,
  today,
  onSelect,
  onMonth,
}: TrainingCalendarProps) {
  const days = new Set(trained);
  const arrow =
    'flex h-12 w-12 items-center justify-center rounded-md border border-border-input text-text disabled:opacity-50';

  return (
    <section
      aria-label="Calendario de entrenos"
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Mes anterior" onClick={() => onMonth(-1)} className={arrow}>
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h2 aria-live="polite" className="text-base font-semibold text-text first-letter:uppercase">
          {monthLabel(month)}
        </h2>
        <button
          type="button"
          aria-label="Mes siguiente"
          onClick={() => onMonth(1)}
          disabled={month >= today.slice(0, 7)}
          className={arrow}
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {WEEKDAYS.map((d) => (
          <span key={d} aria-hidden="true" className="text-sm text-muted">
            {d}
          </span>
        ))}
        {monthGrid(month)
          .flat()
          .map((date, i) => {
            if (!date) return <span key={`hueco-${i}`} />;
            const done = days.has(date);
            const active = selected === date;
            return (
              <button
                key={date}
                type="button"
                onClick={() => onSelect(active ? null : date)}
                aria-pressed={active}
                aria-current={date === today ? 'date' : undefined}
                aria-label={`${dayLabel(date)}, ${done ? 'entrenado' : 'sin entreno'}`}
                className={`flex h-12 flex-col items-center justify-center rounded-md border text-base ${
                  active
                    ? 'border-accent bg-accent font-semibold text-on-accent'
                    : date === today
                      ? 'border-border-input text-text'
                      : 'border-transparent text-text'
                }`}
              >
                <span>{Number(date.slice(8))}</span>
                <span aria-hidden="true" className="h-3 text-xs font-bold leading-3">
                  {done ? '●' : ''}
                </span>
              </button>
            );
          })}
      </div>
      <p className="text-sm text-muted">● día con entreno. Toca un día para filtrar la lista.</p>
    </section>
  );
}
