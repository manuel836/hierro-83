'use client';

import { useMemo, useState } from 'react';
import {
  INFINITY_GYM_EQUIPMENT,
  INFINITY_GYM_NAME,
} from '../lib/exercises/seed-exercises';
import {
  filterByGymEquipment,
  searchExercises,
  type ExerciseRow,
} from '../lib/exercises/search';
import type { ExerciseCreateInput } from '../lib/validation/exercise';

interface ExercisePickerProps {
  exercises: ExerciseRow[];
  gymName?: string;
  gymEquipment?: string[];
  onSelect: (exercise: ExerciseRow) => void;
  onCreate?: (input: ExerciseCreateInput) => void;
}

/**
 * ExercisePicker — selector de ejercicios (S11, T1).
 * Buscador + filtros por músculo y equipo (chips), filtro por el
 * equipo del gimnasio activo (Infinity Gym) y "crear propio" como
 * primera acción cuando no hay resultados. Solo clases de tokens
 * de DESIGN.md, sin valores crudos. Estados: default, filtered,
 * empty ("Sin ejercicios con ese filtro — limpiar filtros o crear
 * uno propio").
 */
export default function ExercisePicker({
  exercises,
  gymName = INFINITY_GYM_NAME,
  gymEquipment = INFINITY_GYM_EQUIPMENT,
  onSelect,
  onCreate,
}: ExercisePickerProps) {
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState('');
  const [equipment, setEquipment] = useState('');
  const [onlyGym, setOnlyGym] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState('');
  const [customEquipment, setCustomEquipment] = useState('');
  const [customUnilateral, setCustomUnilateral] = useState(false);

  const muscles = useMemo(() => {
    const set = new Set<string>();
    for (const e of exercises) for (const m of e.muscle_groups) set.add(m);
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [exercises]);

  const equipments = useMemo(() => {
    const set = new Set<string>();
    for (const e of exercises) for (const eq of e.equipment) set.add(eq);
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [exercises]);

  const filtered = useMemo(() => {
    let found = searchExercises(exercises, {
      q: query,
      muscle: muscle || undefined,
      equipment: equipment || undefined,
    });
    if (onlyGym) found = filterByGymEquipment(found, gymEquipment);
    return found;
  }, [exercises, query, muscle, equipment, onlyGym, gymEquipment]);

  const hasFilters = query !== '' || muscle !== '' || equipment !== '' || onlyGym;

  function clearFilters() {
    setQuery('');
    setMuscle('');
    setEquipment('');
    setOnlyGym(false);
  }

  function createCustom() {
    if (!onCreate) return;
    const name = customName.trim();
    const muscleGroups = customMuscle
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const equipmentsList = customEquipment
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!name || muscleGroups.length === 0) return;
    onCreate({
      name,
      muscle_groups: muscleGroups,
      equipment: equipmentsList,
      unilateral: customUnilateral,
    });
    setCustomName('');
    setCustomMuscle('');
    setCustomEquipment('');
    setCustomUnilateral(false);
    setShowCreate(false);
  }

  return (
    <div className="flex flex-col gap-4 bg-surface p-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-text">Buscar ejercicio</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar ejercicio"
          aria-label="Buscar ejercicio"
          className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
        />
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por músculo">
        {muscles.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMuscle(muscle === m ? '' : m)}
            aria-pressed={muscle === m}
            className={
              muscle === m
                ? 'h-9 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                : 'h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
            }
          >
            {m}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por equipo">
        {equipments.map((eq) => (
          <button
            key={eq}
            type="button"
            onClick={() => setEquipment(equipment === eq ? '' : eq)}
            aria-pressed={equipment === eq}
            className={
              equipment === eq
                ? 'h-9 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                : 'h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
            }
          >
            {eq}
          </button>
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm text-muted">
        <input
          type="checkbox"
          checked={onlyGym}
          onChange={(e) => setOnlyGym(e.target.checked)}
        />
        Solo equipo de {gymName}
      </label>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface-muted p-4">
          <p className="text-base text-text">
            Sin ejercicios con ese filtro — limpiar filtros o crear uno propio.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
              >
                limpiar filtros
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Crear ejercicio propio
            </button>
          </div>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {filtered.map((exercise) => (
            <li key={exercise.id ?? exercise.name}>
              <button
                type="button"
                onClick={() => onSelect(exercise)}
                className="flex w-full flex-col gap-1 rounded-lg border border-border bg-surface p-4 text-left"
              >
                <span className="text-base font-semibold text-text">
                  {exercise.name}
                </span>
                <span className="text-sm text-muted">
                  {exercise.muscle_groups.join(', ')} ·{' '}
                  {exercise.equipment.join(', ')}
                  {exercise.unilateral ? ' · Unilateral' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {showCreate && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <h3 className="text-lg font-semibold text-text">Crear ejercicio propio</h3>
          <p className="text-sm text-muted">
            Solo lo verás tú. Se guarda con tu usuario, no en la biblioteca
            compartida.
          </p>
          <label className="mt-3 flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">Nombre</span>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Nombre del ejercicio"
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <label className="mt-3 flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">
              Músculos (separados por coma)
            </span>
            <input
              type="text"
              value={customMuscle}
              onChange={(e) => setCustomMuscle(e.target.value)}
              placeholder="pecho, tríceps"
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <label className="mt-3 flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">
              Equipo (separado por coma)
            </span>
            <input
              type="text"
              value={customEquipment}
              onChange={(e) => setCustomEquipment(e.target.value)}
              placeholder="barra, banca"
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <label className="mt-3 flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={customUnilateral}
              onChange={(e) => setCustomUnilateral(e.target.checked)}
            />
            Unilateral (cada lado por separado)
          </label>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={createCustom}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Crear ejercicio propio
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
