'use client';

import RoutineEditor from '../../../../../components/RoutineEditor';
import { EMPTY_DRAFT } from '../../../../../lib/templates/draft';

export default function NuevaRutinaPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">Nueva rutina</h1>
      <RoutineEditor initial={EMPTY_DRAFT} />
    </main>
  );
}
