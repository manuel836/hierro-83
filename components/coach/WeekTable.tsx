'use client';

import { setsOf, type Cell } from '../../lib/coach/routine';
import { formatSets } from '../../lib/programs/format';
import NumberField from './NumberField';
import { MAX_KG, MAX_SETS, type BuilderExercise } from './routineDraft';

/** «Semana por semana»: cada renglón se corrige a mano; lo ya empezado solo se ve. */
export default function WeekTable({
  exercise,
  from,
  onChange,
}: {
  exercise: BuilderExercise;
  from: number;
  onChange: (exercise: BuilderExercise) => void;
}) {
  const own = exercise.cells[from].kg !== null;
  const columns = own ? 'grid-cols-[3.25rem_repeat(4,minmax(0,1fr))]' : 'grid-cols-[3.25rem_repeat(3,minmax(0,1fr))]';
  const range = exercise.cells.some((c) => c.repsMax !== null && c.repsMax > c.reps);
  const set = (week: number, change: Partial<Cell>) =>
    onChange({ ...exercise, cells: exercise.cells.map((cell, i) => (i === week ? { ...cell, ...change } : cell)) });

  return (
    <section aria-label="Semana por semana" className="flex flex-col gap-2">
      <h3 className="text-base font-bold text-text">Semana por semana</h3>
      <div aria-hidden="true" className={`grid gap-1 text-center text-xs font-semibold text-muted ${columns}`}>
        <span className="text-left">Sem.</span>
        <span>Series</span>
        <span>{range ? 'Reps mín.' : 'Reps'}</span>
        {own && <span>Kg</span>}
        <span>RIR</span>
      </div>
      <ol className="flex flex-col gap-2">
        {exercise.cells.map((cell, i) =>
          i < from ? (
            <li key={i} className="text-sm text-muted">
              <span className="font-semibold">Semana {i + 1}</span> (ya empezó): {formatSets(setsOf(cell)).join(', ')}
            </li>
          ) : (
            <li key={i} className={`grid items-center gap-1 ${columns}`}>
              <span className="text-sm font-semibold tabular-nums text-text">
                {i + 1}
                {cell.deload && <span className="block text-xs font-medium text-muted">descarga</span>}
              </span>
              <NumberField label={`Series, semana ${i + 1}`} value={cell.sets} min={1} max={MAX_SETS} onChange={(sets) => set(i, { sets: sets! })} />
              <NumberField label={`Reps, semana ${i + 1}`} value={cell.reps} min={1} max={50} onChange={(reps) => set(i, { reps: reps! })} />
              {own && (
                <NumberField label={`Kg, semana ${i + 1}`} value={cell.kg} min={0} max={MAX_KG} decimal onChange={(kg) => set(i, { kg })} />
              )}
              <NumberField label={`RIR, semana ${i + 1}`} value={cell.rir} min={0} max={10} optional onChange={(rir) => set(i, { rir })} />
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
