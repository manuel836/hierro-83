'use client';

/**
 * Los toques de agua se juntan y se guarda el total del día. Vive fuera de la tarjeta: lo que falta
 * por guardar no se pierde al cambiar de pantalla, y nunca hay dos envíos a la vez.
 */
import { useSyncExternalStore } from 'react';

const WAIT_MS = 600;
const GIVE_UP_MS = 30_000;

export interface Water {
  date: string;
  ml: number;
  /** El servidor todavía no confirma `ml`. */
  dirty: boolean;
  failed: boolean;
  /** De quién es: si entra otra cuenta, no se hereda. */
  owner: string | null;
}

let water: Water | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let sending = false;
const listeners = new Set<() => void>();

function set(next: Water | null) {
  water = next;
  listeners.forEach((listener) => listener());
}

function owner(): string | null {
  try {
    return localStorage.getItem('h83-cuenta');
  } catch {
    return null;
  }
}

const put = (logDate: string, ml: number) =>
  fetch('/api/water', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ logDate, ml }),
    keepalive: true,
    signal: AbortSignal.timeout(GIVE_UP_MS),
  });

/** Manda ya lo pendiente. Con `keepalive` llega aunque la pantalla se cierre. */
export async function flushWater(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  if (sending || !water?.dirty || water.owner !== owner()) return;
  const { date, ml } = water;
  sending = true;
  set({ ...water, failed: false });
  let ok = false;
  try {
    ok = (await put(date, ml)).ok;
  } catch {
    ok = false;
  }
  sending = false;
  if (!water) return;
  if (water.date !== date || water.ml !== ml) {
    // Hubo toques mientras viajaba. Si todavía está tocando, los manda la espera.
    if (timer === undefined) void flushWater();
  } else {
    set({ ...water, dirty: !ok, failed: !ok });
  }
}

export function setWater(date: string, ml: number) {
  // Lo de ayer que no se había guardado sale antes de que lo de hoy ocupe su lugar.
  if (water?.dirty && water.date !== date && water.owner === owner()) {
    void put(water.date, water.ml).catch(() => undefined);
  }
  set({ date, ml, dirty: true, failed: false, owner: owner() });
  clearTimeout(timer);
  timer = setTimeout(() => void flushWater(), WAIT_MS);
}

/** Ya se leyó el servidor después de guardar: manda su respuesta. */
export function dropWater() {
  if (water && !water.dirty) set(null);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useWater(): Water | null {
  const value = useSyncExternalStore(subscribe, () => water, () => null);
  return value && value.owner === owner() ? value : null;
}
