'use client';

import { Check, Minus, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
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
/** Cuánto se ve «Serie guardada» antes de poder guardar otra. */
export const SAVED_MS = 1000;

export interface SetRowProps {
  /** Número de la serie de trabajo que sigue (1, 2, 3…). */
  setNumber: number;
  /** Series previstas; de ahí en adelante son extra. */
  targetSets?: number;
  /** «3–6 reps · RIR 2». */
  target?: string;
  /** La última guardada hoy: confirma sin mover nada de lugar. */
  justSaved?: { weightKg: number; reps: number; pending?: boolean } | null;
  /** Nombre del ejercicio, para las etiquetas. */
  exerciseName: string;
  /** Lado, para ejercicios unilaterales (dos filas independientes). */
  side?: 'both' | 'left' | 'right';
  /** Última vez registrada: se muestra como pista y se copia al tocarla. */
  lastSet?: { weightKg: number; reps: number; rir: number | null } | null;
  /** Con lo que se rellenan los campos que la persona no ha tocado. */
  prefill: Prefill;
  /**
   * Un cambio que se puede tomar o deshacer. Va en el renglón de «Sugerido» y con alto fijo:
   * contestar no mueve el botón de guardar. Sin `label` ya contestó, y solo conserva su lugar.
   * `keepsWeight`: no cambia lo sugerido, así que tampoco borra el peso que ya escribió.
   */
  offer?: { text?: string; label?: string; onTake?: () => void; keepsWeight?: boolean } | null;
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
  }) => void | boolean | Promise<boolean>;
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
  targetSets = 0,
  target,
  justSaved = null,
  exerciseName,
  side = 'both',
  lastSet = null,
  prefill,
  offer = null,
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
  const [button, setButton] = useState<'ready' | 'saving' | 'saved'>('ready');
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const errorId = useId();
  const helpId = useId();

  useEffect(() => {
    try {
      setRirHelp(!window.localStorage.getItem(RIR_HELP_KEY));
    } catch {
      setRirHelp(true);
    }
    return () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
  }, []);

  const weightKg = typed.weight ?? text(prefill.weightKg);
  const reps = typed.reps ?? text(prefill.reps);
  // Vacío se guarda como null: el RIR es un dato medido.
  const rir = typed.rir ?? '';
  const sideLabel =
    side === 'left' ? 'Izquierda' : side === 'right' ? 'Derecha' : null;
  const label = `serie ${setNumber} de ${exerciseName}`;
  const lastText = lastSet
    ? `Repetir la última vez: ${loadText(lastSet.weightKg)} × ${lastSet.reps}${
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
    setButton('saving');
    const ok = await onSave({
      weightKg: weight,
      reps: repsNum,
      rir: rir === '' ? null : Number(rir),
      side,
      ...kindFields(kind),
    });
    if (ok === false) {
      setButton('ready');
      return;
    }
    setButton('saved');
    savedTimer.current = setTimeout(() => setButton('ready'), SAVED_MS);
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
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
        <p className="text-muted">
          <span className="font-semibold text-text">
            {sideLabel && `${sideLabel} · `}Serie {setNumber}
            {setNumber <= targetSets && ` de ${targetSets}`}
          </span>
          {target && ` · ${target}`}
        </p>
        <p role="status" className="flex items-center gap-1 text-text">
          {justSaved && (
            <>
              <Check aria-hidden="true" className="h-4 w-4 text-success" />
              <span className="sr-only">Guardada: </span>
              {loadText(justSaved.weightKg)} × {justSaved.reps}
            </>
          )}
        </p>
      </div>
      {isPr && <p className="text-sm font-semibold text-success">¡Nuevo PR!</p>}
      <div className="grid grid-cols-[1.25fr_1fr_1fr] gap-2">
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
            {field.delta > 0 ? (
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
            ) : (
              rirHelp && (
                <p id={helpId} className="text-center text-xs text-muted">
                  reps que te quedaban
                </p>
              )
            )}
          </div>
        ))}
      </div>

      {(prefill.reason || offer) && (
        <div className={offer ? 'flex min-h-12 items-center gap-2' : undefined}>
          <p className="min-w-0 flex-1 text-sm text-muted">
            {offer?.text ? (
              <span className="font-semibold text-text">{offer.text}</span>
            ) : (
              <>
                {prefill.weightKg != null && (
                  <span className="font-semibold text-accent">Sugerido · </span>
                )}
                {prefill.reason}
              </>
            )}
          </p>
          {offer?.label && (
            <button
              type="button"
              onClick={() => {
                if (!offer.keepsWeight) setTyped((now) => ({ ...now, weight: null }));
                offer.onTake?.();
              }}
              className="min-h-12 shrink-0 rounded-md bg-accent-soft px-3 text-sm font-semibold text-accent"
            >
              {offer.label}
              <span className="sr-only">, {label}</span>
            </button>
          )}
        </div>
      )}

      {fieldError && (
        <p id={errorId} role="alert" className="text-sm text-danger">
          {fieldError}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={
          disabled ||
          button !== 'ready' ||
          (weightKg === '' && !bodyweight) ||
          reps === ''
        }
        className={`flex h-14 w-full items-center justify-center gap-2 rounded-md px-4 text-base font-semibold text-on-accent ${
          button === 'saved' ? 'bg-success' : 'bg-accent disabled:opacity-50'
        }`}
      >
        <Check aria-hidden="true" size={20} />
        {button === 'saving'
          ? 'Guardando…'
          : button === 'saved'
            ? 'Serie guardada'
            : 'Guardar serie'}
      </button>

      {justSaved?.pending && (
        <p className="text-sm text-muted">
          Guardada sin conexión · se sincronizará al recuperar la conexión.
        </p>
      )}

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
          className="min-h-12 text-sm font-medium text-accent"
        >
          {lastText}
          <span className="sr-only">
            , {label}
            {sideLabel && `, ${sideLabel}`}
          </span>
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
