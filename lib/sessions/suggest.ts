/**
 * Sugerencia de peso: doble progresión con RIR. Pura, sin red.
 *
 * Solo miran las series de trabajo: las de mayor peso de la vez
 * anterior, sin contar dropsets (ni series de subida o de descarga).
 */
export interface SuggestInput {
  /** Series efectivas (sin calentamiento) de la vez anterior. */
  previous: Array<{
    weightKg: number;
    reps: number;
    rir: number | null;
    setType?: 'normal' | 'drop' | 'failure';
  }>;
  target: {
    repMin?: number | null;
    repMax?: number | null;
    rir?: number | null;
  };
  equipment: string[];
  /** Nombre del ejercicio: sentadilla y peso muerto suben de 5 kg. */
  name?: string;
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  reason: string;
}

function increment(equipment: string[], name: string): number {
  if (equipment.includes('mancuernas')) return 2;
  const barbell =
    equipment.includes('barra') || equipment.includes('barra hexagonal');
  return barbell && /sentadilla|peso muerto/i.test(name) ? 5 : 2.5;
}

export function suggestNext({
  previous,
  target,
  equipment,
  name = '',
}: SuggestInput): Suggestion | null {
  const { repMin, repMax } = target;
  if (repMin == null || repMax == null) return null;
  const straight = previous.filter((s) => s.setType !== 'drop');
  if (straight.length === 0) return null;
  const weightKg = Math.max(...straight.map((s) => s.weightKg));
  const work = straight.filter((s) => s.weightKg === weightKg);
  const fewest = Math.min(...work.map((s) => s.reps));
  const targetRir = target.rir ?? null;

  const short = fewest < repMin;
  const failed =
    targetRir != null && targetRir >= 2 && work.some((s) => s.rir === 0);
  if (short || failed) {
    if (fewest < repMin * 0.9) {
      let lower = Math.round((weightKg * 0.95) / 2.5) * 2.5;
      if (lower >= weightKg) lower = Math.floor((weightKg * 0.95) / 2.5) * 2.5;
      if (lower > 0) {
        return {
          weightKg: lower,
          reps: repMin,
          reason: 'Faltaron reps: baja un poco el peso.',
        };
      }
    }
    return {
      weightKg,
      reps: repMin,
      reason: short
        ? 'Faltó poco: repite el peso.'
        : 'Llegaste al fallo: repite el peso.',
    };
  }

  if (fewest >= repMax) {
    const margin = work.every(
      (s) => targetRir == null || s.rir == null || s.rir >= targetRir,
    );
    return margin
      ? {
          weightKg: weightKg + increment(equipment, name),
          reps: repMin,
          reason: 'Completaste el rango: sube el peso.',
        }
      : {
          weightKg,
          reps: repMax,
          reason: 'Repite hasta que te sobren más reps.',
        };
  }
  return {
    weightKg,
    reps: fewest + 1,
    reason: 'Mismo peso, una repetición más.',
  };
}
