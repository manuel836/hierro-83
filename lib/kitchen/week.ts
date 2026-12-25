/** Lo que queda de una cocina ya hecha, visto desde un día cualquiera de la semana. Puro. */
import type { Box, Fish, Kitchen } from './types';

export interface DayLeft {
  date: string;
  /** Lo congelado que se pasa al refri la noche anterior. */
  thaw: string[];
  meals: Box[];
}

export interface WeekLeft {
  days: DayLeft[];
  /** Lo que se reparte entre varias comidas y todavía no se acaba. */
  shared: Box[];
  /** Pescado que falta por cocer. */
  fish: Fish[];
}

/** Los pasos del repaso se marcan aparte: la papa del domingo no es la del miércoles. */
export const againId = (id: string): string => `repaso ${id}`;

/** El repaso de media semana: falta para ese día, ya toca, o ya no hay nada que hacer. */
export function repeatState({ midweek, boxes }: Kitchen, done: Record<string, number>, today: string): 'later' | 'due' | null {
  if (!midweek) return null;
  if (today <= midweek.date) return today === midweek.date ? 'due' : 'later';
  // Si se pasó el día, sigue pendiente mientras falte algo que lo lleve.
  const needed = boxes.some(({ later, store, until }) => (later.length > 0 || store === 'midweek') && until >= today);
  return needed && midweek.steps.some(({ id }) => !done[againId(id)]) ? 'due' : null;
}

export function restOfWeek({ boxes, fish }: Kitchen, today: string): WeekLeft {
  const left = boxes.filter(({ until }) => until >= today);
  const meals = left.filter(({ meal }) => meal);
  const raw = fish.filter(({ portions }) => portions.some(({ date }) => date >= today));
  /** Lo de hoy ya se debió pasar anoche. */
  const frozen = [
    ...left.filter(({ store }) => store === 'freezer').map(({ date, meal, foods }) => ({ date, name: meal?.label ?? foods[0].name })),
    ...raw.flatMap(({ name, portions }) =>
      portions.filter(({ store }) => store === 'freezer').map(({ date }) => ({ date, name: `${name} sin cocer` })),
    ),
  ].filter(({ date }) => date > today);
  const dates = [...new Set([...meals, ...frozen].map(({ date }) => date))].sort();
  return {
    days: dates.map((date) => ({
      date,
      thaw: frozen.filter((one) => one.date === date).map(({ name }) => name.toLowerCase()),
      meals: meals.filter((box) => box.date === date),
    })),
    shared: left.filter(({ meal }) => !meal),
    fish: raw,
  };
}
