'use client';

import { useState } from 'react';
import { warmupPlan, type WarmupStep } from '../lib/sessions/warmup';

interface WarmupPlanProps {
  exerciseName: string;
  /** Peso de trabajo propuesto; se puede cambiar aquí. */
  workKg: number | null;
  /** Calentamientos ya guardados en esta sesión. */
  saved: WarmupStep[];
  disabled?: boolean;
  onRegister: (step: WarmupStep) => void;
}

/** Calentamiento calculado, plegado. Solo para ejercicios con barra. */
export default function WarmupPlan({
  exerciseName,
  workKg,
  saved,
  disabled = false,
  onRegister,
}: WarmupPlanProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? (workKg != null ? String(workKg) : '');
  const steps = warmupPlan(Number(value));

  return (
    <details className="rounded-md border border-border p-2">
      <summary className="flex h-12 cursor-pointer items-center text-sm font-semibold text-text">
        Calentamiento sugerido
      </summary>
      <div className="flex flex-col gap-2 pt-2">
        <label className="flex flex-col gap-0.5">
          <span className="text-xs font-medium text-muted">
            Peso de trabajo (kg)
          </span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            value={value}
            onChange={(e) => setTyped(e.target.value)}
            aria-label={`Peso de trabajo para calentar en ${exerciseName}`}
            className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
          />
        </label>
        {steps.length === 0 ? (
          <p className="text-sm text-muted">
            Con más de 30 kg de trabajo aparece la rampa.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {steps.map((step) => {
              const done = saved.some(
                (s) => s.weightKg === step.weightKg && s.reps === step.reps,
              );
              return (
                <li key={step.weightKg} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 text-base text-text">
                    {step.weightKg} kg × {step.reps}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRegister(step)}
                    disabled={disabled || done}
                    aria-label={`${done ? 'Registrada' : 'Registrar'}: ${step.weightKg} kg × ${step.reps} en ${exerciseName}`}
                    className="h-12 shrink-0 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text disabled:opacity-50"
                  >
                    {done ? 'Registrada' : 'Registrar'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </details>
  );
}
