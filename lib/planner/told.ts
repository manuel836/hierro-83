/** De lo que aceptó de su caso a un borrador al que solo se le pregunta lo que falta. Puro. */
import { applyCase, type Understood } from '../ai/understood';
import type { Draft, StepId } from './draft';

/**
 * Los días que siguen valiendo con ese número de días. Si no cuadran, quedan puestos los
 * que caben (los que repartió, o los que tenía), para elegir solo los que faltan.
 */
export function weekdaysFor(draft: Draft, days: number): number[] {
  const { weekdays = [], dayFocus = [] } = draft;
  const named = dayFocus.map((f) => f.day);
  if (weekdays.length === days && named.every((day) => weekdays.includes(day))) return weekdays;
  const kept = named.length > 0 ? named : weekdays;
  return kept.length <= days ? kept : [];
}

export function tellDraft(draft: Draft, items: readonly Understood[]): Draft {
  const next = applyCase(draft, items);
  const said = (...fields: string[]) => items.some((item) => fields.includes(item.field));
  // Powerlifting necesita barra.
  if (
    next.goal === 'powerlifting' &&
    next.equipment !== 'gym' &&
    next.equipment !== 'home-barbell'
  ) {
    next.equipment = undefined;
  }
  // El reparto de una rutina anterior no manda sobre los días que acaba de decir.
  if (!said('dayFocus') && said('split', 'daysPerWeek', 'weekdays')) next.dayFocus = undefined;
  const { daysPerWeek: days, weekdays = [] } = next;
  if (days && !(said('weekdays') && weekdays.length < days)) next.weekdays = weekdaysFor(next, days);
  return next;
}

/**
 * ¿Quedó algo de antes junto con lo que dijo? Las molestias, los aparatos y los ejercicios se
 * suman a los de su rutina anterior; los máximos se pueden haber dicho a medias.
 */
export function mergedWithOld(draft: Draft, { field, step, value }: Understood): boolean {
  if (step === 'maxes') return true;
  const now = draft[field as 'soreAreas'];
  return Array.isArray(now) && Array.isArray(value) && now.length > value.length;
}

/** Cómo se nombra lo que falta: «Solo me falta preguntarte…». */
export const STEP_ASKS: Partial<Record<StepId, string>> = {
  goal: 'qué quieres lograr',
  experience: 'cuánto llevas entrenando',
  maxes: 'cuánto levantas',
  days: 'cuántos días',
  weekdays: 'qué días',
  minutes: 'cuánto tiempo tienes',
  equipment: 'dónde entrenas',
  sore: 'si algo te molesta',
  age: 'tu edad',
};
