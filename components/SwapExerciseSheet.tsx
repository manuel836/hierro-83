'use client';

import { ChevronRight, Search } from 'lucide-react';
import BottomSheet from './BottomSheet';
import { useExerciseLibrary } from './ExerciseList';
import ExerciseThumb from './ExerciseThumb';
import { alternativesTo, type SwapReason } from '../lib/exercises/alternatives';
import type { ExerciseRow } from '../lib/exercises/search';

interface SwapExerciseSheetProps {
  open: boolean;
  exerciseId: string;
  reason: SwapReason;
  /** Los que ya están en el entreno. */
  excludeIds: string[];
  /** Elegido y pendiente de decidir si cambia también el programa. */
  chosen: ExerciseRow | null;
  onClose: () => void;
  onSelect: (exercise: ExerciseRow) => void;
  onScope: (everywhere: boolean) => void;
  onSearch: () => void;
}

/** Panel con las alternativas a un ejercicio. */
export default function SwapExerciseSheet({
  open,
  exerciseId,
  reason,
  excludeIds,
  chosen,
  onClose,
  onSelect,
  onScope,
  onSearch,
}: SwapExerciseSheetProps) {
  const { exercises, error, reload } = useExerciseLibrary(open);
  const original = exercises?.find((e) => e.id === exerciseId);
  const found = original
    ? alternativesTo(original, exercises!, { exclude: excludeIds, reason })
    : [];
  const secondary =
    'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-surface-muted text-base font-semibold text-text';

  return (
    <BottomSheet
      open={open}
      title={reason === 'unavailable' ? 'No está en tu gym' : 'Cambiar ejercicio'}
      onClose={onClose}
    >
      {chosen ? (
        <div className="flex flex-col gap-3 pt-3">
          <p className="break-words text-base text-text">
            Vas a usar <strong>{chosen.name}</strong>.
          </p>
          <button
            type="button"
            onClick={() => onScope(true)}
            className="h-14 rounded-md bg-accent text-base font-semibold text-on-accent"
          >
            Cambiar en todo mi programa
          </button>
          <button type="button" onClick={() => onScope(false)} className={secondary}>
            Solo hoy
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-3">
          {!exercises && !error && (
            <div role="status">
              <span className="sr-only">Cargando…</span>
              <div className="h-40 animate-pulse rounded-lg bg-surface-muted" />
            </div>
          )}
          {!exercises && error && (
            <div role="alert">
              <p className="text-base text-danger">
                No se pudieron cargar los ejercicios.
              </p>
              <button type="button" onClick={reload} className={`mt-3 ${secondary}`}>
                Reintentar
              </button>
            </div>
          )}
          {exercises && found.length === 0 && (
            <p className="text-base text-text">
              No encontramos una alternativa parecida. Búscala en la biblioteca.
            </p>
          )}
          {found.length > 0 && (
            <ul className="divide-y divide-border">
              {found.map(({ exercise, why }) => (
                <li key={exercise.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(exercise)}
                    className="flex w-full items-center gap-3 py-2 text-left"
                  >
                    <ExerciseThumb src={exercise.imageUrl} />
                    <span className="flex min-w-0 flex-1 flex-col break-words">
                      <span className="text-base font-semibold text-text">
                        {exercise.name}
                      </span>
                      <span className="text-sm text-muted">{why}</span>
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="h-5 w-5 shrink-0 text-muted"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={onSearch} className={secondary}>
            <Search aria-hidden="true" size={18} />
            Buscar otro
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
