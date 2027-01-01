'use client';

import { startKg, type Cell } from '../../lib/coach/routine';
import type { AthleteLift } from '../../lib/coach/types';
import { num } from '../../lib/format';
import { shortDate } from '../../lib/stats/calendar';
import { REST_OPTIONS } from '../../lib/templates/draft';
import Switch from '../Switch';
import { useToday } from '../useToday';
import NumberField from './NumberField';
import { heavyWarning, isEdited, MAX_KG, MAX_SETS, refill, type BuilderExercise } from './routineDraft';
import Stepper from './Stepper';
import { AREA, PRIMARY } from './ui';
import WeekTable from './WeekTable';

const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';
const STEP = 2.5;

interface ExercisePlanProps {
  exercise: BuilderExercise;
  lift?: AthleteLift;
  /** Índice de la primera semana que se puede cambiar. */
  from: number;
  onChange: (exercise: BuilderExercise) => void;
  onDone: () => void;
}

/** Un ejercicio: lo que ha hecho, la primera semana, cómo sube y semana por semana. */
export default function ExercisePlan({ exercise, lift, from, onChange, onDone }: ExercisePlanProps) {
  const today = useToday();
  const first: Cell = exercise.cells[from];
  const own = first.kg !== null;
  const warning = heavyWarning(exercise, from, lift?.maxKg ?? null);

  /** Cambiar lo de arriba llena la tabla otra vez: lo corregido a mano se avisa antes. */
  function fill(change: Parameters<typeof refill>[2]) {
    if (
      isEdited(exercise, from) &&
      !window.confirm('Corregiste semanas a mano. ¿Volver a llenarlas y perder esos cambios?')
    ) {
      return;
    }
    onChange(refill(exercise, from, change));
  }

  return (
    <div className="flex flex-col gap-4 pt-3">
      <div className="rounded-md bg-surface-muted p-3 text-sm text-text">
        {lift?.last ? (
          <p>
            Lo último que hizo: <span className="font-semibold">{lift.last.text}</span>
            <span className="text-muted"> ({shortDate(lift.last.date, today || lift.last.date)})</span>
          </p>
        ) : (
          <p>No lo ha hecho.</p>
        )}
        {lift?.maxKg ? (
          <p>
            Máximo estimado: <span className="font-semibold">{num(lift.maxKg, 0)} kg</span>
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          Series
          <NumberField label="Series" value={first.sets} min={1} max={MAX_SETS} onChange={(sets) => fill({ sets: sets! })} />
        </label>
        <label className={LABEL}>
          RIR
          <NumberField label="RIR" value={first.rir} min={0} max={10} optional onChange={(rir) => fill({ rir })} />
        </label>
        <label className={LABEL}>
          Reps
          <NumberField label="Reps" value={first.reps} min={1} max={50} onChange={(reps) => fill({ reps: reps! })} />
        </label>
        <label className={LABEL}>
          Hasta (rango)
          <NumberField label="Hasta (rango)" value={first.repsMax} min={1} max={50} optional onChange={(repsMax) => fill({ repsMax })} />
        </label>
      </div>
      <label className={LABEL}>
        Descanso
        <select
          value={exercise.restS}
          onChange={(e) => onChange({ ...exercise, restS: Number(e.target.value) })}
          className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
        >
          {[...new Set([...REST_OPTIONS, exercise.restS])]
            .sort((a, b) => a - b)
            .map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds < 120 ? `${seconds} s` : `${num(seconds / 60)} min`}
              </option>
            ))}
        </select>
      </label>

      <fieldset className="flex flex-col gap-2">
        <legend className="pb-1 text-sm font-semibold text-text">Peso</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            [false, 'Que la app lo sugiera'],
            [true, 'Yo lo pongo'],
          ].map(([mine, text]) => (
            <button
              key={String(mine)}
              type="button"
              aria-pressed={own === mine}
              // Por su máximo estimado; sin él, la barra sola.
              onClick={() => own !== mine && fill(mine ? { kg: startKg(first, lift?.maxKg ?? null) ?? 20 } : { kg: null, step: 0 })}
              className={`min-h-12 rounded-md border px-2 text-sm font-semibold ${
                own === mine ? 'border-accent bg-accent-soft text-accent' : 'border-transparent bg-surface-muted text-text'
              }`}
            >
              {text as string}
            </button>
          ))}
        </div>
        {own && (
          <>
            <label className={LABEL}>
              Peso (kg)
              <NumberField label="Peso (kg)" value={first.kg} min={0} max={MAX_KG} decimal onChange={(kg) => fill({ kg })} />
            </label>
            {exercise.cells.length - from > 1 && (
              <div className="flex flex-col gap-1">
                <p className="text-sm font-semibold text-text">Cada semana sube (kg)</p>
                <Stepper
                  label="Cada semana sube"
                  less="Subir menos"
                  more="Subir más"
                  onLess={exercise.step > 0 ? () => fill({ step: Math.max(0, exercise.step - STEP) }) : undefined}
                  onMore={() => fill({ step: exercise.step + STEP })}
                >
                  <NumberField
                    label="Cada semana sube (kg)"
                    value={exercise.step}
                    min={0}
                    max={50}
                    decimal
                    onChange={(step) => fill({ step: step! })}
                  />
                </Stepper>
              </div>
            )}
          </>
        )}
        {exercise.cells.length - from > 1 && (
          <Switch label="Última semana de descarga" on={exercise.deload} onToggle={() => fill({ deload: !exercise.deload })} />
        )}
      </fieldset>

      <label className={LABEL}>
        Nota del ejercicio (opcional)
        <textarea
          rows={2}
          maxLength={500}
          value={exercise.notes}
          onChange={(e) => onChange({ ...exercise, notes: e.target.value })}
          className={AREA}
        />
      </label>

      <WeekTable exercise={exercise} from={from} onChange={onChange} />
      <p role="status" className="text-sm font-semibold text-warning empty:hidden">
        {warning}
      </p>
      <button type="button" onClick={onDone} className={PRIMARY}>
        Listo
      </button>
    </div>
  );
}
