import {
  checkInStatusLabel,
  type CheckIn,
  type CheckInStatus,
} from '../lib/coach/checkins';

/**
 * CheckInCard (S09, S18, T11, F07) — tarjeta de check-in
 * con preguntas estructuradas (peso, sueño, energía,
 * agujetas, estrés), foto opcional y métricas. Estados:
 * pending ("Pendiente"), completed, missed ("Perdido — no
 * se cuenta como cero"). Un check-in perdido nunca muestra
 * ceros: sin respuestas, muestra "Sin respuestas".
 */

export interface CheckInCardProps {
  checkIn: Pick<
    CheckIn,
    'id' | 'dueDate' | 'answers' | 'photoPath' | 'status'
  >;
}

const ANSWER_LABELS: Array<{
  key: 'weightKg' | 'sleepHours' | 'energy' | 'soreness' | 'stress';
  label: string;
  format: (value: number) => string;
}> = [
  { key: 'weightKg', label: 'Peso', format: (v) => `${v} kg` },
  { key: 'sleepHours', label: 'Sueño', format: (v) => `${v} h` },
  { key: 'energy', label: 'Energía', format: (v) => `${v} / 5` },
  { key: 'soreness', label: 'Agujetas', format: (v) => `${v} / 5` },
  { key: 'stress', label: 'Estrés', format: (v) => `${v} / 5` },
];

/** «2026-12-24» → «24 dic». */
function shortDate(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export function checkInStatusText(status: CheckInStatus): string {
  return checkInStatusLabel(status);
}

export default function CheckInCard({ checkIn }: CheckInCardProps) {
  const answered = ANSWER_LABELS.filter(
    (a) => checkIn.answers[a.key] !== undefined,
  );
  return (
    <article className="rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-text">
          Check-in · {shortDate(checkIn.dueDate)}
        </h3>
        <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted">
          {checkInStatusLabel(checkIn.status)}
        </span>
      </div>
      {answered.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Sin respuestas</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-1">
          {answered.map((a) => (
            <li key={a.key} className="text-sm text-text">
              {a.label}: {a.format(checkIn.answers[a.key] as number)}
            </li>
          ))}
        </ul>
      )}
      {checkIn.photoPath && (
        <p className="mt-2 text-sm text-muted">
          Foto: {checkIn.photoPath}
        </p>
      )}
    </article>
  );
}
