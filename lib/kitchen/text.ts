/** Cómo se dice lo de la cocina. Puro. */
import { count } from '../format';
import { addDays, datePart, daysBetween, weekStartOf } from '../stats/calendar';
import type { Box } from './types';

/** «2 h 10 min»; de cinco en cinco, hacia arriba. */
export function duration(minutes: number): string {
  const all = Math.ceil(minutes / 5) * 5;
  const [hours, rest] = [Math.floor(all / 60), all % 60];
  return [hours ? `${hours} h` : '', rest || !hours ? `${rest} min` : ''].filter(Boolean).join(' ');
}

export const weekday = (date: string): string => datePart(date, { weekday: 'long' });
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** «Domingo 27». */
export const dayName = (date: string): string => capital(`${weekday(date)} ${datePart(date, { day: 'numeric' })}`);

/** El próximo domingo, o hoy si es domingo. */
export const nextSunday = (today: string): string => addDays(weekStartOf(today), 6);

/** «Cocinas el domingo 27», «Cocinas hoy», «Cocinaste el domingo 27». */
export function cookingDay(day: string, today: string): string {
  if (day === today) return 'Cocinas hoy';
  return `${day < today ? 'Cocinaste' : 'Cocinas'} el ${weekday(day)} ${datePart(day, { day: 'numeric' })}`;
}

/** Lo cocido ocupa más de lo que pesa: una taza de 240 ml lleva unos 160 g. */
const ML_PER_GRAM = 1.5;
const SIZES: [ml: number, name: string][] = [
  [250, '1/4 de litro'],
  [500, 'medio litro'],
  [750, '3/4 de litro'],
  [1000, '1 litro'],
  [1500, 'litro y medio'],
];

function sizeOf({ foods }: Box): number {
  const ml = foods.reduce((sum, { grams }) => sum + grams, 0) * ML_PER_GRAM;
  const at = SIZES.findIndex(([most]) => ml <= most);
  return at < 0 ? SIZES.length - 1 : at;
}

/** Los que se llenan al cocinar: «14 recipientes: 2 de 1/4 de litro, 9 de medio litro y 3 de 1 litro». */
export function containersText(boxes: readonly Box[]): string {
  const filled = boxes.filter(({ store }) => store === 'fridge' || store === 'freezer').map(sizeOf);
  const sizes = SIZES.flatMap(([, name], at) => {
    const many = filled.filter((size) => size === at).length;
    return many ? [`${many} de ${name}`] : [];
  });
  const total = count(filled.length, 'recipiente', 'recipientes');
  if (sizes.length < 2) return [total, ...sizes.map((size) => size.replace(/^\d+ /, ''))].join(' ');
  return `${total}: ${listText(sizes)}`;
}

/** Para cuándo es: «para el jueves», «de domingo a miércoles». */
export function spanText({ date, until }: Pick<Box, 'date' | 'until'>): string {
  return date === until ? `para el ${weekday(date)}` : `de ${weekday(date)} a ${weekday(until)}`;
}

/** «comida, cena y tilapia». */
export function listText(items: readonly string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;
}

/** Cuándo pasar lo congelado al refri: la noche anterior. */
export const thawText = (date: string, today: string): string =>
  daysBetween(today, date) === 1 ? 'Esta noche pasa al refri' : `El ${weekday(addDays(date, -1))} en la noche pasa al refri`;

/** «3:40 p. m.», en la hora del teléfono. */
export const hourText = (ms: number): string =>
  new Date(ms).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
