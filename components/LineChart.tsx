import type { LiftPoint } from '../lib/stats/powerlifting';

const W = 288;
const H = 120;
const PAD = 8;

function shortDate(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** Línea en el tiempo, con el rango del eje y los valores en texto. */
export default function LineChart({ title, points }: { title: string; points: LiftPoint[] }) {
  if (points.length === 0) return null;
  const values = points.map((p) => p.kg);
  const min = Math.floor(Math.min(...values) - 2);
  const max = Math.ceil(Math.max(...values) + 2);
  const start = Date.parse(points[0].date);
  const span = Date.parse(points[points.length - 1].date) - start;
  const x = (p: LiftPoint) =>
    span === 0 ? W / 2 : PAD + ((Date.parse(p.date) - start) / span) * (W - PAD * 2);
  const y = (kg: number) => PAD + ((max - kg) / (max - min)) * (H - PAD * 2);
  const first = points[0];
  const last = points[points.length - 1];

  const change = Math.round((last.kg - first.kg) * 10) / 10;

  return (
    <figure className="flex flex-col gap-1">
      <figcaption className="flex flex-col">
        <span className="text-sm text-muted">{title}</span>
        <span className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="numeric text-2xl text-text">{last.kg} kg</span>
          <span className="text-sm font-semibold text-text">
            {points.length === 1
              ? 'Primer registro'
              : change === 0
                ? `Sin cambio desde el ${shortDate(first.date)}`
                : `${change > 0 ? '+' : '−'}${Math.abs(change)} kg desde el ${shortDate(first.date)}`}
          </span>
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}: de ${first.kg} kg el ${shortDate(first.date)} a ${last.kg} kg el ${shortDate(last.date)}`}
        className="w-full"
      >
        <line x1="0" y1={H - 1} x2={W} y2={H - 1} stroke="var(--color-border)" />
        <polyline
          points={points.map((p) => `${x(p).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ')}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="2"
        />
        {points.map((p) => (
          <circle key={p.date} cx={x(p)} cy={y(p.kg)} r="3" fill="var(--color-accent)" />
        ))}
      </svg>
      <p className="text-sm text-muted">
        Eje de {min} a {max} kg (no empieza en cero). {shortDate(first.date)}
        {points.length > 1 && ` – ${shortDate(last.date)}`}
      </p>
      <details>
        <summary className="flex h-12 cursor-pointer items-center text-sm font-semibold text-accent">
          Ver valores
        </summary>
        <ul className="flex flex-col gap-1">
          {[...points].reverse().map((p) => (
            <li key={p.date} className="text-sm text-text">
              {shortDate(p.date)}: {p.kg} kg
            </li>
          ))}
        </ul>
      </details>
    </figure>
  );
}
