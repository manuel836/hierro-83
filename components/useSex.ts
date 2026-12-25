import { useSyncExternalStore } from 'react';
import type { Sex } from '../lib/stats/powerlifting';

/** Para los puntos DOTS y el nivel. Si no elige, hombre. */
const KEY = 'hierro83-dots-sexo';
const listeners = new Set<() => void>();
/** Sin almacenamiento, la elección dura lo que la visita. */
let chosen: Sex | null = null;

function read(): Sex {
  try {
    if (window.localStorage.getItem(KEY) === 'female') return 'female';
    return chosen ?? 'male';
  } catch {
    return chosen ?? 'male';
  }
}
function choose(value: Sex) {
  chosen = value;
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // Queda en `chosen`.
  }
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** El mismo en toda la pantalla: cambiarlo en una tarjeta cambia las demás. */
export const useSex = (): [Sex, (value: Sex) => void] => [
  useSyncExternalStore(subscribe, read, () => 'male' as const),
  choose,
];
