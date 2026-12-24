'use client';

import { useRouter } from 'next/navigation';
import ExerciseList, { useExerciseLibrary } from '../../../components/ExerciseList';

/** Biblioteca de ejercicios: buscar y abrir la ficha. */
export default function EjerciciosPage() {
  const router = useRouter();
  const { exercises, error, reload } = useExerciseLibrary();

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Ejercicios</h1>
      <ExerciseList
        exercises={exercises}
        error={error}
        reload={reload}
        stickyTop="top-[calc(3.5rem+env(safe-area-inset-top))]"
        onSelect={(exercise) => router.push(`/ejercicios/${exercise.id}`)}
      />
      {/* Crédito exigido por la licencia de RepDB: no quitar. */}
      <footer className="text-xs text-muted">
        Datos e ilustraciones de ejercicios:{' '}
        <a href="https://repdb.co" target="_blank" rel="noreferrer" className="underline">
          Exercise data by RepDB (repdb.co)
        </a>
      </footer>
    </main>
  );
}
