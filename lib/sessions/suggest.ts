/**
 * Sugerencia de peso: doble progresión con RIR. Pura, sin red.
 *
 * Solo miran las series de trabajo: las de mayor peso de la vez
 * anterior, sin contar dropsets (ni series de subida o de descarga).
 */
import { hoursText } from '../wellbeing/rest';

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
  /** El peso es lastre: también se levanta el cuerpo, que aquí no se conoce. */
  bodyweight?: boolean;
  /** El peso que dejó por uno menor porque venía lento (today-load.ts): hacerlo una vez no es para subir. */
  left?: number | null;
  /** Las horas de anoche si fue mala (wellbeing/rest.ts): hoy no se sube. */
  rough?: number | null;
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  reason: string;
}

/** Escalones para subir, del habitual al más chico. */
function increments(equipment: string[], name: string, weightKg: number): number[] {
  // Las mancuernas ligeras van de kilo en kilo.
  if (equipment.includes('mancuernas')) return weightKg < 10 ? [1] : [2];
  const barbell =
    equipment.includes('barra') || equipment.includes('barra hexagonal');
  return barbell && /sentadilla|peso muerto/i.test(name) ? [5, 2.5] : [2.5];
}

/** Reps al fallo con `nextKg` si con `weightKg` se pueden hacer `possible` (Brzycki). */
function repsAt(nextKg: number, weightKg: number, possible: number): number {
  return 37 - (nextKg / weightKg) * (37 - possible);
}

export function suggestNext({
  previous,
  target,
  equipment,
  name = '',
  bodyweight = false,
  left = null,
  rough = null,
}: SuggestInput): Suggestion | null {
  const { repMin, repMax } = target;
  if (repMin == null || repMax == null) return null;
  const straight = previous.filter((s) => s.setType !== 'drop');
  if (straight.length === 0) return null;
  const weightKg = Math.max(...straight.map((s) => s.weightKg));
  const work = straight.filter((s) => s.weightKg === weightKg);
  const fewest = Math.min(...work.map((s) => s.reps));
  const targetRir = target.rir ?? null;
  const after = straight.slice(straight.findIndex((s) => s.weightKg === weightKg));
  const eased = weightKg === left && after.some((s) => s.weightKg < weightKg);
  /** Reps que daba para más: las hechas y las que dejó en reserva. */
  const possible =
    fewest +
    Math.min(
      ...work
        .filter((s) => s.reps === fewest)
        .map((s) => s.rir ?? targetRir ?? 0),
    );

  const short = fewest < repMin;
  const failed =
    targetRir != null && targetRir >= 2 && work.some((s) => s.rir === 0);
  if (short || failed) {
    if (fewest < repMin * 0.9) {
      // Las mancuernas ligeras van de kilo en kilo.
      const step = equipment.includes('mancuernas') && weightKg <= 10 ? 1 : 2.5;
      let lower = Math.round((weightKg * 0.95) / step) * step;
      if (lower >= weightKg) lower = Math.floor((weightKg * 0.95) / step) * step;
      if (lower > 0) {
        // Con pesos ligeros el escalón es enorme: si quita más del 10 % y aun
        // dejando la reserva pedida se pasaría del rango, se repite. Con lastre
        // no se sabe cuánto pesa el cuerpo: baja el escalón de siempre.
        const tooEasy =
          !bodyweight &&
          weightKg - lower > weightKg * 0.1 &&
          Math.floor(repsAt(lower, weightKg, possible) - (targetRir ?? 0)) > repMax;
        if (tooEasy) {
          return {
            weightKg,
            reps: repMin,
            reason: 'El siguiente más ligero quedaría muy fácil: repite el peso.',
          };
        }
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
    if (!margin) {
      return {
        weightKg,
        reps: repMax,
        reason: 'Repite hasta que te sobren más reps.',
      };
    }
    if (eased) {
      return {
        weightKg,
        reps: repMax,
        reason: 'Antes de subir, haz todas tus series con este peso.',
      };
    }
    // Un escalón de más del 10 % (de 5 a 7.5 kg hay un 50) solo se sube si con
    // el peso nuevo, aun al fallo, llegaría cerca del mínimo. Mientras, progresa
    // en repeticiones, que rinde parecido (Plotkin 2022; evidencia-rutinas.md).
    const up = increments(equipment, name, weightKg).find(
      (kg) =>
        bodyweight ||
        kg <= weightKg * 0.1 ||
        weightKg === 0 ||
        repsAt(weightKg + kg, weightKg, possible) >= repMin * 0.9,
    );
    if (up && rough !== null) {
      return { weightKg, reps: repMax, reason: `Dormiste ${hoursText(rough)}: hoy repite el peso.` };
    }
    return up
      ? {
          weightKg: weightKg + up,
          reps: repMin,
          reason: 'Completaste el rango: sube el peso.',
        }
      : {
          weightKg,
          reps: fewest + 1,
          reason: 'El siguiente peso es un salto grande: antes suma una repetición.',
        };
  }
  return {
    weightKg,
    reps: fewest + 1,
    reason: 'Mismo peso, una repetición más.',
  };
}
