'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { quiet } from '../../lib/offline/signal';
import { todayLocal } from '../../lib/programs/format';
import { isOnline } from '../../lib/sync/queue';

/** Empieza con «h83-»: al salir de la cuenta se borra (lib/device.ts). */
const KEY = 'h83-respaldo';
/** Para no competir con lo que la pantalla está cargando. */
const WAIT_MS = 10_000;
const RETRY_MS = 60 * 60 * 1000;

interface Memory {
  /** El último día que quedó hecho. */
  day: string;
  /** Cuándo fue el último intento que no ha salido bien; 0 si no hay. */
  triedAt: number;
}

/** Por si el teléfono no deja guardar: al menos no se insiste mientras la app siga abierta. */
let kept: Memory | null = null;
let sending = false;

function recall(): Memory {
  if (kept) return kept;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Memory> | null;
    return { day: String(saved?.day ?? ''), triedAt: Number(saved?.triedAt) || 0 };
  } catch {
    return { day: '', triedAt: 0 };
  }
}

function remember(memory: Memory): void {
  kept = memory;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Vale lo de `kept`.
  }
}

async function backUp(): Promise<void> {
  if (sending || document.visibilityState !== 'visible' || !isOnline() || quiet()) return;
  const today = todayLocal();
  const last = recall();
  const since = Date.now() - last.triedAt;
  if (last.day === today || (since >= 0 && since < RETRY_MS)) return;
  sending = true;
  // Se anota antes de mandar: si la app se cierra a medias, tampoco insiste.
  remember({ day: last.day, triedAt: Date.now() });
  try {
    const res = await fetch('/api/backup', { method: 'POST' });
    if (res.ok) remember({ day: today, triedAt: 0 });
    // Sin sesión no cuenta como intento: al entrar se hace sin esperar la hora. No hay ráfagas,
    // porque solo se pregunta una vez cada que se abre o se vuelve a la app.
    else if (res.status === 401) remember(last);
  } catch {
    // Se reintenta más tarde. La copia va sola: no hay a quién avisar.
  } finally {
    sending = false;
  }
}

/** La copia diaria: sin nada a la vista, al abrir la app y al volver a ella. */
export default function AutoBackup() {
  // En /entrar todavía no hay sesión.
  const off = usePathname()?.startsWith('/entrar') ?? false;

  useEffect(() => {
    if (off) return;
    let timer = 0;
    const plan = () => {
      window.clearTimeout(timer);
      if (document.visibilityState === 'visible') timer = window.setTimeout(() => void backUp(), WAIT_MS);
    };
    plan();
    document.addEventListener('visibilitychange', plan);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', plan);
    };
  }, [off]);

  return null;
}
