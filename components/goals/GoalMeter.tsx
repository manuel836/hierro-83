import { num } from '../../lib/format';
import type { GoalBrief, GoalState } from '../../lib/goals/types';

const FILL: Record<GoalState, string> = {
  done: 'bg-success',
  ready: 'bg-success',
  ontrack: 'bg-accent',
  unproven: 'bg-accent',
  behind: 'bg-warning',
  expired: 'bg-muted',
  nodata: 'bg-muted',
};

/** De donde partió a la meta, con una marca en lo que tocaba hoy. Sin punto de partida no hay barra. */
export default function GoalMeter({ goal, ends = false }: { goal: GoalBrief; ends?: boolean }) {
  const { start, targetKg, nowKg, expectedKg, state } = goal;
  if (!start || nowKg === null) return null;
  // Si ya partía de la meta o más, no hay tramo que mostrar: se ve el último 10 %.
  const from = start.kg < targetKg ? start.kg : targetKg * 0.9;
  const at = (kg: number) => Math.min(100, Math.max(0, ((kg - from) / (targetKg - from)) * 100));
  const going = state === 'ontrack' || state === 'unproven' || state === 'behind';
  return (
    <div className="flex flex-col gap-1">
      <div
        role="img"
        aria-label={`De ${num(from, 1)} a ${num(targetKg, 1)} kg: vas en ${num(nowKg, 1)}${going ? ` y tocaban ${num(expectedKg!, 1)}` : ''}`}
        className="relative h-3"
      >
        <div className="absolute inset-x-0 top-0.5 h-2 overflow-hidden rounded-full bg-surface-muted">
          <div className={`h-full rounded-full ${FILL[state]}`} style={{ width: `${state === 'done' ? 100 : Math.max(3, at(nowKg))}%` }} />
        </div>
        {going && (
          <span
            className="absolute top-0 h-3 w-1 -translate-x-1/2 rounded-full border border-surface bg-text"
            style={{ left: `${Math.min(99, Math.max(1, at(expectedKg!)))}%` }}
          />
        )}
      </div>
      {ends && (
        <div className="flex justify-between text-xs text-muted">
          <span className="numeric">{num(from, 1)}</span>
          {going && (
            <span className="flex items-center gap-1">
              <span aria-hidden="true" className="h-3 w-1 rounded-full bg-text" /> lo que tocaba hoy
            </span>
          )}
          <span className="numeric">{num(targetKg, 1)} kg</span>
        </div>
      )}
    </div>
  );
}
