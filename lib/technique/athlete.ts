/** Lo que la persona cuenta de su cuerpo: qué se acepta y cómo se lee lo guardado. Puro. */
import type { Athlete } from './types';

export const NO_ATHLETE: Athlete = {
  heightCm: null,
  kneeCm: null,
  hipCm: null,
  shoulderCm: null,
  style: null,
  competes: false,
  gripCm: null,
  shouldersCm: null,
  soreShoulder: false,
  soreKnee: false,
};

export const RANGES = {
  heightCm: [120, 220],
  kneeCm: [30, 70],
  hipCm: [60, 130],
  shoulderCm: [100, 190],
  gripCm: [30, 110],
  shouldersCm: [25, 70],
} as const;

export type Measure = keyof typeof RANGES;

export function inRange(field: Measure, value: number): boolean {
  const [min, max] = RANGES[field];
  return value >= min && value <= max;
}

/** El JSON guardado; lo que no sirva se descarta sin tronar. */
export function readAthlete(raw: string | null): Athlete {
  let saved: Partial<Record<keyof Athlete, unknown>> = {};
  try {
    saved = (JSON.parse(raw ?? 'null') as typeof saved | null) ?? {};
  } catch {
    // Roto: es como no tener nada.
  }
  const measure = (field: Measure) => {
    const value = saved[field];
    return typeof value === 'number' && inRange(field, value) ? value : null;
  };
  return {
    heightCm: measure('heightCm'),
    kneeCm: measure('kneeCm'),
    hipCm: measure('hipCm'),
    shoulderCm: measure('shoulderCm'),
    style: saved.style === 'sumo' || saved.style === 'conventional' ? saved.style : null,
    competes: saved.competes === true,
    gripCm: measure('gripCm'),
    shouldersCm: measure('shouldersCm'),
    soreShoulder: saved.soreShoulder === true,
    soreKnee: saved.soreKnee === true,
  };
}

/** Las tres medidas con cinta van de abajo hacia arriba. */
export function tapeProblem({ kneeCm, hipCm, shoulderCm }: Athlete): string | null {
  if (kneeCm === null || hipCm === null || shoulderCm === null) return null;
  if (kneeCm < hipCm && hipCm < shoulderCm) return null;
  return 'Revisa las medidas: la rodilla va más abajo que la cadera, y la cadera, más abajo que el hombro.';
}
