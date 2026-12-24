'use client';

import { ArrowDown, ArrowUp, Link2, Plus, Trash2, Unlink } from 'lucide-react';
import ExerciseThumb from './ExerciseThumb';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  addExercise,
  canMove,
  draftToPayload,
  isJoinedWithPrevious,
  joinWithPrevious,
  MAX_EXERCISES,
  moveExercise,
  removeExercise,
  REST_OPTIONS,
  splitFromPrevious,
  supersetLabel,
  validateDraft,
  type DraftExercise,
  type RoutineDraft,
} from '../lib/templates/draft';
import ExerciseSheet from './ExerciseSheet';

interface RoutineEditorProps {
  initial: RoutineDraft;
  /** Sin id se crea una rutina nueva. */
  templateId?: string;
}

const FIELD =
  'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const ICON_BUTTON =
  'flex h-12 w-12 items-center justify-center rounded-md border border-border bg-surface text-text disabled:opacity-40';
const SECONDARY =
  'flex h-12 items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 text-sm font-semibold text-text';

const NUMBER_FIELDS = [
  { field: 'sets', label: 'Series' },
  { field: 'rir', label: 'RIR' },
  { field: 'repMin', label: 'Reps mín.' },
  { field: 'repMax', label: 'Reps máx.' },
] as const;

/**
 * Editor de rutina: nombre, carpeta y lista ordenada de ejercicios
 * con sus objetivos y superseries. La lógica de la lista vive en
 * lib/templates/draft.ts.
 */
export default function RoutineEditor({
  initial,
  templateId,
}: RoutineEditorProps) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [folders, setFolders] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = !saved && JSON.stringify(draft) !== JSON.stringify(initial);

  useEffect(() => {
    // Las sugerencias de carpeta son opcionales: si fallan, se escribe a mano.
    fetch('/api/templates')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { folders?: string[] } | null) => {
        setFolders((body?.folders ?? []).filter(Boolean));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function setExercises(change: (list: DraftExercise[]) => DraftExercise[]) {
    setError(null);
    setDraft((d) => ({ ...d, exercises: change(d.exercises) }));
  }

  function patch(index: number, values: Partial<DraftExercise>) {
    setExercises((list) =>
      list.map((item, i) => (i === index ? { ...item, ...values } : item)),
    );
  }

  async function save() {
    const problem = validateDraft(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(
        templateId ? `/api/templates/${templateId}` : '/api/templates',
        {
          method: templateId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draftToPayload(draft)),
        },
      );
      if (!res.ok) throw new Error('template_save_failed');
      setSaved(true);
      router.push('/entreno');
    } catch {
      setError('No se pudo guardar. Tus cambios siguen aquí.');
      setSaving(false);
    }
  }

  let supersets = 0;
  const labels = draft.exercises.map((item, i) => {
    const starts =
      item.superset != null && !isJoinedWithPrevious(draft.exercises, i);
    return starts ? supersetLabel(supersets++) : null;
  });
  // Cada ejercicio de una superserie lleva la etiqueta de su bloque.
  labels.forEach((_, i) => {
    if (isJoinedWithPrevious(draft.exercises, i)) labels[i] = labels[i - 1];
  });

  return (
    <div className="flex flex-col gap-4 pb-24">
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        Nombre
        <input
          value={draft.name}
          maxLength={100}
          required
          onChange={(e) => {
            setError(null);
            setDraft((d) => ({ ...d, name: e.target.value }));
          }}
          className={FIELD}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        Carpeta (opcional)
        <input
          value={draft.folder}
          maxLength={50}
          list="carpetas"
          onChange={(e) =>
            setDraft((d) => ({ ...d, folder: e.target.value }))
          }
          className={FIELD}
        />
        <datalist id="carpetas">
          {folders.map((folder) => (
            <option key={folder} value={folder} />
          ))}
        </datalist>
      </label>

      {draft.exercises.length === 0 ? (
        <p className="rounded-lg border border-border bg-surface-muted p-4 text-base text-text">
          Sin ejercicios
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {draft.exercises.map((item, index) => {
            const joined = isJoinedWithPrevious(draft.exercises, index);
            return (
              <li
                key={item.key}
                aria-label={item.name}
                className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
              >
                {labels[index] && (
                  <p className="w-fit rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-text">
                    {labels[index]}
                  </p>
                )}
                <div className="flex items-center gap-3">
                  <ExerciseThumb src={item.imageUrl} />
                  <h2 className="min-w-0 break-words text-base font-semibold text-text">
                    {item.name}
                  </h2>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {NUMBER_FIELDS.map(({ field, label }) => (
                    <label
                      key={field}
                      className="flex min-w-0 flex-col gap-1 text-sm text-muted"
                    >
                      {label}
                      <input
                        inputMode="numeric"
                        maxLength={3}
                        value={item[field]}
                        onChange={(e) =>
                          patch(index, {
                            [field]: e.target.value.replace(/\D/g, ''),
                          })
                        }
                        className={FIELD}
                      />
                    </label>
                  ))}
                </div>

                <label className="flex flex-col gap-1 text-sm text-muted">
                  Descanso
                  <select
                    value={item.rest ?? ''}
                    onChange={(e) =>
                      patch(index, {
                        rest:
                          e.target.value === '' ? null : Number(e.target.value),
                      })
                    }
                    className={FIELD}
                  >
                    <option value="">Sin fijar</option>
                    {(item.rest == null || REST_OPTIONS.includes(item.rest)
                      ? REST_OPTIONS
                      : [...REST_OPTIONS, item.rest].sort((a, b) => a - b)
                    ).map((seconds) => (
                      <option key={seconds} value={seconds}>
                        {seconds} s
                      </option>
                    ))}
                  </select>
                </label>

                <details>
                  <summary className="flex h-12 cursor-pointer items-center text-sm font-semibold text-text">
                    {item.notes ? 'Notas (con texto)' : 'Notas'}
                  </summary>
                  <textarea
                    aria-label={`Notas de ${item.name}`}
                    value={item.notes}
                    maxLength={500}
                    rows={3}
                    onChange={(e) => patch(index, { notes: e.target.value })}
                    className="w-full rounded-md border border-border-input bg-surface p-3 text-base text-text"
                  />
                </details>

                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-label={`Subir ${item.name}`}
                    disabled={!canMove(draft.exercises, index, -1)}
                    onClick={() =>
                      setExercises((list) => moveExercise(list, index, -1))
                    }
                    className={ICON_BUTTON}
                  >
                    <ArrowUp aria-hidden="true" className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Bajar ${item.name}`}
                    disabled={!canMove(draft.exercises, index, 1)}
                    onClick={() =>
                      setExercises((list) => moveExercise(list, index, 1))
                    }
                    className={ICON_BUTTON}
                  >
                    <ArrowDown aria-hidden="true" className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Quitar ${item.name}`}
                    onClick={() =>
                      setExercises((list) => removeExercise(list, index))
                    }
                    className={`${ICON_BUTTON} ml-auto`}
                  >
                    <Trash2 aria-hidden="true" className="h-5 w-5" />
                  </button>
                </div>

                {index > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setExercises((list) =>
                        joined
                          ? splitFromPrevious(list, index)
                          : joinWithPrevious(list, index),
                      )
                    }
                    className={SECONDARY}
                  >
                    {joined ? (
                      <Unlink aria-hidden="true" className="h-5 w-5 shrink-0" />
                    ) : (
                      <Link2 aria-hidden="true" className="h-5 w-5 shrink-0" />
                    )}
                    {joined ? 'Separar' : 'Unir en superserie con el anterior'}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {draft.exercises.length < MAX_EXERCISES && (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className={SECONDARY}
        >
          <Plus aria-hidden="true" className="h-5 w-5" />
          Añadir ejercicio
        </button>
      )}

      <ExerciseSheet
        open={picking}
        title="Añadir ejercicio"
        excludeIds={draft.exercises.map((item) => item.exerciseId)}
        onClose={() => setPicking(false)}
        onSelect={(exercise) => {
          setExercises((list) => addExercise(list, exercise));
          setPicking(false);
        }}
      />

      <div className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 border-t border-border bg-surface">
        <div className="mx-auto flex max-w-md flex-col gap-2 p-3">
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          {confirmingCancel && (
            <p role="alert" className="text-sm text-text">
              Hay cambios sin guardar.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                if (dirty && !confirmingCancel) setConfirmingCancel(true);
                else router.push('/entreno');
              }}
              className={SECONDARY}
            >
              {confirmingCancel ? 'Descartar cambios' : 'Cancelar'}
            </button>
            {confirmingCancel ? (
              <button
                type="button"
                onClick={() => setConfirmingCancel(false)}
                className="h-12 rounded-md bg-accent px-3 text-sm font-semibold text-on-accent"
              >
                Seguir editando
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || saved}
                className="h-12 rounded-md bg-accent px-3 text-sm font-semibold text-on-accent"
              >
                {saving ? 'Guardando…' : 'Guardar'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
