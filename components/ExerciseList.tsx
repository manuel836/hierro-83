'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import ExerciseThumb from './ExerciseThumb';
import { Check, ChevronRight, Search } from 'lucide-react';
import { MUSCLE_GROUPS } from '../lib/exercises/muscles';
import {
  filterLibrary,
  muscleGroupsOf,
  type ExerciseRow,
} from '../lib/exercises/search';

const PAGE = 40;

// Una sola descarga por montaje de la app, compartida por el panel y la página.
let library: Promise<ExerciseRow[]> | null = null;
let skipHttpCache = false;

export function loadExercises(): Promise<ExerciseRow[]> {
  if (!library) {
    library = fetch('/api/exercises', skipHttpCache ? { cache: 'reload' } : undefined)
      .then(async (res) => {
        if (!res.ok) throw new Error('exercises_failed');
        const json = (await res.json()) as { exercises: ExerciseRow[] };
        skipHttpCache = false;
        return json.exercises;
      })
      .catch((error: unknown) => {
        library = null;
        throw error;
      });
  }
  return library;
}

export function invalidateExercises(): void {
  library = null;
  skipHttpCache = true;
}

/** La biblioteca con sus estados de carga y error. */
export function useExerciseLibrary(enabled = true) {
  const [exercises, setExercises] = useState<ExerciseRow[] | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(() => {
    setError(false);
    loadExercises().then(setExercises, () => setError(true));
  }, []);

  useEffect(() => {
    if (enabled) reload();
  }, [enabled, reload]);

  return { exercises, error, reload };
}

interface ExerciseListProps {
  exercises: ExerciseRow[] | null;
  error: boolean;
  reload: () => void;
  excludeIds?: string[];
  onSelect: (exercise: ExerciseRow) => void;
  /** Dónde se fija el buscador; la página deja libre su cabecera. */
  stickyTop?: string;
}

const FIELD =
  'h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text';

/** Lista de la biblioteca: búsqueda, grupo muscular, equipo y crear propio. */
export default function ExerciseList({
  exercises,
  error,
  reload,
  excludeIds = [],
  onSelect,
  stickyTop = 'top-0',
}: ExerciseListProps) {
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equipment, setEquipment] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const deferredQuery = useDeferredValue(query);

  const equipments = useMemo(
    () =>
      [...new Set((exercises ?? []).flatMap((e) => e.equipment))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [exercises],
  );
  const filtered = useMemo(
    () => filterLibrary(exercises ?? [], { q: deferredQuery, muscle, equipment }),
    [exercises, deferredQuery, muscle, equipment],
  );
  const excluded = new Set(excludeIds);

  function clearFilters() {
    setQuery('');
    setMuscle('');
    setEquipment('');
    setLimit(PAGE);
  }

  if (!exercises) {
    return error ? (
      <div role="alert" className="rounded-lg border border-border bg-surface p-4">
        <p className="text-base text-danger">No se pudieron cargar los ejercicios.</p>
        <button
          type="button"
          onClick={reload}
          className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
        >
          Reintentar
        </button>
      </div>
    ) : (
      <div role="status" className="flex flex-col gap-3 pt-3">
        <span className="sr-only">Cargando ejercicios…</span>
        <div className="h-28 animate-pulse rounded-lg bg-surface-muted" />
        <div className="h-[44rem] animate-pulse rounded-lg bg-surface-muted" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={`sticky z-[5] flex flex-col gap-2 bg-bg pb-1 pt-3 ${stickyTop}`}>
        <label className="relative block">
          <span className="sr-only">Buscar ejercicio</span>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-muted"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Buscar ejercicio"
            enterKeyHint="search"
            className={`${FIELD} pl-10`}
          />
        </label>

        <div
          role="group"
          aria-label="Filtrar por grupo muscular"
          className="flex gap-2 overflow-x-auto p-1"
        >
          {MUSCLE_GROUPS.map((group) => (
            <button
              key={group}
              type="button"
              aria-pressed={muscle === group}
              onClick={() => {
                setMuscle(muscle === group ? '' : group);
                setLimit(PAGE);
              }}
              className={`flex h-11 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-semibold capitalize ${
                muscle === group
                  ? 'bg-accent text-on-accent'
                  : 'bg-surface-muted text-text'
              }`}
            >
              {muscle === group && <Check aria-hidden="true" className="h-4 w-4" />}
              {group}
            </button>
          ))}
        </div>
      </div>

      <select
        aria-label="Filtrar por equipo"
        value={equipment}
        onChange={(e) => {
          setEquipment(e.target.value);
          setLimit(PAGE);
        }}
        className={FIELD}
      >
        <option value="">Todo el equipo</option>
        {equipments.map((item) => (
          <option key={item} value={item}>
            {item}
          </option>
        ))}
      </select>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">Sin ejercicios con ese filtro.</p>
          {(query || muscle || equipment) && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-3 h-12 rounded-md border border-border px-5 text-sm font-semibold text-text"
            >
              Limpiar filtros
            </button>
          )}
          {query.trim() !== '' && (
            <CreateExercise
              name={query.trim()}
              initialMuscle={muscle}
              onCreated={(exercise) => {
                invalidateExercises();
                reload();
                onSelect(exercise);
              }}
            />
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface px-3">
          {filtered.slice(0, limit).map((exercise) => {
            const taken = excluded.has(exercise.id ?? '');
            return (
              <li key={exercise.id ?? exercise.name}>
                <button
                  type="button"
                  disabled={taken}
                  onClick={() => onSelect(exercise)}
                  className="flex w-full items-center gap-3 py-3 text-left"
                >
                  <ExerciseThumb src={exercise.imageUrl} />
                  <span className="flex min-w-0 flex-1 flex-col break-words">
                    <span className="text-base font-semibold text-text">
                      {exercise.name}
                    </span>
                    <span className="text-sm text-muted">
                      {[
                        muscleGroupsOf(exercise).join(', '),
                        exercise.equipment.join(', '),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  {taken ? (
                    <span className="shrink-0 text-sm font-semibold text-muted">
                      Ya está
                    </span>
                  ) : (
                    <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {filtered.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + PAGE)}
          className="h-12 rounded-md bg-surface-muted text-sm font-semibold text-text"
        >
          Ver más ({filtered.length - limit})
        </button>
      )}
    </div>
  );
}

function CreateExercise({
  name,
  initialMuscle,
  onCreated,
}: {
  name: string;
  initialMuscle: string;
  onCreated: (exercise: ExerciseRow) => void;
}) {
  const [muscle, setMuscle] = useState(initialMuscle);
  const [equipment, setEquipment] = useState('');
  const [unilateral, setUnilateral] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    if (!muscle) {
      setError('Elige el grupo muscular.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await fetch('/api/exercises', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          muscle_groups: [muscle],
          equipment: equipment
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          unilateral,
        }),
      });
      if (!res.ok) throw new Error('create_failed');
      const json = (await res.json()) as { exercise: ExerciseRow };
      onCreated(json.exercise);
    } catch {
      setError('No se pudo crear. Inténtalo otra vez.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-border pt-4">
      <p className="break-words text-base font-semibold text-text">
        Crear ejercicio propio: {name}
      </p>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text">Grupo muscular</span>
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} className={FIELD}>
          <option value="">Elige uno</option>
          {MUSCLE_GROUPS.map((group) => (
            <option key={group} value={group}>
              {group}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text">Equipo (opcional)</span>
        <input
          type="text"
          value={equipment}
          maxLength={50}
          onChange={(e) => setEquipment(e.target.value)}
          placeholder="barra, banca"
          className={FIELD}
        />
      </label>
      <label className="flex h-12 items-center gap-2 text-base text-text">
        <input
          type="checkbox"
          checked={unilateral}
          onChange={(e) => setUnilateral(e.target.checked)}
          className="h-5 w-5"
        />
        Unilateral (cada lado por separado)
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={create}
        disabled={saving}
        className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
      >
        {saving ? 'Creando…' : 'Crear ejercicio'}
      </button>
    </div>
  );
}
