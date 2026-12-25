/**
 * Lo que impide guardar una serie, sin señal y sin zod. Acepta lo mismo que `setCreateSchema`
 * (lib/validation/set.ts), o el servidor la rechazaría al subirla.
 */
export function setProblem({
  weightKg,
  reps,
  rir,
  bodyweight,
}: {
  weightKg: number;
  reps: number;
  rir: number | null;
  bodyweight: boolean;
}): string | null {
  if (!Number.isFinite(weightKg)) return 'Escribe el peso';
  if (weightKg <= 0 && !bodyweight) return 'El peso debe ser mayor que 0 kg';
  if (weightKg < 0) return 'El peso no puede ser negativo';
  if (weightKg > 1000) return 'El peso no puede pasar de 1000 kg';
  if (!Number.isFinite(reps)) return 'Escribe las repeticiones';
  if (reps <= 0) return 'Las repeticiones deben ser mayores que 0';
  if (!Number.isInteger(reps)) return 'Las repeticiones van en números enteros';
  if (reps > 1000) return 'Las repeticiones no pueden pasar de 1000';
  if (rir !== null && !(Number.isInteger(rir) && rir >= 0 && rir <= 10)) {
    return 'El RIR va de 0 a 10, en números enteros';
  }
  return null;
}
