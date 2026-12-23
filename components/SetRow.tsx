'use client';

import { useState } from 'react';

export interface SetRowValue {
  weightKg: string;
  reps: string;
  rir: string;
}

export interface SetRowProps {
  /** Número de serie dentro del ejercicio (1, 2, 3…). */
  setNumber: number;
  /** Nombre del ejercicio, para las etiquetas. */
  exerciseName: string;
  /** Lado, para ejercicios unilaterales (dos filas independientes). */
  side?: 'both' | 'left' | 'right';
  /** Última vez registrada: se muestra como pista y autocompleta al tocar. */
  lastSet?: { weightKg: number; reps: number; rir: number | null } | null;
  /** Serie de calentamiento: no cuenta para PRs ni volumen. */
  isWarmup?: boolean;
  /** Marcar visualmente como PR (el PR es un hecho de la BD, T4; aquí solo se muestra). */
  isPr?: boolean;
  /** Error de campo, p. ej. peso 0 o reps 0 rechazados por la API. */
  fieldError?: string;
  onSave: (value: {
    weightKg: number;
    reps: number;
    rir: number | null;
    side: 'both' | 'left' | 'right';
    isWarmup: boolean;
  }) => void;
}

/**
 * SetRow — una serie: peso × reps × RIR (S10, T3).
 * Fila de 48 px mínimo (h-12), superficie, borde, radio md. El
 * botón va debajo de los campos: en un teléfono no caben juntos.
 * Variante bilateral (una fila) y unilateral (dos filas:
 * izquierda / derecha, independientes). Estados: default
 * (vacío, con la última vez en caption), filled, autofilled,
 * PR (borde éxito + badge "¡Nuevo PR!" con texto, nunca solo
 * color), warmup (badge "Calentamiento", excluido de PRs y
 * volumen). Tocar el número de serie autocompleta peso/reps/
 * RIR desde la última sesión; confirmar guarda y arranca el
 * temporizador. Peso 0 o reps 0 no se guardan y muestran error
 * vinculado al campo. Solo clases de tokens de DESIGN.md.
 */
export default function SetRow({
  setNumber,
  exerciseName,
  side = 'both',
  lastSet = null,
  isWarmup = false,
  isPr = false,
  fieldError,
  onSave,
}: SetRowProps) {
  const [weightKg, setWeightKg] = useState('');
  const [reps, setReps] = useState('');
  const [rir, setRir] = useState('');
  const [saved, setSaved] = useState(false);

  const sideLabel =
    side === 'left' ? 'Izquierda' : side === 'right' ? 'Derecha' : null;
  const lastText = lastSet
    ? `última vez: ${lastSet.weightKg} kg × ${lastSet.reps}${
        lastSet.rir != null ? ` · RIR ${lastSet.rir}` : ''
      }`
    : null;

  function autofill() {
    if (!lastSet) return;
    setWeightKg(String(lastSet.weightKg));
    setReps(String(lastSet.reps));
    setRir(lastSet.rir != null ? String(lastSet.rir) : '');
    setSaved(false);
  }

  function handleSave() {
    const weight = Number(weightKg);
    const repsNum = Number(reps);
    if (!Number.isFinite(weight) || !Number.isFinite(repsNum)) return;
    onSave({
      weightKg: weight,
      reps: repsNum,
      rir: rir === '' ? null : Number(rir),
      side,
      isWarmup,
    });
    setSaved(true);
  }

  const inputClass =
    'h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text';
  const fieldErrorId = `set-${setNumber}-${side}-error`;

  return (
    <div
      className={`flex min-h-12 flex-col gap-2 rounded-md border bg-surface p-2 ${
        isPr ? 'border-success' : 'border-border'
      }`}
    >
      <div className="flex min-h-12 items-end gap-2">
        <button
          type="button"
          onClick={autofill}
          disabled={!lastSet}
          title={lastText ?? 'Sin registro anterior'}
          aria-label={`Serie ${setNumber}${
            sideLabel ? `, ${sideLabel}` : ''
          }: autocompletar con la última vez`}
          className="flex h-12 w-10 shrink-0 items-center justify-center rounded-md bg-surface-muted text-base font-bold text-text disabled:opacity-50"
        >
          {setNumber}
        </button>

        <label className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-medium text-muted">Peso (kg)</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step={0.5}
            value={weightKg}
            onChange={(e) => {
              setWeightKg(e.target.value);
              setSaved(false);
            }}
            placeholder={lastSet ? String(lastSet.weightKg) : '0'}
            aria-label={`Peso en kg, serie ${setNumber} de ${exerciseName}`}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? fieldErrorId : undefined}
            className={inputClass}
          />
        </label>

        <label className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-medium text-muted">Reps</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step={1}
            value={reps}
            onChange={(e) => {
              setReps(e.target.value);
              setSaved(false);
            }}
            placeholder={lastSet ? String(lastSet.reps) : '0'}
            aria-label={`Repeticiones, serie ${setNumber} de ${exerciseName}`}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? fieldErrorId : undefined}
            className={inputClass}
          />
        </label>

        <label className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-xs font-medium text-muted">RIR</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            max={10}
            step={1}
            value={rir}
            onChange={(e) => {
              setRir(e.target.value);
              setSaved(false);
            }}
            placeholder={lastSet?.rir != null ? String(lastSet.rir) : '—'}
            aria-label={`RIR, serie ${setNumber} de ${exerciseName}`}
            className={inputClass}
          />
        </label>
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={weightKg === '' || reps === ''}
        className="h-12 w-full rounded-md bg-accent px-4 text-sm font-semibold text-on-accent disabled:opacity-50"
      >
        {saved ? 'Guardada' : 'Guardar serie'}
      </button>

      <div className="flex flex-wrap items-center gap-2 px-1">
        {sideLabel && (
          <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted">
            {sideLabel}
          </span>
        )}
        {isWarmup && (
          <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted">
            Calentamiento
          </span>
        )}
        {isPr && (
          <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-success">
            ¡Nuevo PR!
          </span>
        )}
        {lastText && (
          <span className="text-xs font-medium text-muted">{lastText}</span>
        )}
        {fieldError && (
          <p id={fieldErrorId} role="alert" className="text-sm text-danger">
            {fieldError}
          </p>
        )}
      </div>
    </div>
  );
}
