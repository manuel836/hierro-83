import { num } from '../format';

/** Sin entreno al que volver, como en el aviso de prueba. */
export const NO_SESSION = '00000000-0000-0000-0000-000000000000';

interface NextSet {
  exerciseName: string;
  weightKg: number | null;
  reps: number | null;
}

/** Lo que dice el aviso: «Sigue: Sentadilla, 140 kg × 5». */
export function nextUp(next: NextSet | null): string {
  if (!next) return 'Era la última serie.';
  const name = next.exerciseName.slice(0, 60).trim();
  const weight = next.weightKg ? `, ${num(next.weightKg)} kg` : '';
  const reps = next.reps ? ` × ${num(next.reps)}` : '';
  return `Sigue: ${name}${weight}${reps}`;
}
