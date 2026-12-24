import { estimateOneRepMax, benchPressDisclaimer } from '../lib/prs/brzycki';
import type { SessionSummary } from '../lib/sessions/store';
import { loadText } from '../lib/sessions/load';
import { num } from '../lib/format';

interface SessionSummaryProps {
  /** prCount: series de este entreno marcadas como récord. */
  summary: SessionSummary & { prCount?: number };
}

/**
 * SessionSummary — resumen de sesión vs la última vez (S09, S10, T4).
 * Totales (series efectivas, volumen, duración) y, por ejercicio,
 * mejor serie con comparación ("última vez: 100 kg × 5, +2.5 kg")
 * y 1RM estimado Brzycki. Sin historial previo: "Primera vez con
 * esta plantilla — sin comparación". La banca lleva su aviso:
 * estimado, sin pausa controlada — no es 1RM de competencia.
 * El estado es texto, nunca solo color. Solo clases de tokens.
 */
export default function SessionSummary({ summary }: SessionSummaryProps) {
  const figure = 'numeric block break-words text-3xl text-text';
  return (
    <section
      aria-label="Resumen de sesión"
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <h2 className="text-lg font-bold text-text">Resumen de sesión</h2>
      <p className="grid grid-cols-2 gap-3 text-sm text-muted">
        <span>
          <span className={figure}>{num(summary.totalSets)}</span>{' '}
          {summary.totalSets === 1 ? 'serie' : 'series'}
        </span>
        <span className="sr-only"> · </span>
        <span>
          <span className={figure}>{num(summary.totalVolumeKg)}</span> kg de volumen
        </span>
        {summary.durationMin != null && (
          <span>
            <span className={figure}>{summary.durationMin}</span> min
          </span>
        )}
        <span>
          <span className={figure}>{summary.prCount ?? 0}</span> PR
        </span>
      </p>
      {summary.perExercise.length === 0 ? (
        <p className="text-base text-muted">
          Primera vez con esta rutina — sin comparación.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {summary.perExercise.map((row) => {
            const oneRepMax = estimateOneRepMax(
              row.bestSet.weightKg,
              row.bestSet.reps,
            );
            const disclaimer = row.exerciseName
              ? benchPressDisclaimer(row.exerciseName)
              : null;
            return (
              <li
                key={row.exerciseId}
                className="flex flex-col gap-1 border-t border-border pt-3"
              >
                <p className="text-base text-text">
                  {row.exerciseName ?? 'Ejercicio'}:{' '}
                  {loadText(row.bestSet.weightKg)} × {row.bestSet.reps}
                  {row.previousBestSet
                    ? ` (última vez: ${loadText(row.previousBestSet.weightKg)} × ${row.previousBestSet.reps}${
                        row.deltaKg != null && row.deltaKg !== 0
                          ? `, ${row.deltaKg > 0 ? '+' : ''}${row.deltaKg} kg`
                          : ''
                      })`
                    : ' (primera vez)'}
                </p>
                {oneRepMax != null && (
                  <p className="text-sm text-muted">
                    1RM estimado: {oneRepMax.toFixed(1)} kg (Brzycki)
                    {disclaimer ? ` — ${disclaimer}` : ''}
                  </p>
                )}
                {oneRepMax == null && disclaimer && (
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
