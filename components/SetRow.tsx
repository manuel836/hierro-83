'use client';

import { Check, Minus, Plus } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { loadText } from '../lib/sessions/load';
import { stepValue, type Prefill } from '../lib/sessions/planned';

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

const RIR_HELP_KEY = 'hierro83:rir-help';

export interface SetRowProps {
  /** Número de serie dentro del ejercicio (1, 2, 3…). */
  setNumber: number;
  /** Nombre del ejercicio, para las etiquetas. */
  exerciseName: string;
  /** Lado, para ejercicios unilaterales (dos filas independientes). */
  side?: 'both' | 'left' | 'right';
  /** Última vez registrada: se muestra como pista y se copia al tocarla. */
  lastSet?: { weightKg: number; reps: number; rir: number | null } | null;
  /** Con lo que se rellenan los campos que la persona no ha tocado. */
  prefill: Prefill;
  /** Salto de los botones de peso, en kg. */
  step: number;
  /** El PR es un hecho de la base; aquí solo se muestra. */
  isPr?: boolean;
  /** Error de campo, p. ej. peso 0 o reps 0 rechazados por la API. */
  fieldError?: string;
  disabled?: boolean;
  /** Se puede hacer sin carga: el peso vacío vale 0. */
  bodyweight?: boolean;
  /** false si no se guardó: lo escrito se conserva. */
  onSave: (value: {
    weightKg: number;
    reps: number;
    rir: number | null;
    side: 'both' | 'left' | 'right';
    isWarmup: boolean;
    setType: 'normal' | 'drop' | 'failure';
  }) => void | Promise<boolean>;
}

const UNTOUCHED = { weight: null, reps: null, rir: null } as {
  weight: string | null;
  reps: string | null;
  rir: string | null;
};

const text = (value: number | null) => (value != null ? String(value) : '');

/**
 * SetRow — la siguiente serie, ya rellena: si nadie toca nada,
 * «Guardar serie» registra lo sugerido. Nada se guarda solo.
 */
export default function SetRow({
  setNumber,
  exerciseName,
  side = 'both',
  lastSet = null,
  prefill,
  step,
  isPr = false,
  fieldError,
  disabled = false,
  bodyweight = false,
  onSave,
}: SetRowProps) {
  const [typed, setTyped] = useState(UNTOUCHED);
  const [kind, setKind] = useState<SetKind>('normal');
  const [rirHelp, setRirHelp] = useState(false);
  const errorId = useId();
  const helpId = useId();

  useEffect(() => {
    try {
      setRirHelp(!window.localStorage.getItem(RIR_HELP_KEY));
    } catch {
      setRirHelp(true);
    }
  }, []);

  const weightKg = typed.weight ?? text(prefill.weightKg);
  const reps = typed.reps ?? text(prefill.reps);
  // Vacío se guarda como null: el RIR es un dato medido.
  const rir = typed.rir ?? '';
  const sideLabel =
    side === 'left' ? 'Izquierda' : side === 'right' ? 'Derecha' : null;
  const label = `serie ${setNumber} de ${exerciseName}`;
  const lastText = lastSet
    ? `última vez: ${loadText(lastSet.weightKg)} × ${lastSet.reps}${
        lastSet.rir != null ? ` · RIR ${lastSet.rir}` : ''
      }`
    : null;

  function write(field: keyof typeof UNTOUCHED, value: string) {
    setTyped((t) => ({ ...t, [field]: value }));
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
    setRirHelp(false);
    try {
      window.localStorage.setItem(RIR_HELP_KEY, '1');
    } catch {
      // Sin almacenamiento la ayuda vuelve a salir; no pasa nada.
    }
    // En el calentamiento la sugerencia es del peso de trabajo: se queda lo escrito.
    if (kind === 'warmup') return;
    // Con red lenta ya pudo escribir la serie siguiente: eso no se borra.
    setTyped((now) => (now === typed ? UNTOUCHED : now));
    setKind('normal');
  }

  const inputClass = (suggested: boolean) =>
    `numeric h-14 w-full min-w-0 rounded-md border px-1 text-center text-2xl text-text placeholder:text-lg placeholder:font-medium placeholder:text-muted ${
      suggested
        ? 'border-dashed border-accent bg-accent-soft'
        : 'border-border-input bg-surface'
    }`;
  const stepClass =
    'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted text-text';

  const fields = [
    {
      key: 'weight' as const,
      title: bodyweight ? 'Lastre (kg)' : 'Peso (kg)',
      aria: `Peso en kg, ${label}`,
      value: weightKg,
      delta: step,
      what: 'peso',
    },
    {
      key: 'reps' as const,
      title: 'Reps',
      aria: `Repeticiones, ${label}`,
      value: reps,
      delta: 1,
      what: 'repeticiones',
    },
    {
      key: 'rir' as const,
      title: 'RIR',
      aria: `RIR, ${label}`,
      value: rir,
      delta: 0,
      what: 'RIR',
    },
  ];
  const suggested = (key: keyof typeof UNTOUCHED, value: string) =>
    typed[key] === null && value !== '';

  return (
    <div className="flex flex-col gap-2 border-t border-border pt-3">
      {sideLabel && (
        <p className="text-sm font-semibold text-text">{sideLabel}</p>
      )}
      {isPr && <p className="text-sm font-semibold text-success">¡Nuevo PR!</p>}
      <div className="grid grid-cols-3 gap-2">
        {fields.map((field) => (
          <div key={field.key} className="flex min-w-0 flex-col gap-1">
            <span
              aria-hidden="true"
              className="text-center text-xs font-medium text-muted"
            >
              {field.title}
            </span>
            {field.delta > 0 ? (
              <button
                type="button"
                onClick={() =>
                  write(field.key, stepValue(field.value, field.delta))
                }
                aria-label={`Subir ${field.what}, ${label}${sideLabel ? `, ${sideLabel}` : ''}`}
                className={stepClass}
              >
                <Plus aria-hidden="true" size={22} />
              </button>
            ) : (
              <span aria-hidden="true" className="h-12" />
            )}
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={field.key === 'rir' ? 10 : undefined}
              step="any"
              value={field.value}
              onChange={(e) => write(field.key, e.target.value)}
              onFocus={(e) => e.target.select()}
              placeholder={
                field.key === 'rir' && prefill.rir != null
                  ? `¿${prefill.rir}?`
                  : '—'
              }
              aria-label={field.aria}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={
                fieldError
                  ? errorId
                  : field.key === 'rir' && rirHelp
                    ? helpId
                    : undefined
              }
              className={inputClass(suggested(field.key, field.value))}
            />
            {field.delta > 0 && (
              <button
                type="button"
                onClick={() =>
                  write(field.key, stepValue(field.value, -field.delta))
                }
                aria-label={`Bajar ${field.what}, ${label}${sideLabel ? `, ${sideLabel}` : ''}`}
                className={stepClass}
              >
                <Minus aria-hidden="true" size={22} />
              </button>
            )}
          </div>
        ))}
      </div>

      {rirHelp && (
        <p id={helpId} className="text-right text-xs text-muted">
          RIR: repeticiones que te quedaban
        </p>
      )}

      {prefill.reason && (
        <p className="text-sm text-muted">
          {prefill.weightKg != null && (
            <span className="font-semibold text-accent">Sugerido · </span>
          )}
          {prefill.reason}
        </p>
      )}

      {fieldError && (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {fieldError}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={disabled || (weightKg === '' && !bodyweight) || reps === ''}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-4 text-base font-semibold text-on-accent disabled:opacity-50"
      >
        <Check aria-hidden="true" size={20} />
        Guardar serie
      </button>

      {lastSet && (
        <button
          type="button"
          onClick={() =>
            setTyped({
              weight: String(lastSet.weightKg),
              reps: String(lastSet.reps),
              rir: null,
            })
          }
          aria-label={`Serie ${setNumber}${
            sideLabel ? `, ${sideLabel}` : ''
          }: autocompletar con la última vez`}
          className="min-h-12 text-sm font-medium text-accent"
        >
          {lastText}
        </button>
      )}

      <details>
        <summary className="flex h-12 cursor-pointer items-center text-sm font-medium text-muted">
          Más opciones
          {kind !== 'normal' &&
            ` · ${SET_KINDS.find((k) => k.value === kind)!.label}`}
        </summary>
        <label className="flex items-center gap-2">
          <span className="shrink-0 text-sm text-muted">Tipo de serie</span>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as SetKind)}
            className="h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-2 text-base text-text"
          >
            {SET_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </select>
        </label>
      </details>
    </div>
  );
}
