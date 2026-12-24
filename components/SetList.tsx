'use client';

import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { SetRow as StoreSetRow } from '../lib/sessions/store';
import { kindFields, SET_KINDS, type SetKind } from './SetRow';
import { loadText } from '../lib/sessions/load';

export interface SetPatch {
  weightKg: number;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  setType: 'normal' | 'drop' | 'failure';
}

interface SetListProps {
  sets: StoreSetRow[];
  exerciseName: string;
  /** false: solo lectura (entreno descartado). */
  editable: boolean;
  onUpdate: (set: StoreSetRow, patch: SetPatch) => Promise<boolean>;
  onDelete: (set: StoreSetRow) => void;
}

const inputClass =
  'h-12 w-full rounded-md border border-border-input bg-surface px-2 text-base text-text';
const badgeClass =
  'rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted';
const iconClass =
  'flex h-12 w-10 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text';

function kindOf(set: StoreSetRow): SetKind {
  if (set.is_warmup) return 'warmup';
  return set.set_type ?? 'normal';
}

/** Series guardadas de un ejercicio, con corrección y borrado. */
export default function SetList({
  sets,
  exerciseName,
  editable,
  onUpdate,
  onDelete,
}: SetListProps) {
  const [editing, setEditing] = useState<string | null>(null);
  const [weightKg, setWeightKg] = useState('');
  const [reps, setReps] = useState('');
  const [rir, setRir] = useState('');
  const [kind, setKind] = useState<SetKind>('normal');

  function startEdit(set: StoreSetRow) {
    setEditing(set.client_id);
    setWeightKg(String(set.weight_kg));
    setReps(String(set.reps));
    setRir(set.rir != null ? String(set.rir) : '');
    setKind(kindOf(set));
  }

  async function save(set: StoreSetRow) {
    const ok = await onUpdate(set, {
      weightKg: Number(weightKg),
      reps: Number(reps),
      rir: rir === '' ? null : Number(rir),
      ...kindFields(kind),
    });
    if (ok) setEditing(null);
  }

  const numbers = new Map<string, number>();

  return (
    <ul className="flex flex-col gap-1">
      {sets.map((s) => {
        // Cada lado lleva su propia cuenta, como la fila de captura.
        const n = (numbers.get(s.side) ?? 0) + 1;
        numbers.set(s.side, n);
        const sideLabel =
          s.side === 'left'
            ? 'Izquierda'
            : s.side === 'right'
              ? 'Derecha'
              : null;
        const name = `serie ${n}${sideLabel ? `, ${sideLabel}` : ''} de ${exerciseName}`;

        if (editing === s.client_id) {
          const fields = [
            { label: 'Peso (kg)', value: weightKg, set: setWeightKg },
            { label: 'Reps', value: reps, set: setReps },
            { label: 'RIR', value: rir, set: setRir },
          ];
          return (
            <li
              key={s.client_id}
              className="flex flex-col gap-2 rounded-md border border-border p-2"
            >
              <p className="text-sm font-semibold text-text">Editar {name}</p>
              <div className="flex gap-2">
                {fields.map((field) => (
                  <label
                    key={field.label}
                    className="flex min-w-0 flex-1 flex-col gap-0.5"
                  >
                    <span className="text-xs font-medium text-muted">
                      {field.label}
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={field.value}
                      onChange={(e) => field.set(e.target.value)}
                      className={inputClass}
                    />
                  </label>
                ))}
              </div>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as SetKind)}
                aria-label="Tipo de la serie editada"
                className={inputClass}
              >
                {SET_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="h-12 flex-1 rounded-md bg-surface-muted text-sm font-semibold text-text"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void save(s)}
                  disabled={weightKg === '' || reps === ''}
                  className="h-12 flex-1 rounded-md bg-accent text-sm font-semibold text-on-accent disabled:opacity-50"
                >
                  Guardar cambios
                </button>
              </div>
            </li>
          );
        }

        return (
          <li key={s.client_id} className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              <span className="text-base text-text">
                Serie {n}: {loadText(s.weight_kg)} × {s.reps}
                {s.rir != null ? ` · RIR ${s.rir}` : ''}
                {sideLabel ? ` · ${sideLabel}` : ''}
              </span>
              {s.is_warmup && <span className={badgeClass}>Calentamiento</span>}
              {!s.is_warmup && s.set_type === 'drop' && (
                <span className={badgeClass}>Dropset</span>
              )}
              {!s.is_warmup && s.set_type === 'failure' && (
                <span className={badgeClass}>Al fallo</span>
              )}
              {s.is_pr && (
                <span className="rounded-full border border-success px-2 py-1 text-xs font-semibold text-success">
                  PR
                </span>
              )}
              {!s.id && <span className={badgeClass}>Por sincronizar</span>}
            </div>
            {editable && s.id && (
              <>
                <button
                  type="button"
                  onClick={() => startEdit(s)}
                  aria-label={`Editar ${name}`}
                  className={iconClass}
                >
                  <Pencil aria-hidden="true" size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(s)}
                  aria-label={`Borrar ${name}`}
                  className={iconClass}
                >
                  <Trash2 aria-hidden="true" size={18} />
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
