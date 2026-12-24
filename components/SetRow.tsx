'use client';

import { useId, useState } from 'react';
import type { Suggestion } from '../lib/sessions/suggest';
import { loadText } from '../lib/sessions/load';

export type SetKind = 'normal' | 'warmup' | 'drop' | 'failure';

export const SET_KINDS: Array<{ value: SetKind; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'warmup', label: 'Calentamiento' },
  { value: 'drop', label: 'Dropset' },
  { value: 'failure', label: 'Al fallo' },
];

/** El selector es uno; en la base son is_warmup y set_type. */
export function kindFields(kind: SetKind): {
  isWarmup: boolean;
  setType: 'normal' | 'drop' | 'failure';
} {
  return {
    isWarmup: kind === 'warmup',
    setType: kind === 'drop' || kind === 'failure' ? kind : 'normal',
  };
}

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
  /** Propuesta de peso y reps; solo rellena al tocar «Usar». */
  suggestion?: Suggestion | null;
  disabled?: boolean;
  /** Se puede hacer sin carga: el peso vacío vale 0. */
  bodyweight?: boolean;
  /** false si no se guardó: el botón no dirá «Guardada». */
  onSave: (value: {
    weightKg: number;
    reps: number;
    rir: number | null;
    side: 'both' | 'left' | 'right';
    isWarmup: boolean;
    setType: 'normal' | 'drop' | 'failure';
  }) => void | Promise<boolean>;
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
  suggestion = null,
  disabled = false,
  bodyweight = false,
  onSave,
}: SetRowProps) {
  const [weightKg, setWeightKg] = useState('');
  const [reps, setReps] = useState('');
  const [rir, setRir] = useState('');
  const [saved, setSaved] = useState(false);
  const [kind, setKind] = useState<SetKind>(isWarmup ? 'warmup' : 'normal');
  const errorId = useId();

  const sideLabel =
    side === 'left' ? 'Izquierda' : side === 'right' ? 'Derecha' : null;
  const lastText = lastSet
    ? `última vez: ${loadText(lastSet.weightKg)} × ${lastSet.reps}${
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

  function applySuggestion() {
    if (!suggestion) return;
    setWeightKg(String(suggestion.weightKg));
    setReps(String(suggestion.reps));
    setSaved(false);
  }

  async function handleSave() {
    const weight = Number(weightKg);
    const repsNum = Number(reps);
    if (!Number.isFinite(weight) || !Number.isFinite(repsNum)) return;
    const ok = await onSave({
      weightKg: weight,
      reps: repsNum,
      rir: rir === '' ? null : Number(rir),
      side,
      ...kindFields(kind),
    });
    if (ok === false) return;
    setSaved(true);
    setKind((k) => (k === 'drop' || k === 'failure' ? 'normal' : k));
  }

  const inputClass =
    'h-12 w-full rounded-md border border-border-input bg-surface px-2 text-base text-text';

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
          <span className="text-xs font-medium text-muted">
            {bodyweight ? 'Lastre (kg)' : 'Peso (kg)'}
          </span>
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
            aria-describedby={fieldError ? errorId : undefined}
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
            aria-describedby={fieldError ? errorId : undefined}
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

      {suggestion && (
        <div className="flex items-center gap-2 rounded-md bg-surface-muted p-2">
          <p className="min-w-0 flex-1 text-sm text-text">
            <span className="font-semibold">
              Sugerencia: {loadText(suggestion.weightKg)} × {suggestion.reps}
            </span>
            <span className="block text-muted">{suggestion.reason}</span>
          </p>
          <button
            type="button"
            onClick={applySuggestion}
            aria-label={`Usar la sugerencia en ${exerciseName}${
              sideLabel ? `, ${sideLabel}` : ''
            }`}
            className="h-12 shrink-0 rounded-md bg-surface px-4 text-sm font-semibold text-text"
          >
            Usar
          </button>
        </div>
      )}

      <label className="flex items-center gap-2">
        <span className="shrink-0 text-xs font-medium text-muted">
          Tipo de serie
        </span>
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as SetKind);
            setSaved(false);
          }}
          className={inputClass}
        >
          {SET_KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={disabled || (weightKg === '' && !bodyweight) || reps === ''}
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
        {kind === 'warmup' && (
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
          <p id={errorId} role="alert" className="text-sm text-danger">
            {fieldError}
          </p>
        )}
      </div>
    </div>
  );
}
