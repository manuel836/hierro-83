'use client';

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
export default function ExerciseSheet({ open }: ExerciseSheetProps) {
  return open ? null : null;
}
