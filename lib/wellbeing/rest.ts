/**
 * Sueño y agua: qué cuenta como mala noche, cómo durmió en la semana y cuánta agua le toca. Puro.
 * Un día sin anotar no es cero: no cuenta. Porqués en docs/superpowers/specs/2026-12-31-sueno-agua-design.md.
 */
import type { Recovery } from '../planner/types';
import { addDays } from '../stats/calendar';
import type { WaterSource } from './water';

/** `logDate`: el día en que despertó. */
export interface Night {
  logDate: string;
  sleepHours: number;
}

/** Lo que contesta GET /api/rest. */
export interface Rest {
  /** Las últimas 14 noches y la de hoy, de la más vieja a la más nueva. */
  nights: Night[];
  /** Los últimos 7 días con agua anotada, cada uno con su fecha: el día lo pone el teléfono. */
  water: {
    days: { logDate: string; ml: number }[];
    /** La de un día sin entrenar; null: sin meta, por su médico. */
    goalMl: number | null;
    /** Lo que sigue falta en las copias viejas del teléfono. Lo que se suma el día que entrena. */
    trainingMl?: number;
    source?: WaterSource;
    /** Contestó hace mucho: el clima pudo cambiar. */
    stale?: boolean;
  };
}

/** Noches anotadas para saber lo normal en la persona, y para calificar su semana. */
export const ENOUGH_NIGHTS = 4;
export const USUAL_DAYS = 14;
const SHORT_HOURS = 6;
const LOST_HOURS = 1.5;
/** Sin saber lo normal en la persona. */
const VERY_SHORT_HOURS = 5;
const GOOD_HOURS = 7;

const between = (nights: Night[], from: string, to: string) =>
  nights.filter(({ logDate }) => logDate >= from && logDate <= to);

/** Lo normal en la persona, sin contar hoy; null si anotó pocas. */
export function usualHours(nights: Night[], today: string): number | null {
  const hours = between(nights, addDays(today, -USUAL_DAYS), addDays(today, -1))
    .map(({ sleepHours }) => sleepHours)
    .sort((a, b) => a - b);
  if (hours.length < ENOUGH_NIGHTS) return null;
  const middle = Math.floor(hours.length / 2);
  return hours.length % 2 ? hours[middle] : (hours[middle - 1] + hours[middle]) / 2;
}

export const lastNight = (nights: Night[], today: string): number | null =>
  nights.find(({ logDate }) => logDate === today)?.sleepHours ?? null;

/** Las horas de anoche si fue mala: hoy no se sube el peso. null: no lo fue, o no la anotó. */
export function roughNight(nights: Night[], today: string): number | null {
  const hours = lastNight(nights, today);
  if (hours === null || hours >= SHORT_HOURS) return null;
  const usual = usualHours(nights, today);
  const rough = usual === null ? hours < VERY_SHORT_HOURS : hours <= usual - LOST_HOURS;
  return rough ? hours : null;
}

/** Cómo durmió en los últimos 7 días; null si anotó pocas noches y hay que preguntarle. */
export function weekSleep(
  nights: Night[],
  today: string,
): { nights: number; hours: number; how: Recovery } | null {
  const week = between(nights, addDays(today, -6), today);
  if (week.length < ENOUGH_NIGHTS) return null;
  const hours = week.reduce((sum, { sleepHours }) => sum + sleepHours, 0) / week.length;
  const how = hours >= GOOD_HOURS ? 'good' : hours >= SHORT_HOURS ? 'fair' : 'poor';
  return { nights: week.length, hours, how };
}

/** Su meta de hoy; null: sin meta. */
export const waterToday = ({ goalMl, trainingMl = 0 }: Rest['water'], trains: boolean): number | null =>
  goalMl === null ? null : goalMl + (trains ? trainingMl : 0);

export const waterOn = ({ days }: Rest['water'], day: string): number =>
  days.find(({ logDate }) => logDate === day)?.ml ?? 0;

/** Lleva menos de la mitad. A quien no anota su agua no se le recuerda. */
export const drinkFirst = (water: Rest['water'], ml: number): boolean =>
  water.goalMl !== null && ml < water.goalMl / 2 && (ml > 0 || water.days.some((day) => day.ml > 0));

/** «5 h 30 min». */
export function hoursText(hours: number): string {
  const total = Math.round(hours * 60);
  const minutes = total % 60;
  return [`${Math.floor(total / 60)} h`, ...(minutes ? [`${minutes} min`] : [])].join(' ').replace(/ /g, '\u00a0');
}
