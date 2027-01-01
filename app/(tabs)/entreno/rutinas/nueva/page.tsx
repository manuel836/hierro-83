'use client';

import RoutineEditor from '../../../../../components/RoutineEditor';
import { EMPTY_DRAFT } from '../../../../../lib/templates/draft';

export default function NuevaRutinaPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <RoutineEditor title="Nueva rutina" initial={EMPTY_DRAFT} />
    </main>
  );
}
