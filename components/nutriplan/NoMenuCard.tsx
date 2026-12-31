'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { NutriPlanView } from '../../lib/nutriplan/store';
import { forgetLast } from '../../lib/market/week';
import { getWithCopy } from '../../lib/offline/copy';
import { PRIMARY, SECONDARY } from './Field';

const KEY = 'h83-sin-menu';

/**
 * Se anota en el teléfono que el plan va sin menú, para no enseñar uno guardado
 * mientras contesta el servidor o sin señal.
 */
export function rememberMenu(noMenu: boolean): void {
  try {
    if (noMenu) {
      localStorage.setItem(KEY, '1');
      forgetLast(localStorage);
    } else localStorage.removeItem(KEY);
  } catch {
    // Sin almacenamiento, se sabe hasta que conteste el servidor.
  }
}

export function knownNoMenu(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Si su plan va sin menú, para las pantallas que solo ofrecen llevar a él. */
export function useNoMenu(needed: boolean): boolean {
  const [noMenu, setNoMenu] = useState(false);
  useEffect(() => {
    if (!needed) return;
    setNoMenu(knownNoMenu());
    void getWithCopy<{ plan?: NutriPlanView | null }>('/api/nutrition/plan')
      .then(({ body }) => setNoMenu(Boolean(body.plan?.answers.noMenu)))
      // Sin respuesta vale lo anotado en el teléfono.
      .catch(() => undefined);
  }, [needed]);
  return noMenu;
}

/** En lugar del menú, la lista del súper o la cocina, cuando el plan va sin ellos. */
export default function NoMenuCard() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center gap-3">
        <Link
          href="/nutricion"
          aria-label="Volver a nutrición"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </Link>
        <h1 className="min-w-0 text-3xl font-extrabold text-text">Tu plan va sin menú</h1>
      </div>
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        <p className="text-base text-text">
          Con una alergia grave, elige alimentos que ya sabes seguros y lee siempre la etiqueta.
        </p>
        <Link href="/nutricion" className={PRIMARY}>
          Ir a mi diario
        </Link>
        <Link href="/nutricion/plan?rehacer=1" className={SECONDARY}>
          Rehacer mi plan
        </Link>
      </div>
    </main>
  );
}
