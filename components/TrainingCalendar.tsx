import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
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
  /** AAAA-MM; vacío mientras no se sabe qué día es. */
  month: string;
  /** Fechas con al menos un entreno; una por entreno. */
  trained: string[];
  /** Fechas con cardio anotado. */
  cardio?: string[];
  selected: string | null;
  today: string;
  onSelect: (date: string | null) => void;
  onMonth: (delta: number) => void;
}

/** Calendario mensual, semana de lunes a domingo. */
export default function TrainingCalendar({
  month,
  trained,
  cardio = [],
  selected,
  today,
  onSelect,
  onMonth,
}: TrainingCalendarProps) {
  const days = new Set(trained);
  const moved = new Set(cardio);
  const arrow =
    'flex h-12 w-12 items-center justify-center rounded-md bg-surface-muted text-text disabled:opacity-40';

  return (
    <section
      aria-label="Calendario de entrenos"
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-2"
    >
      <div className="flex items-center justify-between gap-2">
        <button type="button" aria-label="Mes anterior" onClick={() => onMonth(-1)} className={arrow}>
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h2 aria-live="polite" className="text-lg font-bold text-text first-letter:uppercase">
          {month ? monthLabel(month) : '\u00a0'}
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
      {/* Alto de seis semanas: no brinca al cargar ni al cambiar de mes. */}
      <div className="grid min-h-80 grid-cols-7 content-start gap-0.5 text-center">
        {WEEKDAYS.map((d) => (
          <span key={d} aria-hidden="true" className="text-sm text-muted">
            {d}
          </span>
        ))}
        {(month ? monthGrid(month) : [])
          .flat()
          .map((date, i) => {
            if (!date) return <span key={`hueco-${i}`} />;
            const done = days.has(date);
            const active = selected === date;
            const extra = moved.has(date);
            return (
              <button
                key={date}
                type="button"
                onClick={() => onSelect(active ? null : date)}
                aria-pressed={active}
                aria-current={date === today ? 'date' : undefined}
                aria-label={`${dayLabel(date)}, ${done ? 'entrenado' : 'sin entreno'}${extra ? ', con cardio' : ''}`}
                className="flex h-12 items-center justify-center"
              >
                <span
                  className={`relative flex h-9 w-9 flex-col items-center justify-center rounded-full text-sm font-semibold ${
                    done
                      ? 'bg-accent text-on-accent'
                      : date === today
                        ? 'border-2 border-accent text-text'
                        : 'text-text'
                  } ${active ? 'ring-2 ring-text' : ''}`}
                >
                  <span className="leading-4">{Number(date.slice(8))}</span>
                  {done && <Check aria-hidden="true" className="h-3 w-3" />}
                  {/* Encimado: el día mide lo mismo con punto o sin él. */}
                  {extra && <span aria-hidden="true" className="absolute bottom-0.5 h-1 w-1 rounded-full bg-current" />}
                </span>
              </button>
            );
          })}
      </div>
      <p className="px-2 pb-1 text-xs text-muted">
        Los días con palomita tienen entreno{cardio.length > 0 && ' y los que tienen un punto, cardio'}. Toca un día
        para filtrar la lista.
      </p>
    </section>
  );
}
