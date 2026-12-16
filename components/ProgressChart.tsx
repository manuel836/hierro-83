import {
  benchPressDisclaimer,
  type RepRange,
} from '../lib/prs/brzycki';
import {
  maxPrWeight,
  prBarWidth,
  sortPrsByRange,
} from '../lib/prs/chart';

export interface ProgressChartPr {
  exerciseName: string | null;
  repRange: RepRange;
  weightKg: number;
  reps: number;
  estimatedOneRepMax: number | null;
  achievedAt?: string | null;
}

interface ProgressChartProps {
  /** Título de la sección, p. ej. el nombre del ejercicio. */
  title: string;
  prs: ProgressChartPr[];
}

/**
 * ProgressChart — PRs por rango de reps (S16, T4).
 * Cada rango es una fila con su barra (en proporción al PR más
 * pesado), peso × reps y 1RM estimado (Brzycki); en rango 11+
 * no hay estimación y se dice. Sin PRs: estado vacío, nunca un
 * error ni un cero. La banca lleva su aviso de sin pausa
 * controlada. Solo clases de tokens; el ancho de barra es un
 * porcentaje, no un color.
 */
export default function ProgressChart({ title, prs }: ProgressChartProps) {
  const sorted = sortPrsByRange(prs);
  const maxWeight = maxPrWeight(sorted);

  return (
    <section
      aria-label={`Récords personales: ${title}`}
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
    >
      <h2 className="text-xl font-semibold text-text">{title}</h2>
      {sorted.length === 0 ? (
        <p className="text-base text-muted">
          Sin PRs aún — registra tu primera serie.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((pr) => {
            const disclaimer = pr.exerciseName
              ? benchPressDisclaimer(pr.exerciseName)
              : null;
            return (
              <li
                key={`${pr.exerciseName ?? 'ejercicio'}-${pr.repRange}`}
                className="flex flex-col gap-1"
              >
                <p className="text-base text-text">
                  {pr.repRange === '1'
                    ? '1 repetición'
                    : `${pr.repRange} repeticiones`}
                  : {pr.weightKg} kg × {pr.reps}
                  {pr.estimatedOneRepMax != null
                    ? ` · 1RM estimado: ${pr.estimatedOneRepMax.toFixed(1)} kg (estimado (Brzycki))`
                    : ' · sin 1RM estimado'}
                </p>
                <div
                  role="img"
                  aria-label={`${pr.weightKg} kg en rango ${pr.repRange}`}
                  className="h-2 w-full rounded-full bg-surface-muted"
                >
                  <div
                    className="h-2 rounded-full bg-accent"
                    style={{ width: `${prBarWidth(pr.weightKg, maxWeight)}%` }}
                  />
                </div>
                {disclaimer && (
                  <p className="text-sm text-muted">{disclaimer}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
