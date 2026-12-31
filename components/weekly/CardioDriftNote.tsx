'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { num } from '../../lib/format';
import type { WeekReview } from '../../lib/weekly/types';
import { SECONDARY } from '../nutriplan/Field';

/** El cardio anotado ya no se parece al del plan de comida: se propone actualizarlo. */
export default function CardioDriftNote({ drift }: { drift: NonNullable<WeekReview['cardio']> }) {
  const key = `h83-cardio-${drift.planId}-${drift.level}`;
  /** Hasta leer el teléfono no se enseña: así no aparece y se quita. */
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    try {
      setSeen(localStorage.getItem(key) !== null);
    } catch {
      setSeen(false);
    }
  }, [key]);

  if (seen) return null;
  const hours = Math.round(drift.hours * 10) / 10;
  return (
    <section aria-label="Tu cardio cambió" className="flex flex-col gap-3 rounded-lg bg-accent-soft p-4">
      <h2 className="text-base font-bold text-text">Tu cardio cambió.</h2>
      <p className="text-base text-text">
        En 4 semanas anotaste {hours === 1 ? 'cerca de 1 hora' : `unas ${num(hours, 1)} horas`} por semana, sin caminatas, y tu
        plan de comida cuenta con otra cantidad. Actualízalo para que tus cantidades le queden.
        {!drift.more && ' Si haces otro deporte que no anotas aquí, déjalo así.'}
        {drift.level === 'extreme' && ' Con más de 10 horas no conviene comer de menos.'}
      </p>
      <Link href="/nutricion/plan?rehacer=1" className={SECONDARY}>
        Actualizar mi plan
      </Link>
      <button
        type="button"
        onClick={() => {
          setSeen(true);
          try {
            localStorage.setItem(key, '1');
          } catch {
            // Sin almacenamiento vuelve a salir la próxima vez.
          }
        }}
        className="h-12 text-sm font-semibold text-text"
      >
        Dejarlo así
      </button>
    </section>
  );
}
