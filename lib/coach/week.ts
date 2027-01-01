/** El check-in de cada semana: qué se contesta y en qué va. Puro. */
import { num } from '../format';
import { weekdayOf } from '../programs/next';
import { addDays } from '../stats/calendar';

export const ENERGY = { good: 'Buena', fair: 'Regular', poor: 'Mala' } as const;
export const SORENESS = { none: 'Nada', some: 'Algo', lots: 'Mucho' } as const;
export const STRESS = { low: 'Bajo', medium: 'Medio', high: 'Alto' } as const;
export const MAX_NOTE = 500;

export interface CheckInAnswers {
  energy: keyof typeof ENERGY;
  soreness: keyof typeof SORENESS;
  stress: keyof typeof STRESS;
  note?: string;
}

/** Lo que eligió el coach; null si no pide check-in. 0 = lunes. */
export interface Schedule {
  day: number;
  /** AAAA-MM-DD en que lo eligió: antes no se debía nada. */
  since: string;
}

export function readSchedule(value: unknown): Schedule | null {
  const { day, since } = (value ?? {}) as Partial<Schedule>;
  return typeof day === 'number' && typeof since === 'string' ? { day, since } : null;
}

/** El que toca: el último día elegido, hasta que llegue el siguiente. null si aún no llega el primero. */
export function dueNow(schedule: Schedule | null, today: string): string | null {
  if (!schedule) return null;
  const due = addDays(today, -((weekdayOf(today) - schedule.day + 7) % 7));
  return due >= schedule.since ? due : null;
}

export type WeekState = 'answered' | 'open' | 'missed';

export interface Answered {
  due: string;
  answers: CheckInAnswers;
}

/** Los últimos, de nuevo a viejo. Sin contestar no es un cero: solo se dice. */
export function lastWeeks(
  schedule: Schedule | null,
  answered: Answered[],
  today: string,
  most = 6,
): { due: string; state: WeekState; answers: CheckInAnswers | null }[] {
  const open = dueNow(schedule, today);
  const dues = new Set(answered.map(({ due }) => due));
  for (let due = open; due !== null && due >= schedule!.since && dues.size < 60; due = addDays(due, -7)) dues.add(due);
  return [...dues]
    .sort()
    .reverse()
    .slice(0, most)
    .map((due) => {
      const answers = answered.find((one) => one.due === due)?.answers ?? null;
      return { due, answers, state: answers ? 'answered' : due === open ? 'open' : 'missed' };
    });
}

/** «100 kg × 5, 5 · 105 kg × 3 (RIR 1)»: juntas las seguidas con el mismo peso. */
export function setsText(sets: { kg: number; reps: number; rir: number | null }[]): string {
  const groups: { kg: number; reps: number[]; rir: (number | null)[] }[] = [];
  for (const { kg, reps, rir } of sets) {
    const last = groups.at(-1);
    if (last?.kg === kg) {
      last.reps.push(reps);
      last.rir.push(rir);
    } else groups.push({ kg, reps: [reps], rir: [rir] });
  }
  return groups
    .map(({ kg, reps, rir }) => {
      const left = rir.some((r) => r !== null) ? ` (RIR ${rir.map((r) => r ?? '–').join(', ')})` : '';
      return `${kg > 0 ? `${num(kg)}\u00a0kg` : 'Sin peso'} × ${reps.join(', ')}${left}`;
    })
    .join(' · ');
}

export const CODE_LENGTH = 8;
/** Lo que se escribe a mano o se pega: sin espacios ni guiones y en mayúsculas. */
export const cleanCode = (text: string): string => text.toUpperCase().replace(/[^0-9A-Z]/g, '');
/** «ABCD-2345» */
export const showCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

/** Lo que se acepta al conectar, tal como lo permite la base (0018). */
export const SHARED = [
  'Tu nombre y correo',
  'Tus entrenos y tus récords',
  'Tu peso, tu sueño y tu cardio',
  'Cuántos días anotas tu comida y tus promedios de calorías y proteína (si comes por porciones, solo los días)',
  'Lo que le contestes y le escribas',
] as const;
export const NOT_SHARED = 
  'Nunca ve tu salud, tu agua, tus medidas, tus fotos ni tus videos. Tus molestias, solo si tú se las mandas.';
