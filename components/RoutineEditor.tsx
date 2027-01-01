'use client';

import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Link2,
  Plus,
  Trash2,
  Unlink,
} from 'lucide-react';
import ExerciseThumb from './ExerciseThumb';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { TitleBar } from './BackButton';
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
import ActionMenu, { type Action } from './ActionMenu';
import ExerciseSheet from './ExerciseSheet';

interface RoutineEditorProps {
  title: string;
  initial: RoutineDraft;
  /** Sin id se crea una rutina nueva. */
  templateId?: string;
}

const FIELD =
  'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const SECONDARY =
  'flex h-12 items-center justify-center gap-2 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text';

const NUMBER_FIELDS = [
  { field: 'sets', label: 'Series' },
  { field: 'rir', label: 'RIR' },
  { field: 'repMin', label: 'Reps mín.' },
  { field: 'repMax', label: 'Reps máx.' },
] as const;

function restText(seconds: number): string {
  const min = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (min === 0) return `${seconds} s`;
  return rest === 0 ? `${min} min` : `${min} min ${rest} s`;
}

/** «3 × 8–12 · RIR 2 · 2 min» */
function targetsText(item: DraftExercise): string {
  const reps =
    item.repMin && item.repMax && item.repMin !== item.repMax
      ? `${item.repMin}–${item.repMax}`
      : item.repMin || item.repMax;
  const volume =
    item.sets && reps
      ? `${item.sets} × ${reps}`
      : item.sets
        ? `${item.sets} ${item.sets === '1' ? 'serie' : 'series'}`
        : reps && `${reps} reps`;
  return (
    [volume, item.rir && `RIR ${item.rir}`, item.rest != null && restText(item.rest)]
      .filter(Boolean)
      .join(' · ') || 'Sin objetivos'
  );
}

/**
 * Editor de rutina: nombre, carpeta y lista ordenada de ejercicios
 * con sus objetivos y superseries. La lógica de la lista vive en
 * lib/templates/draft.ts.
 */
export default function RoutineEditor({
  title,
  initial,
  templateId,
}: RoutineEditorProps) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [folders, setFolders] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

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
      // El ejercicio con el problema se abre para corregirlo.
      const wrong = draft.exercises.find((ex) => problem.startsWith(`${ex.name}:`));
      if (wrong) setOpenKey(wrong.key);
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
      // Si ya se fue a otra pantalla, ahí se queda.
      if (here.current) router.push('/entreno');
    } catch {
      setError('No se pudo guardar. Tus cambios siguen aquí.');
      setSaving(false);
    }
  }

  /** Lo escrito no se pierde por un toque. */
  function leave() {
    if (saving || !dirty || window.confirm('¿Salir sin guardar? Se pierde lo que cambiaste.')) router.push('/entreno');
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
    <div className="flex flex-col gap-4 pb-28">
      <TitleBar label="Volver a Entreno" onBack={leave}>
        {title}
      </TitleBar>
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
        <p className="rounded-lg bg-surface-muted p-4 text-base text-text">
          Sin ejercicios. Añade el primero.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {draft.exercises.map((item, index) => {
            const joined = isJoinedWithPrevious(draft.exercises, index);
            const open = openKey === item.key;
            const actions: Action[] = [
              {
                label: 'Subir',
                Icon: ArrowUp,
                disabled: !canMove(draft.exercises, index, -1),
                onSelect: () => setExercises((list) => moveExercise(list, index, -1)),
              },
              {
                label: 'Bajar',
                Icon: ArrowDown,
                disabled: !canMove(draft.exercises, index, 1),
                onSelect: () => setExercises((list) => moveExercise(list, index, 1)),
              },
              ...(index > 0
                ? [
                    {
                      label: joined ? 'Separar' : 'Unir en superserie con el anterior',
                      Icon: joined ? Unlink : Link2,
                      onSelect: () =>
                        setExercises((list) =>
                          joined
                            ? splitFromPrevious(list, index)
                            : joinWithPrevious(list, index),
                        ),
                    },
                  ]
                : []),
              {
                label: 'Quitar',
                Icon: Trash2,
                danger: true,
                onSelect: () => setExercises((list) => removeExercise(list, index)),
              },
            ];
            return (
              <li
                key={item.key}
                aria-label={item.name}
                className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3"
              >
                {labels[index] && (
                  <p className="w-fit rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                    {labels[index]}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenKey(open ? null : item.key)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <ExerciseThumb src={item.imageUrl} />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-base font-bold text-text">{item.name}</span>
                      <span className="block text-sm tabular-nums text-muted">
                        {targetsText(item)}
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`h-5 w-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                  <ActionMenu title={item.name} actions={actions} />
                </div>

                {open && (
                  <div className="flex flex-col gap-3 border-t border-border pt-3">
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
                            rest: e.target.value === '' ? null : Number(e.target.value),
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
                            {restText(seconds)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="flex flex-col gap-1 text-sm text-muted">
                      Notas
                      <textarea
                        aria-label={`Notas de ${item.name}`}
                        value={item.notes}
                        maxLength={500}
                        rows={2}
                        onChange={(e) => patch(index, { notes: e.target.value })}
                        className="w-full rounded-md border border-border-input bg-surface p-3 text-base text-text"
                      />
                    </label>
                  </div>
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
          setOpenKey(null);
          setPicking(false);
        }}
      />

      {/* Por encima del menú flotante y de su degradado. */}
      <div className="fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] px-3">
        <div className="mx-auto flex max-w-md flex-col gap-2 rounded-lg border border-border bg-surface p-3 shadow-lg">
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
                className="h-12 rounded-md bg-accent px-3 text-base font-semibold text-on-accent disabled:opacity-50"
              >
                Seguir editando
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || saved}
                className="h-12 rounded-md bg-accent px-3 text-base font-semibold text-on-accent disabled:opacity-50"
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
