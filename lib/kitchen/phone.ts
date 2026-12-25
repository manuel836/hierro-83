/** Lo que se guarda en el teléfono: con qué cocina cuenta y en qué va lo que ya empezó. */
import type { DayStorage } from '../nutriplan/menu-day';
import { addDays } from '../stats/calendar';
import { KITCHEN_DAYS } from './plan';
import type { Gear, Kitchen } from './types';

const KEY = 'hierro83-cocina';
/** Sube al cambiar la forma de `Kitchen`: lo guardado con otra ya no se entiende. */
const VERSION = 1;

/** Lo que empezó a cocinar, tal como estaba: si el menú cambia el miércoles, lo cocido no. */
export interface Started {
  kitchen: Kitchen;
  /** Lo marcado y cuándo, en milisegundos: de ahí sale a qué hora está cada olla. */
  done: Record<string, number>;
}

export interface KitchenState {
  gear: Gear;
  started: Started | null;
}

export const NO_KITCHEN: KitchenState = { gear: { pressure: false, oven: false }, started: null };

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export function loadKitchen(storage: Pick<DayStorage, 'getItem'> | null, today: string): KitchenState {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(KEY) ?? 'null');
    if (!isObject(saved)) return NO_KITCHEN;
    const { gear, started, v } = saved;
    return {
      gear: isObject(gear) ? { pressure: gear.pressure === true, oven: gear.oven === true } : NO_KITCHEN.gear,
      started: v === VERSION && isStarted(started) && isCurrent(started.kitchen.day, today) ? started : null,
    };
  } catch {
    return NO_KITCHEN;
  }
}

const isStarted = (value: unknown): value is Started =>
  isObject(value) && isObject(value.done) && isObject(value.kitchen) && typeof value.kitchen.day === 'string';

/** El último día que se come de lo que se cocinó. */
export const lastDay = (day: string): string => addDays(day, KITCHEN_DAYS - 1);
const isCurrent = (day: string, today: string) => day <= today && lastDay(day) >= today;

/** Si ese día se come de lo que ya se cocinó. */
export const isCooked = ({ started }: KitchenState, date: string): boolean =>
  started !== null && isCurrent(started.kitchen.day, date);

/** Quien cocina de noche pasa de las doce: hasta las 5 sigue siendo el día en que empezó. */
export const stillCooking = (day: string, today: string, hour: number): boolean =>
  day === today || (addDays(day, 1) === today && hour < 5);

export function saveKitchen(storage: Pick<DayStorage, 'setItem'> | null, state: KitchenState): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ ...state, v: VERSION }));
  } catch {
    // Sin espacio o bloqueado: dura mientras la pantalla siga abierta.
  }
}
