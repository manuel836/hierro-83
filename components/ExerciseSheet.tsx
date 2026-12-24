'use client';

import BottomSheet from './BottomSheet';
import ExerciseList, { useExerciseLibrary } from './ExerciseList';
import type { ExerciseRow } from '../lib/exercises/search';

export interface ExerciseSheetProps {
  open: boolean;
  /** Título del panel, p. ej. «Añadir ejercicio». */
  title?: string;
  /** Ejercicios que ya están y no se pueden elegir otra vez. */
  excludeIds?: string[];
  onClose: () => void;
  onSelect: (exercise: ExerciseRow) => void;
}

/** Panel para elegir un ejercicio de la biblioteca. */
export default function ExerciseSheet({
  open,
  title = 'Elegir ejercicio',
  excludeIds,
  onClose,
  onSelect,
}: ExerciseSheetProps) {
  const { exercises, error, reload } = useExerciseLibrary(open);

  return (
    <BottomSheet open={open} title={title} onClose={onClose} tall>
      <ExerciseList
        exercises={exercises}
        error={error}
        reload={reload}
        excludeIds={excludeIds}
        onSelect={onSelect}
      />
    </BottomSheet>
  );
}
