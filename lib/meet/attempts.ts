/**
 * Los tres intentos de cada levantamiento y cuántos así salieron válidos en competencias de la IPF
 * (data/intentos.json). Puro. De dónde sale cada número: docs/evidencia-competencia.md.
 */
import data from '../../data/intentos.json';
import type { Lift, Style, Three } from './types';

/** El reglamento solo admite múltiplos. */
export const STEP_KG = 2.5;
/** La barra con sus seguros. */
export const LIGHTEST_KG = 25;

/** Partes de su mejor marca. Abrir con más de 94 % sube el riesgo de quedarse sin total. */
const PARTS: Record<Style, Three> = {
  safe: [0.88, 0.94, 0.985],
  normal: [0.91, 0.965, 1.01],
  bold: [0.93, 0.985, 1.035],
};

export const nearest = (kg: number) => Math.round(kg / STEP_KG) * STEP_KG;
export const below = (kg: number) => Math.floor(kg / STEP_KG + 1e-9) * STEP_KG;

/** Que cada uno suba al menos lo que pide el reglamento. */
function rising([first, second, third]: Three): Three {
  const opener = Math.max(LIGHTEST_KG, first);
  const middle = Math.max(opener + STEP_KG, second);
  return [opener, middle, Math.max(middle + STEP_KG, third)];
}

export function planAttempts(bestKg: number, style: Style): Three {
  const [first, second, third] = PARTS[style];
  return rising([below(bestKg * first), nearest(bestKg * second), nearest(bestKg * third)]);
}

/** Cambiar uno mueve los que ya no caben. */
export function withAttempt(plan: Three, at: 0 | 1 | 2, kg: number): Three {
  const next: Three = [...plan];
  next[at] = Math.max(LIGHTEST_KG + at * STEP_KG, nearest(kg));
  for (let i = at - 1; i >= 0; i -= 1) next[i] = Math.min(next[i], next[i + 1] - STEP_KG);
  return rising(next);
}

/** El último calentamiento salió pesado: un 3 % menos en todo, y al menos un escalón. */
export function lighter(plan: Three): Three {
  const [first, second, third] = plan.map((kg) => Math.min(kg - STEP_KG, nearest(kg * 0.97)));
  return rising([first, second, third]);
}

type Row = (number | null)[];
/** El porcentaje del tramo en que cae; null si ahí hubo muy pocos. */
function lookUp(rows: Row[], value: number): number | null {
  return rows.findLast(([from]) => value >= from! - 1e-9)?.[1] ?? null;
}

/** % de intentos válidos con ese peso, contra la mejor marca anterior de cada quien. */
export function oddsOfBest(lift: Lift, number: 1 | 2 | 3, kg: number, bestKg: number): number | null {
  return bestKg > 0 ? lookUp(data[lift].ofBest[number - 1], (kg / bestKg) * 100) : null;
}

/** % de válidos al subir así después de uno válido. `number`: el intento que sigue. */
export function oddsOfJump(lift: Lift, number: 2 | 3, fromKg: number, kg: number): number | null {
  return lookUp(data[lift].jump[number - 2], (kg / fromKg - 1) * 100);
}

/** % de válidos al repetir el mismo peso después de un nulo. */
export const oddsOfRepeat = (lift: Lift, number: 2 | 3): number => data[lift].repeat[number - 2];
/** % de quienes fallaron el primero y se quedaron con tres nulos. */
export const oddsOfNoTotal = (lift: Lift): number => data[lift].noTotal;
/** % de válidos en el tercero después de dos nulos. */
export const oddsOfRescue = (lift: Lift): number => data[lift].rescue;
/** «491 mil». */
export const ENTRIES = `${Math.round(data.entries / 1000)} mil`;
