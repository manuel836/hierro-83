/**
 * De cada 100 competidores de su nivel, cuántos subieron eso en ese tiempo (data/ritmo.json, de
 * OpenPowerlifting), y qué meta proponer. Puro.
 */
import data from '../../data/ritmo.json';
import type { Lift } from './types';

/** El reglamento y los discos van de 2.5 en 2.5. */
export const STEP_KG = 2.5;
/** Con menos tiempo o más del que cubre la tabla no se dice nada. */
const LEAST_WEEKS = 6;
const MOST_WEEKS = 112;
/** La que se propone la logró 1 de cada 3: las difíciles funcionan mejor, si son posibles. */
const PROPOSED = 33;
/** Sin con qué comparar: práctico. */
const PLAIN_RISE = 1.05;

/** Dónde cae `x` entre los puntos, y qué tan cerca del siguiente. Afuera se queda en la orilla. */
function place(points: number[], x: number): { i: number; part: number } {
  const next = points.findIndex((point) => point > x);
  if (next === 0) return { i: 0, part: 0 };
  if (next < 0) return { i: points.length - 1, part: 0 };
  return { i: next - 1, part: (x - points[next - 1]) / (points[next] - points[next - 1]) };
}
const mix = (points: number[], x: number, valueAt: (i: number) => number): number => {
  const { i, part } = place(points, x);
  return part ? valueAt(i) * (1 - part) + valueAt(i + 1) * part : valueAt(i);
};

/** `level`: puntos DOTS de ese solo levantamiento. null si la tabla no llega. */
export function chanceOf(lift: Lift, level: number, fromKg: number, toKg: number, weeks: number): number | null {
  const gain = (toKg / fromKg - 1) * 100;
  const { levels, weeks: spans, chance } = data[lift];
  if (!(gain > 0) || gain > data.gains.at(-1)! || weeks < LEAST_WEEKS || weeks > MOST_WEEKS) return null;
  return Math.round(
    mix(levels, level, (l) => mix(spans, weeks, (w) => mix(data.gains, gain, (g) => chance[l][w][g]))),
  );
}

/** El peso con que empieza la pantalla: siempre más que su máximo de hoy. */
export function proposeKg(lift: Lift, level: number | null, nowKg: number, weeks: number): number {
  const first = (Math.floor(nowKg / STEP_KG + 1e-9) + 1) * STEP_KG;
  if (level === null) return Math.max(first, Math.round((nowKg * PLAIN_RISE) / STEP_KG) * STEP_KG);
  let kg = first;
  while ((chanceOf(lift, level, nowKg, kg + STEP_KG, weeks) ?? 0) >= PROPOSED) kg += STEP_KG;
  return kg;
}

export const PEOPLE = `${Math.round(data.people / 1000)} mil`;
