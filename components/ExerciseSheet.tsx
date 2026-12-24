'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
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
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-20 flex flex-col justify-end"
    >
      <div className="mx-auto flex h-[94%] w-full max-w-md flex-col rounded-t-lg border border-border bg-bg">
        <div className="flex items-center justify-between gap-2 border-b border-border p-3">
          <h2 className="min-w-0 break-words text-lg font-semibold text-text">{title}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-text"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          <ExerciseList
            exercises={exercises}
            error={error}
            reload={reload}
            excludeIds={excludeIds}
            onSelect={onSelect}
          />
        </div>
      </div>
    </div>
  );
}
