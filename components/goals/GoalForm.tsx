'use client';

import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { num } from '../../lib/format';
import { proposeKg, STEP_KG } from '../../lib/goals/chance';
import { outlook } from '../../lib/goals/text';
import { LIFT_NAME, type Goal, type GoalsState, type Lift } from '../../lib/goals/types';
import { addDays, daysBetween } from '../../lib/stats/calendar';
import { dots } from '../../lib/stats/powerlifting';
import Choices from '../technique/Choices';
import { readKg } from '../technique/PickStep';
import { closeKeyboard, FIELD, LABEL, PRIMARY, SECONDARY } from '../technique/styles';
import { useSex } from '../useSex';

const SPANS = [
  { days: 91, label: '3 meses' },
  { days: 182, label: '6 meses' },
  { days: 364, label: '1 año' },
];
/** Hasta dónde acepta la API (lib/validation/goals.ts). */
const FARTHEST_DAYS = 730;
/** Sin series recientes no hay de dónde partir. */
const BLANK_KG: Record<Lift, number> = { squat: 100, bench: 60, deadlift: 120 };
const STEP =
  'flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text disabled:opacity-40';

/** Elegir levantamiento, fecha y kilos, viendo cuántos lo lograron. */
export default function GoalForm({
  state,
  lifts,
  goal,
  busy,
  error,
  onSave,
  onCancel,
}: {
  state: GoalsState;
  /** Entre cuáles elige; con uno no pregunta. */
  lifts: Lift[];
  /** La que cambia; sin ella es nueva. */
  goal?: Goal;
  busy: boolean;
  error: string;
  onSave: (goal: Pick<Goal, 'lift' | 'targetKg' | 'dueOn'>) => void;
  onCancel: () => void;
}) {
  const { today, now, bodyweightKg, meetOn } = state;
  const [sex, chooseSex] = useSex();
  const [lift, setLift] = useState<Lift>(goal?.lift ?? lifts[0]);
  // Tres caben en un renglón; otra fecha se escribe.
  const spans = SPANS.map(({ days, label }) => ({ value: addDays(today, days), label }));
  const dates = meetOn ? [{ value: meetOn, label: 'Competencia' }, ...spans.filter(({ value }) => value !== meetOn).slice(0, 2)] : spans;
  const [dueOn, setDueOn] = useState(goal && goal.dueOn > today ? goal.dueOn : dates[0].value);
  /** Lo que escribió; mientras no toque el peso, se propone uno según la fecha. */
  const [text, setText] = useState<string | null>(goal ? String(goal.targetKg) : null);

  const nowKg = now[lift];
  const level = nowKg !== null && bodyweightKg !== null ? dots(nowKg, bodyweightKg, sex) : null;
  const goodDate = dueOn > today && dueOn <= addDays(today, FARTHEST_DAYS);
  const weeks = goodDate ? daysBetween(today, dueOn) / 7 : 0;
  const proposed = nowKg === null ? BLANK_KG[lift] : proposeKg(lift, level, nowKg, weeks);
  const shown = text ?? String(proposed);
  // Medio kilo es lo más fino que se guarda.
  const typed = readKg(shown);
  const kg = typed !== null && typed >= 1 ? Math.round(typed * 2) / 2 : null;
  const step = (by: 1 | -1) => {
    const from = kg ?? proposed;
    const next = by > 0 ? Math.floor(from / STEP_KG + 1e-9) + 1 : Math.ceil(from / STEP_KG - 1e-9) - 1;
    setText(String(Math.max(1, next) * STEP_KG));
  };
  const same = goal?.targetKg === kg && goal?.dueOn === dueOn;

  return (
    <div className="flex flex-col gap-4 border-t border-border pt-4">
      {!goal && lifts.length > 1 && (
        <Choices
          label="¿Qué levantamiento?"
          options={lifts.map((value) => ({ value, label: LIFT_NAME[value] }))}
          selected={lift}
          onSelect={(value) => {
            setLift(value);
            setText(null);
          }}
        />
      )}
      <Choices label="¿Para cuándo?" options={dates} selected={dueOn} onSelect={setDueOn}>
        <input
          type="date"
          aria-label="Fecha de la meta"
          value={dueOn}
          min={addDays(today, 1)}
          max={addDays(today, FARTHEST_DAYS)}
          onChange={(event) => setDueOn(event.target.value)}
          className={`${FIELD} mt-2`}
        />
      </Choices>
      <div role="group" aria-label={`Kilos de la meta de ${LIFT_NAME[lift].toLowerCase()}`} className="flex items-end gap-2">
        <button type="button" aria-label={`Bajar ${num(STEP_KG)} kg`} onClick={() => step(-1)} className={STEP}>
          <Minus aria-hidden="true" className="h-6 w-6" />
        </button>
        <label className={`${LABEL} flex-1 text-center`}>
          ¿Cuántos kilos?
          <input
            inputMode="decimal"
            enterKeyHint="done"
            value={shown}
            aria-invalid={kg === null}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={closeKeyboard}
            className={`${FIELD} numeric h-14 text-center text-2xl font-bold`}
          />
        </label>
        <button type="button" aria-label={`Subir ${num(STEP_KG)} kg`} onClick={() => step(1)} className={STEP}>
          <Plus aria-hidden="true" className="h-6 w-6" />
        </button>
      </div>
      <div role="status" className="flex min-h-24 flex-col gap-1 text-base text-text">
        {kg === null ? (
          <p className="text-danger">Escribe solo los kilos, por ejemplo 180.</p>
        ) : !goodDate ? (
          <p className="text-danger">Elige una fecha de mañana a dos años.</p>
        ) : (
          outlook(lift, nowKg, level, kg, weeks).map((line) => <p key={line}>{line}</p>)
        )}
      </div>
      {level !== null && (
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
          Tu nivel se calcula como {sex === 'male' ? 'hombre' : 'mujer'}.
          <button
            type="button"
            onClick={() => chooseSex(sex === 'male' ? 'female' : 'male')}
            className="flex min-h-12 items-center font-semibold text-accent"
          >
            Cambiar a {sex === 'male' ? 'mujer' : 'hombre'}
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-base text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={busy || kg === null || !goodDate || same}
        onClick={() => onSave({ lift, targetKg: kg!, dueOn })}
        className={PRIMARY}
      >
        {busy ? 'Guardando…' : 'Guardar meta'}
      </button>
      {goal && <p className="text-sm text-muted">Al cambiarla, el camino empieza de nuevo desde hoy.</p>}
      <button type="button" onClick={onCancel} disabled={busy} className={SECONDARY}>
        Cancelar
      </button>
    </div>
  );
}
