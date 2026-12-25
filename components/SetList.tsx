'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChartLine, Trash2, Video } from 'lucide-react';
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
  /** client_id de las que esperan señal. */
  waiting?: ReadonlySet<string>;
  onUpdate: (set: StoreSetRow, patch: SetPatch) => boolean;
  onDelete: (set: StoreSetRow) => void;
  /** Análisis por video de la serie; null: no lleva enlace. */
  technique?: (set: StoreSetRow) => { href: string; done: boolean } | null;
}

const inputClass =
  'h-12 w-full rounded-md border border-border-input bg-surface px-2 text-base text-text';
const badgeClass =
  'rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted';

function kindOf(set: StoreSetRow): SetKind {
  if (set.is_warmup) return 'warmup';
  return set.set_type ?? 'normal';
}

/** `name`: «serie 2 de …». `done`: ya tiene sus medidas. */
export function TechniqueLink({ href, done, name }: { href: string; done: boolean; name: string }) {
  const Icon = done ? ChartLine : Video;
  return (
    <Link
      href={href}
      aria-label={`${done ? 'Ver' : 'Analizar'} la técnica: ${name}`}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-md ${done ? 'text-success' : 'text-accent'}`}
    >
      <Icon aria-hidden="true" size={20} />
    </Link>
  );
}

/** Series guardadas de un ejercicio; al tocar una se corrige o se borra. */
export default function SetList({
  sets,
  exerciseName,
  editable,
  waiting,
  onUpdate,
  onDelete,
  technique,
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

  function save(set: StoreSetRow) {
    const ok = onUpdate(set, {
      weightKg: Number(weightKg),
      reps: Number(reps),
      rir: rir === '' ? null : Number(rir),
      ...kindFields(kind),
    });
    if (ok) setEditing(null);
  }

  const numbers = new Map<string, number>();

  return (
    <ul className="flex flex-col divide-y divide-border">
      {sets.map((s) => {
        // Cada lado lleva su propia cuenta y el calentamiento no cuenta,
        // como en la fila de captura.
        const n = (numbers.get(s.side) ?? 0) + 1;
        if (!s.is_warmup) numbers.set(s.side, n);
        const title = s.is_warmup ? 'Calentamiento' : `Serie ${n}`;
        const sideLabel =
          s.side === 'left'
            ? 'Izquierda'
            : s.side === 'right'
              ? 'Derecha'
              : null;
        const name = `${title.toLowerCase()}${sideLabel ? `, ${sideLabel}` : ''} de ${exerciseName}`;

        if (editing === s.client_id) {
          const fields = [
            { label: 'Peso (kg)', value: weightKg, set: setWeightKg },
            { label: 'Reps', value: reps, set: setReps },
            { label: 'RIR', value: rir, set: setRir },
          ];
          return (
            <li
              key={s.client_id}
              className="flex flex-col gap-2 rounded-md bg-surface-muted p-2"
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
                  className="h-12 flex-1 rounded-md bg-surface text-sm font-semibold text-text"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => save(s)}
                  disabled={weightKg === '' || reps === ''}
                  className="h-12 flex-1 rounded-md bg-accent text-sm font-semibold text-on-accent disabled:opacity-50"
                >
                  Guardar cambios
                </button>
              </div>
              <button
                type="button"
                onClick={() => onDelete(s)}
                aria-label={`Borrar ${name}`}
                className="flex h-12 items-center justify-center gap-2 text-sm font-semibold text-danger"
              >
                <Trash2 aria-hidden="true" size={18} />
                Borrar serie
              </button>
            </li>
          );
        }

        const summary = `${loadText(s.weight_kg)} × ${s.reps}${
          s.rir != null ? ` · RIR ${s.rir}` : ''
        }`;
        const content = (
          <>
            <span className="numeric min-w-0 flex-1 text-base text-text">
              {title}: {summary}
              {sideLabel ? ` · ${sideLabel}` : ''}
            </span>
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
            {waiting?.has(s.client_id) && <span className={badgeClass}>Por sincronizar</span>}
          </>
        );
        const video = s.is_warmup ? null : technique?.(s);
        const rowClass =
          'flex min-h-12 w-full min-w-0 flex-wrap items-center gap-2 py-1 text-left';

        return (
          <li key={s.client_id} className={video ? 'flex items-center gap-1' : undefined}>
            {editable ? (
              <button
                type="button"
                onClick={() => startEdit(s)}
                aria-label={`Editar ${name}: ${summary}`}
                className={rowClass}
              >
                {content}
              </button>
            ) : (
              <div className={rowClass}>{content}</div>
            )}
            {video && <TechniqueLink {...video} name={name} />}
          </li>
        );
      })}
    </ul>
  );
}
